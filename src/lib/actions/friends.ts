"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { lockList } from "@/lib/list-lock";
import { invitesEnabled, newInviteToken, usableInvite } from "@/lib/friends";
import { INVITE_DAYS, INVITE_MAX, PENDING_REQUESTS_MAX, friendPair } from "@/lib/friends-rules";
import { DAY_MS } from "@/lib/dates";
import { idSchema } from "@/lib/reading-log-input";
import { DEFAULT_SHARING, SHARING_KEYS, type SharingKey } from "@/lib/sharing";
import { requireUserId } from "@/lib/actions/helpers";
import { actionIp } from "@/lib/action-ip";
import { securityLog } from "@/lib/security-log";
import type { ActionState } from "@/lib/actions/helpers";

/**
 * Friends: asking, saying yes, letting go, and invite links. See
 * lib/friends.ts for what a friendship is.
 *
 * Every change re-renders the whole shell, since the top bar's Friends
 * button shows how many requests wait.
 */

function refresh() {
  revalidatePath("/", "layout");
}

const usernameSchema = z
  .string()
  .trim()
  .min(1, "Whose username?")
  .max(32, "Usernames are at most 32 characters")
  .transform((s) => s.toLowerCase().replace(/^@/, ""));

/**
 * Ask another reader on this server to be friends, by username. If they
 * already asked this reader, that's a yes and the two are friends at once.
 */
export async function sendFriendRequest(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const userId = await requireUserId();
  const parsed = usernameSchema.safeParse(formData.get("username"));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Whose username?" };

  const other = await prisma.user.findUnique({
    where: { username: parsed.data },
    select: { id: true, username: true },
  });
  if (!other) return { error: `No one is called “${parsed.data}” on this server.` };
  if (other.id === userId) return { error: "That’s you." };

  const pair = friendPair(userId, other.id);
  const existing = await prisma.friendship.findUnique({
    where: { userAId_userBId: pair },
    select: { id: true, acceptedAt: true, requestedById: true },
  });
  if (existing?.acceptedAt) return { error: `You and ${other.username} are already friends.` };
  if (existing && existing.requestedById === userId) {
    return { error: `You’ve asked ${other.username} already. It’s waiting on them.` };
  }
  if (existing) {
    // They asked first: asking back is a yes.
    await prisma.friendship.update({ where: { id: existing.id }, data: { acceptedAt: new Date() } });
    refresh();
    return { success: true };
  }

  // Counted and asked under a lock on the reader's requests (lib/list-lock.ts).
  try {
    const waiting = await prisma.$transaction(async (tx) => {
      await lockList(tx, "friend-requests", userId);
      const n = await tx.friendship.count({ where: { requestedById: userId, acceptedAt: null } });
      if (n >= PENDING_REQUESTS_MAX) return n;
      await tx.friendship.create({ data: { ...pair, requestedById: userId } });
      return null;
    });
    if (waiting !== null) {
      return { error: `You have ${waiting} requests waiting. Wait for some answers, or cancel a few, first.` };
    }
  } catch (err) {
    // Both asked at the same moment: the other request won the row, and
    // this one is now a yes to it.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      await prisma.friendship.updateMany({
        where: { ...pair, acceptedAt: null, requestedById: other.id },
        data: { acceptedAt: new Date() },
      });
    } else {
      throw err;
    }
  }
  refresh();
  return { success: true };
}

/** Say yes to a request someone sent this reader. */
export async function acceptFriendRequest(requestId: string): Promise<void> {
  const userId = await requireUserId();
  const id = idSchema.safeParse(requestId);
  if (!id.success) return;
  const { count } = await prisma.friendship.updateMany({
    where: {
      id: id.data,
      acceptedAt: null,
      // Only the one who was asked can say yes.
      requestedById: { not: userId },
      OR: [{ userAId: userId }, { userBId: userId }],
    },
    data: { acceptedAt: new Date() },
  });
  if (count) securityLog("friend-added", { userId, ip: await actionIp(), method: "request" });
  refresh();
}

/**
 * End a friendship, say no to a request, or take back one this reader
 * sent: all three remove the row, so either can ask again later.
 */
export async function removeFriendship(friendshipId: string): Promise<void> {
  const userId = await requireUserId();
  const id = idSchema.safeParse(friendshipId);
  if (!id.success) return;
  const row = await prisma.friendship.findFirst({
    where: { id: id.data, OR: [{ userAId: userId }, { userBId: userId }] },
    select: { userAId: true, userBId: true },
  });
  if (!row) return;
  await unfriend(row.userAId, row.userBId);
  refresh();
}

/** Stop being friends with someone, found by their id (their page's
 *  "Remove friend"). */
export async function removeFriend(friendId: string): Promise<void> {
  const userId = await requireUserId();
  const id = idSchema.safeParse(friendId);
  if (!id.success || id.data === userId) return;
  await unfriend(userId, id.data);
  refresh();
}

/** The pair's row goes, and with it the shelves either chose to share
 *  with the other, so being friends again starts from nothing shared but
 *  what's shared with every friend. Asks to borrow go too. Books already
 *  lent stay lent in the lender's records, by name, but let go of the
 *  other's account: they leave its list of books lent to it, and the
 *  lender's changes no longer reach its copy. */
