"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { BookOwnership } from "@/lib/enums";
import { prisma } from "@/lib/prisma";
import { lockList } from "@/lib/list-lock";
import { getPreferences } from "@/lib/current-user";
import { dayKey, keyToUtcDate } from "@/lib/dates";
import { friendByName, friendsOf } from "@/lib/friends";
import { BORROW_ASKS_MAX, LENT_BOOK_SELECT, lendToFriend, whoHasIt } from "@/lib/friend-loans";
import { defaultDueKey } from "@/lib/loans";
import { idSchema } from "@/lib/reading-log-input";
import { canSeeFriendBook } from "@/lib/shelf-sharing";
import { requireUserId } from "@/lib/actions/helpers";

/**
 * Asking a friend to borrow one of their books, and answering such an ask.
 * See lib/friend-loans.ts for what lending to a friend does.
 */

/** Ask to borrow a friend's copy: one they own, can be seen by this reader,
 *  and haven't lent to them already. Asking twice is the same ask. */
export async function askToBorrow(friendUsername: string, bookId: string): Promise<{ error?: string }> {
  const userId = await requireUserId();
  const id = idSchema.safeParse(bookId);
  if (!id.success || typeof friendUsername !== "string") return { error: "Book not found" };
  const friend = await friendByName(userId, friendUsername);
  if (!friend || !(await canSeeFriendBook(userId, friend, id.data))) return { error: "Book not found" };

  const book = await prisma.book.findUniqueOrThrow({
    where: { id: id.data },
    select: { ownership: true, loans: { where: { returnedAt: null }, select: { borrowerId: true } } },
  });
  if (book.ownership !== BookOwnership.OWNED) return { error: `${friend.username} has no copy to lend.` };
  if (book.loans.some((l) => l.borrowerId === userId)) return { error: "They’ve lent it to you already." };

  // Counted and asked under a lock on the reader's asks (lib/list-lock.ts).
  let full = false;
  try {
    full = await prisma.$transaction(async (tx) => {
      await lockList(tx, "borrow-asks", userId);
      if ((await tx.borrowRequest.count({ where: { requesterId: userId } })) >= BORROW_ASKS_MAX) return true;
      await tx.borrowRequest.create({ data: { bookId: id.data, requesterId: userId } });
      return false;
    });
  } catch (e) {
    // Asked for this book already, a moment ago.
    if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
  }
  if (full) return { error: `You’re asking for ${BORROW_ASKS_MAX} books already. Wait for an answer first.` };
  revalidatePath("/", "layout");
  return {};
}

/** Take back an ask to borrow this book. */
export async function cancelBorrowAsk(bookId: string): Promise<void> {
  const userId = await requireUserId();
  const id = idSchema.safeParse(bookId);
  if (!id.success) return;
  await prisma.borrowRequest.deleteMany({ where: { bookId: id.data, requesterId: userId } });
  revalidatePath("/", "layout");
}

/**
 * Yes to an ask: lend the book to the friend who asked, from today, due
 * back after the reader's usual lending time (Settings > Lending).
 */
export async function lendToAsker(requestId: string): Promise<{ error?: string }> {
  const userId = await requireUserId();
  const id = idSchema.safeParse(requestId);
  if (!id.success) return { error: "That ask has gone." };

  const ask = await prisma.borrowRequest.findFirst({
    where: { id: id.data, book: { userId } },
    select: {
      requesterId: true,
      book: {
        select: {
          ...LENT_BOOK_SELECT,
          user: { select: { username: true } },
        },
      },
    },
  });
  if (!ask) return { error: "That ask has gone." };
  const friend = (await friendsOf(userId)).find((f) => f.id === ask.requesterId);
  if (!friend) {
    await prisma.borrowRequest.delete({ where: { id: id.data } });
    return { error: "You aren’t friends with them any more." };
  }
  const { user, ...book } = ask.book;
  if (book.ownership !== BookOwnership.OWNED) return { error: "Only a copy you own can be lent out." };

  const prefs = await getPreferences();
  const now = new Date();
  const due = defaultDueKey(dayKey(now, prefs.timeZone || undefined), prefs.loanPeriod);
  const has = await prisma.$transaction(async (tx) => {
    const borrower = await whoHasIt(tx, userId, book.id);
    if (borrower !== null) return borrower;
    await lendToFriend(tx, {
      lender: user.username,
      book,
      friend,
      lentAt: now,
      dueAt: due ? keyToUtcDate(due) : null,
      note: null,
    });
    return null;
  });
  if (has !== null) return { error: `It’s lent to ${has} right now. Mark it returned first.` };
  revalidatePath("/", "layout");
  return {};
}

/** "Not now": the ask goes, and the friend can ask again later. */
export async function turnDownBorrowAsk(requestId: string): Promise<void> {
  const userId = await requireUserId();
  const id = idSchema.safeParse(requestId);
  if (!id.success) return;
  await prisma.borrowRequest.deleteMany({ where: { id: id.data, book: { userId } } });
  revalidatePath("/", "layout");
}
