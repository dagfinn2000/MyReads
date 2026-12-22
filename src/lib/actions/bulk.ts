"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { BookFormat, ReadingStatus } from "@/lib/enums";
import { authOrUnavailable } from "@/lib/database-health";
import { prisma } from "@/lib/prisma";
import {
  BULK_CHUNK,
  BULK_MAX_MATCHING,
  bulkDeleteSchema,
  bulkSchema,
  chunk,
  retag,
  sameChanges,
  type BulkDeleteInput,
  type BulkInput,
} from "@/lib/bulk";
import { binBooks } from "@/lib/recently-deleted";
import { getPreferences } from "@/lib/current-user";
import { parseFilters } from "@/lib/library-filters";
import { resolveBookWhere } from "@/lib/library-where";
import { settleReadingState } from "@/lib/reading-state";
import { keepsFinishBy } from "@/lib/finish-by";
import { customStatusOf } from "@/lib/statuses";
import { moodOf } from "@/lib/moods";
import { tidyLanguage } from "@/lib/languages";
import { knownLanguages } from "@/lib/languages-query";

export interface BulkResult {
  count?: number;
  error?: string;
  /** The books a delete moved to Recently deleted, for its Undo. */
  ids?: string[];
}

/** Room for thousands of books, each of which can need a write of its own
 *  (tags no two books share, say); Prisma's default gives up after 5
 *  seconds. */
const TRANSACTION_OPTIONS = { timeout: 120_000, maxWait: 10_000 };

/** A transaction that ran out of time becomes "timeout" (everything in it
 *  was rolled back), so the reader gets a message rather than an error
 *  page. Anything else is rethrown. */
function timedOut(err: unknown): "timeout" {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2028") {
    return "timeout";
  }
  throw err;
}

const TOO_LONG = "That took too long. Try fewer books at a time.";

/** Writes each book's own change, a run of books alike at a time. */
async function writeChanges(
  tx: Prisma.TransactionClient,
  userId: string,
  changes: { id: string; data: Prisma.BookUpdateManyMutationInput }[],
): Promise<void> {
  for (const { ids, data } of sameChanges(changes)) {
    for (const part of chunk(ids, BULK_CHUNK)) {
      await tx.book.updateMany({ where: { id: { in: part }, userId }, data });
    }
  }
}

/**
 * The books a bulk action applies to, as a `where` plus how many there are.
 * Either the ids picked on screen, or every book matching the library's
 * URL parameters, found through the same resolveBookWhere call the library
 * page makes, so "all that match" is exactly the books it counted. Both
 * are scoped to `userId`, so ids or a shelf from another account simply
 * match nothing.
 */
async function resolveTarget(
  userId: string,
  target: { bookIds?: string[]; matching?: Record<string, string> },
): Promise<{ where: Prisma.BookWhereInput; count: number } | { error: string }> {
  const where: Prisma.BookWhereInput = target.matching
    ? {
        // resolveBookWhere scopes to the user itself; saying it again costs
        // nothing on an action that can delete thousands of books.
        AND: [
          await resolveBookWhere(userId, parseFilters(target.matching), await getPreferences()),
          { userId },
        ],
      }
    : { id: { in: target.bookIds ?? [] }, userId };

  const count = await prisma.book.count({ where });
  if (count === 0) return { error: "No matching books" };
  if (count > BULK_MAX_MATCHING) {
    return {
      error: `That’s more than ${BULK_MAX_MATCHING.toLocaleString("en-US")} books. Narrow the filters first.`,
    };
  }
  return { where, count };
}

/**
 * Apply changes to many books at once: reading status, format, ownership,
 * tags to add or remove, and/or a shelf to put them on or take them off.
 * The books are the ids picked on screen, each checked against the
 * account, or every book matching the library's filters ("Select all N
 * books that match").
 */
