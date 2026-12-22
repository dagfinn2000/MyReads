import crypto from "node:crypto";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { friendPair, looksLikeInvite, otherInPair } from "@/lib/friends-rules";
import { parseSharing, type Sharing } from "@/lib/sharing";
import { borrowAskCount } from "@/lib/friend-loans";
import { FRIENDS_LIST_SHOWN } from "@/lib/page-limits";

/**
 * Friends: readers on the same server who agreed to see a little of each
 * other's reading. A friendship is one Friendship row for the pair (the
 * smaller id first, lib/friends-rules.ts friendPair); `acceptedAt` null is
 * a request still waiting on the reader who didn't ask.
 *
 * Every page or action that shows one reader something of another's goes
 * through friendOf or areFriends here first: being on the same server is
 * never enough.
 */

/** A friend as the pages show them. */
export interface Friend {
  id: string;
  username: string;
  /** When the two became friends. */
  since: Date;
  sharing: Sharing;
}

/** Every row this reader is in, accepted or not. */
function rowsOf(userId: string) {
  return { OR: [{ userAId: userId }, { userBId: userId }] };
}

const PERSON = { select: { id: true, username: true, sharing: true } } as const;

/** This reader's friends, by name. */
export const friendsOf = cache(async (userId: string): Promise<Friend[]> => {
  const rows = await prisma.friendship.findMany({
    where: { ...rowsOf(userId), acceptedAt: { not: null } },
    select: { userAId: true, userBId: true, acceptedAt: true, userA: PERSON, userB: PERSON },
  });
  return rows
    .map((row) => {
      const other = row.userAId === userId ? row.userB : row.userA;
      return {
        id: other.id,
        username: other.username,
        since: row.acceptedAt!,
        sharing: parseSharing(other.sharing),
      };
    })
    .sort((a, b) => a.username.localeCompare(b.username));
});

/** The friend with this username, or null when there's no such reader or
 *  they aren't this reader's friend. */
export async function friendByName(userId: string, username: string): Promise<Friend | null> {
  const friends = await friendsOf(userId);
  return friends.find((f) => f.username === username.toLowerCase()) ?? null;
}

/** Whether two readers are friends (a waiting request isn't). */
export async function areFriends(a: string, b: string): Promise<boolean> {
  if (a === b) return false;
  const row = await prisma.friendship.findUnique({
    where: { userAId_userBId: friendPair(a, b) },
    select: { acceptedAt: true },
  });
  return !!row?.acceptedAt;
}

/** Requests waiting: the ones others sent this reader, and the ones this
 *  reader sent that haven't been answered, oldest first. */
export async function friendRequests(userId: string) {
  // The first FRIENDS_LIST_SHOWN each way (lib/page-limits.ts): anyone on
  // the server can send one.
  const waiting = (requestedById: string | { not: string }) =>
    prisma.friendship.findMany({
      where: { ...rowsOf(userId), acceptedAt: null, requestedById },
      select: { id: true, userAId: true, userBId: true, requestedById: true, createdAt: true, userA: PERSON, userB: PERSON },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: FRIENDS_LIST_SHOWN,
    });
  const [incoming, outgoing] = await Promise.all([waiting({ not: userId }), waiting(userId)]);
  const asked = (row: (typeof incoming)[number]) => {
    const other = row.userAId === userId ? row.userB : row.userA;
    return { id: row.id, username: other.username, createdAt: row.createdAt };
  };
  return { incoming: incoming.map(asked), outgoing: outgoing.map(asked) };
}

/**
 * What the top bar needs: whether the reader has friends (or anything to
 * do with them) at all, so the Friends button only shows for those who
 * do, and how many things wait on them: friend requests, and friends
 * asking to borrow a book. One query, two for a reader with friends, as it
 * runs on every page.
 */
export const friendsBadge = cache(async (userId: string): Promise<{ show: boolean; waiting: number }> => {
  const rows = await prisma.friendship.findMany({
    where: rowsOf(userId),
    select: { userAId: true, userBId: true, requestedById: true, acceptedAt: true },
  });
  const asks = rows.some((r) => r.acceptedAt) ? await borrowAskCount(userId) : 0;
  const waiting = rows.filter((r) => !r.acceptedAt && r.requestedById !== userId).length + asks;
  return { show: rows.length > 0, waiting };
});

/** The ids of this reader's friends, for queries that only need those. */
export async function friendIds(userId: string): Promise<string[]> {
  const rows = await prisma.friendship.findMany({
    where: { ...rowsOf(userId), acceptedAt: { not: null } },
    select: { userAId: true, userBId: true },
  });
  return rows.map((r) => otherInPair(r, userId));
}

/** Whether invite links work on this server: DISABLE_INVITES=true turns
 *  them off, for a server that should get no new accounts at all. */
export function invitesEnabled(): boolean {
  return process.env.DISABLE_INVITES !== "true";
}

/** A new invite link's secret. */
export function newInviteToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

/** The invite a link carries, if it still works: who sent it, for the
 *  sign-up page to say so. */
export async function usableInvite(token: unknown): Promise<{ id: string; userId: string; inviter: string } | null> {
  if (!invitesEnabled() || !looksLikeInvite(token)) return null;
  const invite = await prisma.invite.findUnique({
    where: { id: token },
    select: { id: true, userId: true, expiresAt: true, user: { select: { username: true } } },
  });
  if (!invite || invite.expiresAt <= new Date()) return null;
  return { id: invite.id, userId: invite.userId, inviter: invite.user.username };
}

/**
 * What friends are reading, for Now reading and the Friends page: the
 * first `perFriend` books each is reading, newest start first, and how many
 * each is reading in all. Asked of the database per friend, so a friend
 * with thousands of books "being read" costs no more than one with a few.
 */
export async function friendsReadingNow(friendIds: string[], perFriend: number) {
  if (friendIds.length === 0) return { books: [], counts: new Map<string, number>() };
  const [rows, grouped] = await Promise.all([
    prisma.$queryRaw<{ id: string }[]>`
      SELECT t."id" FROM (
        SELECT b."id", ROW_NUMBER() OVER (
          PARTITION BY b."userId"
          ORDER BY b."dateStarted" DESC NULLS LAST, b."updatedAt" DESC, b."id" ASC
        ) AS n
        FROM "Book" b
        WHERE b."userId" = ANY(${friendIds}::text[]) AND b."status" = 'READING'::"ReadingStatus"
      ) t
      WHERE t.n <= ${perFriend}
    `,
    prisma.book.groupBy({
      by: ["userId"],
      where: { userId: { in: friendIds }, status: "READING" },
      _count: { _all: true },
    }),
  ]);
  const books = await prisma.book.findMany({
    where: { id: { in: rows.map((r) => r.id) } },
    select: { id: true, userId: true, title: true, authors: true, coverUrl: true, pageCount: true, currentPage: true },
    orderBy: [{ dateStarted: { sort: "desc", nulls: "last" } }, { updatedAt: "desc" }, { id: "asc" }],
  });
  return { books, counts: new Map(grouped.map((g) => [g.userId, g._count._all])) };
}
