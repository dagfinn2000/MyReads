import type { Prisma } from "@prisma/client";
import { BookOwnership, ReadingStatus } from "@/lib/enums";
import { FRIENDS_LIST_SHOWN } from "@/lib/page-limits";
import { prisma } from "@/lib/prisma";
import { CATALOGUE_SELECT, type CatalogueBook } from "@/lib/book-copy";
import { lockBook } from "@/lib/book-lock";
import { coverForCopy } from "@/lib/cover-uploads";
import { isbnWhere } from "@/lib/isbn";
import { lockList } from "@/lib/list-lock";
import { sameTitleWhere } from "@/lib/library-match";
import { buildSearchText, foldForSearch } from "@/lib/utils";

/**
 * Lending between friends on this server. A loan to a friend is an
 * ordinary Loan (lib/actions/loans.ts) that also names them, and their
 * library gets the book as one they borrowed from the lender: the copy
 * they had already (on their wishlist, say), or a new one with the
 * catalogue details. Returning it marks their copy "No longer have it";
 * a due date follows their copy as its "Finish by" day until they change
 * that themselves.
 *
 * A friend can also ask to borrow a copy they can see (BorrowRequest). The
 * owner answers by lending it, which takes the ask away, or with "Not now".
 */

/** Most books a reader can be asking to borrow at once. */
export const BORROW_ASKS_MAX = 20;

/** Most books one reader can have out with one friend at once that the
 *  friend didn't ask for: each puts a book in the friend's library. */
export const LENT_UNASKED_MAX = 50;

/** Whether `lenderId` may lend `friendId` another book they didn't ask
 *  for, counted under a lock on the two's loans (lib/list-lock.ts). */
export async function roomToLend(tx: Tx, lenderId: string, friendId: string): Promise<boolean> {
  await lockList(tx, "loans-to", `${lenderId}:${friendId}`);
  const out = await tx.loan.count({ where: { borrowerId: friendId, returnedAt: null, book: { userId: lenderId } } });
  return out < LENT_UNASKED_MAX;
}

/** Text that reorders what's around it (embeddings, overrides, isolates):
 *  in a book put in someone else's library, it could make a title read as
 *  something else, or turn the words beside it round. */
const DIRECTION_CONTROLS = /[\u202A-\u202E\u2066-\u2069]/g;

function withoutDirectionControls<T>(value: T): T {
  if (typeof value === "string") return value.replace(DIRECTION_CONTROLS, "") as T;
  if (Array.isArray(value)) return value.map((v) => withoutDirectionControls(v)) as T;
  return value;
}

/** The book statuses a "Finish by" day means anything for (lib/finish-by.ts). */
const FINISHING = [ReadingStatus.WANT_TO_READ, ReadingStatus.READING];

/** What the lending side needs of the lent book. */
export const LENT_BOOK_SELECT = { id: true, ownership: true, ...CATALOGUE_SELECT } as const;
export type LentBook = Prisma.BookGetPayload<{ select: typeof LENT_BOOK_SELECT }>;

type Tx = Prisma.TransactionClient;

/** Only the catalogue details of a book read with more, without
 *  direction controls. */
function catalogueOf(book: CatalogueBook): CatalogueBook {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(CATALOGUE_SELECT)) {
    out[key] = withoutDirectionControls(book[key as keyof CatalogueBook]);
  }
  return out as CatalogueBook;
}

/**
 * The friend's copy of the book, if they have one: the same edition by
 * ISBN, or a book whose title is the same (not merely containing it, as
 * "Dune" is in "Dune Messiah") by the same author.
 */
async function friendsCopy(tx: Tx, friendId: string, book: CatalogueBook) {
  const select = {
    id: true,
    title: true,
    ownership: true,
    status: true,
    finishBy: true,
    lentToMe: { select: { returnedAt: true } },
  } as const;
  if (book.isbn) {
    const byIsbn = await tx.book.findFirst({ where: { userId: friendId, ...isbnWhere(book.isbn) }, select });
    if (byIsbn) return byIsbn;
  }
  const title = foldForSearch(book.title);
  const candidates = await tx.book.findMany({
    where: sameTitleWhere(friendId, book.title, book.authors[0]),
    select,
    take: 10,
  });
  return candidates.find((c) => foldForSearch(c.title) === title) ?? null;
}

