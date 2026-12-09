"use server";

import { revalidatePath } from "next/cache";
import { BookOwnership, ReadingStatus, ShelfSharing } from "@/lib/enums";
import { prisma } from "@/lib/prisma";
import { friendByName, friendIds } from "@/lib/friends";
import { findBookByIsbn, findBookByTitle } from "@/lib/library-match";
import { idSchema } from "@/lib/reading-log-input";
import { canSeeFriendBook } from "@/lib/shelf-sharing";
import { buildSearchText } from "@/lib/utils";
import { requireUserId } from "@/lib/actions/helpers";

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

  revalidatePath("/friends");
  revalidatePath("/books");
  return {};
}

/**
 * Put a friend's book in the reader's own library, as one they want to
 * read and don't have: its catalogue details only, never the friend's
 * reading, rating or notes. If the reader has it already (by ISBN, or the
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
    select: {
      title: true,
      authors: true,
      isbn: true,
      description: true,
      coverUrl: true,
      pageCount: true,
      lengthMinutes: true,
      publishedDate: true,
      seriesName: true,
      seriesNumber: true,
      openLibraryId: true,
      format: true,
    },
  });

  const mine =
    (book.isbn ? await findBookByIsbn(userId, book.isbn) : null) ??
    (await findBookByTitle(userId, book.title, book.authors[0]));
  if (mine) return { id: mine.id, existing: true };

  const created = await prisma.book.create({
    data: {
      ...book,
      userId,
      status: ReadingStatus.WANT_TO_READ,
      ownership: BookOwnership.WISHLIST,
      searchText: buildSearchText(book.title, book.authors, book.seriesName),
    },
    select: { id: true },
  });

  revalidatePath("/books");
  return { id: created.id };
}
