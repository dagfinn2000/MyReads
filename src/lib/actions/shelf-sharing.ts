"use server";

import { revalidatePath } from "next/cache";
import { BookOwnership, ReadingStatus, ShelfSharing } from "@/lib/enums";
import { coverForCopy } from "@/lib/cover-uploads";
import { prisma } from "@/lib/prisma";
import { friendByName, friendIds } from "@/lib/friends";
import { findBookByIsbn, findBookByTitle } from "@/lib/library-match";
import { idSchema } from "@/lib/reading-log-input";
import { canSeeFriendBook } from "@/lib/shelf-sharing";
import { buildSearchText } from "@/lib/utils";
import { CATALOGUE_SELECT } from "@/lib/book-copy";
import { requireUserId } from "@/lib/actions/helpers";
import { tidyRecommender } from "@/lib/recommended";
import { knownRecommenders } from "@/lib/recommended-query";
import { actionIp } from "@/lib/action-ip";
import { securityLog } from "@/lib/security-log";

/**
 * Sharing shelves with friends, and taking a friend's book into one's own
 * library. See lib/shelf-sharing.ts for who sees what.
 */

/**
 * Share one of the reader's shelves, either kind: with no one, every
 * friend, or the friends in `chosen` (only current friends count; anyone
 * else is dropped). Choosing nobody is the same as not sharing it.
 */
export async function setShelfSharing(
  shelfId: string,
  sharing: ShelfSharing,
  chosen: string[] = [],
): Promise<{ error?: string }> {
  const userId = await requireUserId();
  const id = idSchema.safeParse(shelfId);
  if (!id.success || !Object.values(ShelfSharing).includes(sharing) || !Array.isArray(chosen)) {
    return { error: "Shelf not found" };
  }

  const [hand, smart] = await Promise.all([
    prisma.shelf.findFirst({ where: { id: id.data, userId }, select: { id: true } }),
    prisma.smartShelf.findFirst({ where: { id: id.data, userId }, select: { id: true } }),
  ]);
  if (!hand && !smart) return { error: "Shelf not found" };

  const friends = new Set(await friendIds(userId));
  const picked = sharing === ShelfSharing.CHOSEN ? [...new Set(chosen)].filter((f) => friends.has(f)) : [];
  const settled = sharing === ShelfSharing.CHOSEN && picked.length === 0 ? ShelfSharing.PRIVATE : sharing;
  const key = hand ? { shelfId: id.data } : { smartShelfId: id.data };

  await prisma.$transaction([
    hand
      ? prisma.shelf.update({ where: { id: id.data }, data: { sharing: settled } })
      : prisma.smartShelf.update({ where: { id: id.data }, data: { sharing: settled } }),
    prisma.shelfShare.deleteMany({ where: key }),
    prisma.shelfShare.createMany({ data: picked.map((friendId) => ({ ...key, friendId })) }),
  ]);
  securityLog("sharing-changed", { userId, ip: await actionIp(), method: `shelf ${settled.toLowerCase()}` });

  revalidatePath("/friends");
  revalidatePath("/books");
  return {};
}

/**
 * Put a friend's book in the reader's own library, as one they want to
 * read and don't have: its catalogue details only, never the friend's
 * reading, rating or notes, and the friend as who recommended it. If the reader has it already (by ISBN, or the
 * same title by the same author), that one is the answer instead.
 */
export async function addFriendBook(
  friendUsername: string,
  bookId: string,
): Promise<{ id?: string; existing?: boolean; error?: string }> {
  const userId = await requireUserId();
  const id = idSchema.safeParse(bookId);
  if (!id.success || typeof friendUsername !== "string") return { error: "Book not found" };
  const friend = await friendByName(userId, friendUsername);
  if (!friend || !(await canSeeFriendBook(userId, friend, id.data))) return { error: "Book not found" };

  const book = await prisma.book.findUniqueOrThrow({
    where: { id: id.data },
    select: CATALOGUE_SELECT,
  });

  const mine =
    (book.isbn ? await findBookByIsbn(userId, book.isbn) : null) ??
    (await findBookByTitle(userId, book.title, book.authors[0]));
  if (mine) return { id: mine.id, existing: true };

  const created = await prisma.book.create({
    data: {
      ...book,
      // A photo of the friend's becomes the reader's own (lib/cover-uploads.ts).
      coverUrl: await coverForCopy(prisma, userId, book.coverUrl),
      userId,
      status: ReadingStatus.WANT_TO_READ,
      ownership: BookOwnership.WISHLIST,
      // Found on their shelf: theirs is the recommendation, spelt as the
      // reader already spells them.
      recommendedBy: tidyRecommender(friend.username, await knownRecommenders(userId)),
      searchText: buildSearchText(book.title, book.authors, book.seriesName),
    },
    select: { id: true },
  });

  revalidatePath("/books");
  return { id: created.id };
}