/**
 * Where a lent book goes in the friend's library: their own copy of it,
 * now marked borrowed from the lender, or a new one. Null when theirs is a
 * copy they own (lending it to them changes nothing there), or is on loan
 * to them from someone else already.
 */
async function borrowedCopy(
  tx: Tx,
  friendId: string,
  lender: string,
  book: CatalogueBook,
  dueAt: Date | null,
): Promise<string | null> {
  const theirs = await friendsCopy(tx, friendId, book);
  if (theirs) {
    if (theirs.ownership === BookOwnership.OWNED) return null;
    if (theirs.lentToMe && !theirs.lentToMe.returnedAt) return null;
    // A loan given back long ago lets go of the copy, which can be linked
    // to one loan at a time.
    if (theirs.lentToMe) {
      await tx.loan.updateMany({ where: { borrowerBookId: theirs.id }, data: { borrowerBookId: null } });
    }
    const finishBy =
      dueAt && !theirs.finishBy && FINISHING.includes(theirs.status as (typeof FINISHING)[number])
        ? { finishBy: dueAt }
        : {};
    await tx.book.update({
      where: { id: theirs.id },
      data: { ownership: BookOwnership.BORROWED, borrowedFrom: lender, ...finishBy },
    });
    return theirs.id;
  }

  const catalogue = catalogueOf(book);
  const created = await tx.book.create({
    data: {
      ...catalogue,
      // A photo of the lender's becomes the friend's own (lib/cover-uploads.ts).
      coverUrl: await coverForCopy(tx, friendId, catalogue.coverUrl),
      userId: friendId,
      status: ReadingStatus.WANT_TO_READ,
      ownership: BookOwnership.BORROWED,
      borrowedFrom: lender,
      finishBy: dueAt,
      searchText: buildSearchText(
        withoutDirectionControls(book.title),
        withoutDirectionControls(book.authors),
        withoutDirectionControls(book.seriesName),
      ),
    },
    select: { id: true },
  });
  return created.id;
}

/**
 * Who has the reader's book now, or null when it's on the shelf. Held to
 * the end of the transaction, so of two loans made at the same moment the
 * second finds the first: one book can't be out twice.
 */
export async function whoHasIt(tx: Tx, userId: string, bookId: string): Promise<string | null> {
  await lockBook(tx, userId, bookId);
  const open = await tx.loan.findFirst({ where: { bookId, returnedAt: null }, select: { borrower: true } });
  return open?.borrower ?? null;
}

/**
 * Lend the book to a friend, inside the caller's transaction: the loan,
 * the copy in their library, and their ask (if they asked) answered. The
 * caller has checked the two are friends and the book is the lender's to
 * lend and not out.
 */
export async function lendToFriend(
  tx: Tx,
  loan: {
    lender: string;
    book: LentBook;
    friend: { id: string; username: string };
    lentAt: Date;
    dueAt: Date | null;
    note: string | null;
  },
): Promise<void> {
  const { book, friend } = loan;
  const copyId = await borrowedCopy(tx, friend.id, loan.lender, book, loan.dueAt);
  await tx.loan.create({
    data: {
      bookId: book.id,
      borrower: friend.username,
      borrowerId: friend.id,
      borrowerBookId: copyId,
      lentAt: loan.lentAt,
      dueAt: loan.dueAt,
      note: loan.note,
    },
  });
  await tx.borrowRequest.deleteMany({ where: { bookId: book.id, requesterId: friend.id } });
}

/** A loan to a friend came back: their copy is no longer theirs to have,
 *  and the day it was due stops being one to finish it by. */