export async function bulkUpdateBooks(input: BulkInput): Promise<BulkResult> {
  const session = await authOrUnavailable();
  if (!session?.user?.id) return { error: "Not authenticated" };
  const userId = session.user.id;

  const parsed = bulkSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const {
    status,
    statusKey,
    format,
    ownership,
    addShelfId,
    removeShelfId,
    addTags,
    removeTags,
    addMood,
    removeMood,
    language: typedLanguage,
  } = parsed.data;

  if (
    !status &&
    !format &&
    !ownership &&
    !addShelfId &&
    !removeShelfId &&
    !addTags?.length &&
    !removeTags?.length &&
    !addMood &&
    !removeMood &&
    !typedLanguage
  ) {
    return { error: "Nothing to apply" };
  }

  const target = await resolveTarget(userId, parsed.data);
  if ("error" in target) return target;

  const owned = await prisma.book.findMany({
    where: target.where,
    select: {
      id: true,
      tags: true,
      status: true,
      statusKey: true,
      dateStarted: true,
      dateFinished: true,
      currentPage: true,
      _count: { select: { reads: true } },
    },
  });
  if (owned.length === 0) return { error: "No matching books" };
  const ownedIds = owned.map((b) => b.id);

  // The shelf is resolved before the transaction so an unknown shelf id is
  // rejected without having written anything.
  let shelf: { id: string; books: { id: string }[] } | null = null;
  if (addShelfId) {
    shelf = await prisma.shelf.findFirst({
      where: { id: addShelfId, userId },
      select: { id: true, books: { select: { id: true } } },
    });
    if (!shelf) return { error: "Shelf not found" };
  }
  let removeFrom: { id: string } | null = null;
  if (removeShelfId) {
    removeFrom = await prisma.shelf.findFirst({
      where: { id: removeShelfId, userId },
      select: { id: true },
    });
    if (!removeFrom) return { error: "Shelf not found" };
  }

  // One unit of work. Applying a status, then tags, then a shelf as three
  // independent writes meant a failure partway through left some of the
  // selection changed and some not — while still reporting the whole batch
  // as updated. "Apply to 20 books" should either happen or not.
  // Books moved to Read with no finish date follow the "Books I add as Read
  // were finished" preference (New books): today, or no date at all.
  const prefs = status || addMood || removeMood ? await getPreferences() : null;
  // Only moods the reader has; a hidden built-in one can still be taken off.
  if ((addMood || removeMood) && prefs) {
    if ((addMood && !moodOf(addMood, prefs)) || (removeMood && !moodOf(removeMood, prefs))) {
      return { error: "Mood not found" };
    }
  }
  const undatedFinish = prefs?.addedAsReadFinished === "undated";
  // One of the reader's own statuses, when it is one on `status`.
  const key = status && prefs ? (customStatusOf({ status, statusKey }, prefs)?.key ?? null) : null;

  // Spelt the way the reader's books already spell it.
  const language = typedLanguage ? tidyLanguage(typedLanguage, await knownLanguages(userId)) : null;

  const outcome = await prisma.$transaction(async (tx) => {
    if (status) {
      // Per book, through the same rules as the reading card: moving a book
      // to Read dates it and counts the read, moving it off Read uncounts
      // it. A bare updateMany of the status left both behind, so bulk-read
      // books were missing from the yearly stats and goal. Books already
      // in the target status only take its custom status (or lose theirs).
      const now = new Date();
      const changes = owned.flatMap((b): { id: string; data: Prisma.BookUpdateManyMutationInput }[] => {
        if (b.status === status) return b.statusKey === key ? [] : [{ id: b.id, data: { statusKey: key } }];
        const next = settleReadingState(
          b.status,
          {
            status,
            dateStarted: b.dateStarted,
            dateFinished: b.dateFinished,
            currentPage: b.currentPage,
          },
          b._count.reads,
          now,
          { undatedFinish },
        );
        // Starting a book, or shelving it anywhere but Want to Read, takes
        // it off Up next.
        const data = {
          ...next,
          statusKey: key,
          ...(status !== ReadingStatus.WANT_TO_READ && { upNextRank: null }),
          // Finished or put down, the finish-by day goes; so does one
          // left over from before, on a book coming back from either.
          ...((!keepsFinishBy(status) || !keepsFinishBy(b.status)) && { finishBy: null }),
          // Off Did Not Finish, or newly put down, the book has no reason
          // for stopping (books already there were skipped above).
          stopReason: null,
        };
        return [{ id: b.id, data }];
      });
      await writeChanges(tx, userId, changes);
    }

    // Format and ownership are plain fields, so a run of books per write.
    // Books already set that way are left alone.
    if (format) {
      for (const part of chunk(ownedIds, BULK_CHUNK)) {
        await tx.book.updateMany({
          where: { id: { in: part }, userId, format: { not: format } },
          // Only an audiobook has a running time.
          data: { format, ...(format !== BookFormat.AUDIOBOOK && { lengthMinutes: null }) },
        });
      }
    }
    if (language) {
      for (const part of chunk(ownedIds, BULK_CHUNK)) {
        await tx.book.updateMany({
          where: { id: { in: part }, userId, NOT: { language } },
          // Not "translated from" the language it's now read in.
          data: { language },
        });
        await tx.book.updateMany({
          where: { id: { in: part }, userId, translatedFrom: language },
          data: { translatedFrom: null },
        });
      }
    }
    if (ownership) {
      for (const part of chunk(ownedIds, BULK_CHUNK)) {
        await tx.book.updateMany({
          where: { id: { in: part }, userId, ownership: { not: ownership } },
          data: { ownership },
        });
      }
    }

    if (addTags?.length || removeTags?.length) {
      // Each book's own list, so existing tags are merged without
      // duplicates — updateMany's `push` would blindly append. Only books
      // whose tags change are written.
      const changes = owned.flatMap((b) => {
        const tags = retag(b.tags, addTags ?? [], removeTags ?? []);
        return tags ? [{ id: b.id, data: { tags } }] : [];
      });
      await writeChanges(tx, userId, changes);
    }

    // Moods in runs of books, in SQL: only the books that lack the mood
    // take it, and only the ones that have it lose it.
    if (addMood) {
      for (const part of chunk(ownedIds, BULK_CHUNK)) {
        await tx.book.updateMany({
          where: { id: { in: part }, userId, NOT: { moods: { has: addMood } } },
          data: { moods: { push: addMood } },
        });
      }
    }
    if (removeMood) {
      for (const part of chunk(ownedIds, BULK_CHUNK)) {
        await tx.$executeRaw`
          UPDATE "Book" SET "moods" = array_remove("moods", ${removeMood}), "updatedAt" = now()
          WHERE "id" = ANY(${part}::text[]) AND "userId" = ${userId} AND ${removeMood} = ANY("moods")`;
      }
    }

    if (shelf) {
      const already = new Set(shelf.books.map((b) => b.id));
      const toConnect = ownedIds.filter((id) => !already.has(id));
      for (const part of chunk(toConnect, BULK_CHUNK)) {
        await tx.shelf.update({
          where: { id: shelf.id },
          data: { books: { connect: part.map((id) => ({ id })) } },
        });
      }
    }

    if (removeFrom) {
      // Disconnecting a book that isn't on the shelf is a no-op.
      for (const part of chunk(ownedIds, BULK_CHUNK)) {
        await tx.shelf.update({
          where: { id: removeFrom.id },
          data: { books: { disconnect: part.map((id) => ({ id })) } },
        });
      }
    }
  }, TRANSACTION_OPTIONS).catch(timedOut);
  if (outcome === "timeout") return { error: TOO_LONG };

  revalidatePath("/books");
  // Status, format and ownership all feed the stats page.
  revalidatePath("/stats");
  return { count: ownedIds.length };
}

