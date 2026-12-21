import type { Prisma } from "@prisma/client";
import type { ReadingStatus } from "@/lib/enums";

/**
 * Holds one of the reader's books until the transaction ends, so a check
 * ("is it out on loan?", "is it still being read?") and the write that
 * rests on it can't be split by the same thing done at the same moment:
 * in two tabs, on the phone and the computer, or by a log sent again. The
 * second one waits here, then sees what the first one wrote.
 *
 * Call it before anything else in the transaction, and check again after
 * it. Returns the book's status as it is now, or null when the reader has
 * no such book. The lock leaves the book readable, and doesn't hold up
 * rows being added to it (NO KEY).
 */
export async function lockBook(
  tx: Prisma.TransactionClient,
  userId: string,
  bookId: string,
): Promise<{ status: ReadingStatus } | null> {
  const [row] = await tx.$queryRaw<{ status: ReadingStatus }[]>`
    SELECT "status"::text AS "status" FROM "Book"
    WHERE "id" = ${bookId} AND "userId" = ${userId}
    FOR NO KEY UPDATE`;
  return row ?? null;
}
