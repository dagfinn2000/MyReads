import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { isbnWhere } from "@/lib/isbn";
import { escapeLike, foldForSearch } from "@/lib/utils";

/**
 * "Is this book already in the library?" for the shelf scan and GET
 * /api/library/check: the exact edition by ISBN in either form, then the
 * same title by the same author in any edition.
 */

/** What a match says about the book: enough to word it the way the check
 *  page does (lib/check-verdict.ts) and to mark it owned. */
const matchSelect = { id: true, title: true, ownership: true, format: true } as const;

/** The user's book with this ISBN, in its 10- or 13-digit form. */
export function findBookByIsbn(userId: string, isbn: string) {
  return prisma.book.findFirst({
    where: { userId, ...isbnWhere(isbn) },
    select: matchSelect,
  });
}

/**
 * The user's books whose searchText holds the title (folded, so "Bronte"
 * finds "Brontë") and, when known, the author's surname, which keeps a
 * short title from matching half the library.
 */
export function sameTitleWhere(userId: string, title: string, author?: string | null): Prisma.BookWhereInput {
  const surname = (author ?? "").split(/\s+/).filter(Boolean).pop();
  return {
    userId,
    AND: [
      { searchText: { contains: escapeLike(foldForSearch(title)) } },
      ...(surname ? [{ searchText: { contains: escapeLike(foldForSearch(surname)) } }] : []),
    ],
  };
}

/** A book of the user's with the same title by the same author. */
export function findBookByTitle(userId: string, title: string, author?: string | null) {
  return prisma.book.findFirst({ where: sameTitleWhere(userId, title, author), select: matchSelect });
}