async function unfriend(a: string, b: string) {
  const ownedBy = (owner: string) => [{ shelf: { userId: owner } }, { smartShelf: { userId: owner } }];
  await prisma.$transaction([
    prisma.friendship.deleteMany({ where: friendPair(a, b) }),
    prisma.shelfShare.deleteMany({
      where: {
        OR: [
          { friendId: b, OR: ownedBy(a) },
          { friendId: a, OR: ownedBy(b) },
        ],
      },
    }),
    prisma.borrowRequest.deleteMany({
      where: {
        OR: [
          { requesterId: b, book: { userId: a } },
          { requesterId: a, book: { userId: b } },
        ],
      },
    }),
    prisma.loan.updateMany({
      where: {
        OR: [
          { borrowerId: b, book: { userId: a } },
          { borrowerId: a, book: { userId: b } },
        ],
      },
      data: { borrowerId: null, borrowerBookId: null },
    }),
  ]);
}

/** Make an invite link. Answers with its secret, which the page turns into
 *  the whole link, or why it couldn't. */
export async function createInvite(): Promise<{ token?: string; error?: string }> {
  const userId = await requireUserId();
  if (!invitesEnabled()) return { error: "Invite links are turned off on this server." };

  const now = new Date();
  const token = newInviteToken();
  // Counted and made under a lock on the reader's links (lib/list-lock.ts).
  const open = await prisma.$transaction(async (tx) => {
    await lockList(tx, "invites", userId);
    await tx.invite.deleteMany({ where: { userId, expiresAt: { lte: now } } });
    const n = await tx.invite.count({ where: { userId } });
    if (n >= INVITE_MAX) return n;
    await tx.invite.create({
      data: { id: token, userId, expiresAt: new Date(now.getTime() + INVITE_DAYS * DAY_MS) },
    });
    return null;
  });
  if (open !== null) {
    return { error: `You have ${open} unused invite links. Cancel one to make another.` };
  }
  securityLog("invite-created", { userId, ip: await actionIp() });
  revalidatePath("/friends");
  return { token };
}

/**
 * Someone already signed in opened an invite link: be friends with whoever
 * sent it. The link is used up, as it would be by a sign-up.
 */
export async function acceptInvite(token: string): Promise<{ error?: string }> {
  const userId = await requireUserId();
  const invite = await usableInvite(token);
  if (!invite) return { error: "That invite link has been used, cancelled or has expired." };
  if (invite.userId === userId) return { error: "That’s your own invite link. Send it to someone else." };

  const pair = friendPair(userId, invite.userId);
  const existing = await prisma.friendship.findUnique({
    where: { userAId_userBId: pair },
    select: { acceptedAt: true },
  });
  if (existing?.acceptedAt) {
    return { error: `You and ${invite.inviter} are already friends, so the link is still unused.` };
  }
  // The link is used up first, and only whoever used it becomes a friend:
  // two readers opening it at the same moment both found it above, but
  // only one of them can delete it (the other waits on that delete, then
  // finds nothing), as with a sign-up on the link (api/register).
  const used = await prisma.$transaction(async (tx) => {
    const { count } = await tx.invite.deleteMany({ where: { id: invite.id, expiresAt: { gt: new Date() } } });
    if (count !== 1) return false;
    await tx.friendship.upsert({
      where: { userAId_userBId: pair },
      create: { ...pair, requestedById: invite.userId, acceptedAt: new Date() },
      // A request either way already: the link is a yes to it.
      update: { acceptedAt: new Date() },
    });
    return true;
  });
  if (!used) return { error: "That invite link has been used, cancelled or has expired." };
  securityLog("friend-added", { userId, ip: await actionIp(), method: "invite link" });
  refresh();
  return {};
}

/** Cancel an unused invite link: it stops working at once. */
export async function cancelInvite(token: string): Promise<void> {
  const userId = await requireUserId();
  if (typeof token !== "string" || token.length > 100) return;
  await prisma.invite.deleteMany({ where: { id: token, userId } });
  revalidatePath("/friends");
}

/**
 * Turn one of the "What friends can see" switches on or off. Merged into
 * the others by the database rather than read, changed and written back:
 * two switches changed at the same moment (another tab, a phone) both keep,
 * so one can't turn back on what the other just stopped sharing.
 */
export async function setSharing(key: SharingKey, on: boolean): Promise<void> {
  const userId = await requireUserId();
  if (!SHARING_KEYS.includes(key) || typeof on !== "boolean") return;
  await prisma.$executeRaw`
    UPDATE "User"
    SET "sharing" = ${JSON.stringify(DEFAULT_SHARING)}::jsonb
      || CASE WHEN jsonb_typeof("sharing") = 'object' THEN "sharing" ELSE '{}'::jsonb END
      || ${JSON.stringify({ [key]: on })}::jsonb
    WHERE "id" = ${userId}`;
  securityLog("sharing-changed", { userId, ip: await actionIp(), method: `${key} ${on ? "on" : "off"}` });
  revalidatePath("/friends");
}