export async function friendCopyReturned(
  tx: Tx,
  loan: { borrowerBookId: string | null; dueAt: Date | null },
): Promise<void> {
  if (!loan.borrowerBookId) return;
  await tx.book.updateMany({
    where: { id: loan.borrowerBookId, ownership: BookOwnership.BORROWED },
    data: { ownership: BookOwnership.GIVEN_AWAY },
  });
  if (loan.dueAt) {
    await tx.book.updateMany({ where: { id: loan.borrowerBookId, finishBy: loan.dueAt }, data: { finishBy: null } });
  }
}

/** The due date moved: the friend's "Finish by" follows, unless they
 *  changed it themselves. */
export async function friendCopyDueMoved(
  tx: Tx,
  loan: { borrowerBookId: string | null; dueAt: Date | null },
  dueAt: Date | null,
): Promise<void> {
  if (!loan.borrowerBookId) return;
  await tx.book.updateMany({
    where: { id: loan.borrowerBookId, finishBy: loan.dueAt, status: { in: FINISHING } },
    data: { finishBy: dueAt },
  });
}

const LISTED_BOOK = { id: true, title: true, authors: true, coverUrl: true } as const;

/**
 * Everything lending between this reader and their friends that is still
 * going on, for the Friends page: what friends lent them, what they lent
 * friends, and the asks either way, the first FRIENDS_LIST_SHOWN of each
 * (lib/page-limits.ts): friends can add to every one of these.
 */
export async function lendingWithFriends(userId: string) {
  const [lentToMe, lentOut, asksIn, asksOut] = await Promise.all([
    prisma.loan.findMany({
      where: { borrowerId: userId, returnedAt: null },
      select: {
        id: true,
        dueAt: true,
        lentAt: true,
        borrowerBookId: true,
        book: { select: { ...LISTED_BOOK, user: { select: { username: true } } } },
      },
      orderBy: { lentAt: "desc" },
      take: FRIENDS_LIST_SHOWN,
    }),
    prisma.loan.findMany({
      where: { book: { userId }, borrowerId: { not: null }, returnedAt: null },
      select: {
        id: true,
        dueAt: true,
        lentAt: true,
        borrower: true,
        borrowerUser: { select: { username: true } },
        book: { select: LISTED_BOOK },
      },
      orderBy: { lentAt: "desc" },
      take: FRIENDS_LIST_SHOWN,
    }),
    prisma.borrowRequest.findMany({
      where: { book: { userId } },
      select: {
        id: true,
        createdAt: true,
        requester: { select: { username: true } },
        book: { select: { ...LISTED_BOOK, loans: { where: { returnedAt: null }, select: { borrower: true } } } },
      },
      orderBy: { createdAt: "asc" },
      take: FRIENDS_LIST_SHOWN,
    }),
    prisma.borrowRequest.findMany({
      where: { requesterId: userId },
      select: {
        id: true,
        createdAt: true,
        book: { select: { ...LISTED_BOOK, user: { select: { username: true } } } },
      },
      orderBy: { createdAt: "desc" },
      take: FRIENDS_LIST_SHOWN,
    }),
  ]);
  return { lentToMe, lentOut, asksIn, asksOut };
}

/** How many friends are asking to borrow this reader's books. */
export function borrowAskCount(userId: string): Promise<number> {
  return prisma.borrowRequest.count({ where: { book: { userId } } });
}

/** Where a friend's book stands for this reader: whether it's a copy the
 *  friend could lend, out with someone (them or not), or asked for. */
export async function friendBookLending(viewerId: string, bookId: string) {
  const [book, open, asked] = await Promise.all([
    prisma.book.findUnique({ where: { id: bookId }, select: { ownership: true } }),
    prisma.loan.findFirst({
      where: { bookId, returnedAt: null },
      select: { borrowerId: true, borrowerBookId: true, lentAt: true, dueAt: true },
    }),
    prisma.borrowRequest.findUnique({
      where: { bookId_requesterId: { bookId, requesterId: viewerId } },
      select: { id: true },
    }),
  ]);
  return {
    lendable: book?.ownership === BookOwnership.OWNED,
    out: open ? { toMe: open.borrowerId === viewerId, ...open } : null,
    asked: !!asked,
  };
}