/**
 * Delete many books at once, with their reading history, quotes and loans.
 * They go to Recently deleted for 30 days, so the bar can offer Undo. For "every book that matches", the count the confirmation showed
 * must still be the count that matches, or nothing is deleted: a book
 * added or changed in the meantime must not quietly join the delete.
 */
export async function bulkDeleteBooks(input: BulkDeleteInput): Promise<BulkResult> {
  const session = await authOrUnavailable();
  if (!session?.user?.id) return { error: "Not authenticated" };
  const userId = session.user.id;

  const parsed = bulkDeleteSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };

  const target = await resolveTarget(userId, parsed.data);
  if ("error" in target) return target;

  // Checked against the rows about to go, not target.count: a book added
  // between counting and this read would otherwise join the delete.
  const doomed = await prisma.book.findMany({
    where: target.where,
    select: { id: true, coverUrl: true },
  });
  if (parsed.data.matching && doomed.length !== parsed.data.expectedCount) {
    return { error: "The books that match have changed. Check the count and try again." };
  }
  if (doomed.length === 0) return { error: "No matching books" };

  // Into Recently deleted, covers and all, so Undo can bring them back.
  const ids = doomed.map((b) => b.id);
  const moved = await binBooks(userId, ids).catch(timedOut);
  if (moved === "timeout") return { error: TOO_LONG };

  revalidatePath("/books");
  revalidatePath("/stats");
  revalidatePath("/quotes");
  return { count: moved, ids };
}
