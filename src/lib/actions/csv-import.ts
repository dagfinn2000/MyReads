"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { BookFormat, BookOwnership } from "@/lib/enums";
import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/actions/helpers";
import { getPreferences } from "@/lib/current-user";
import { importLibrary } from "@/lib/import";
import { binBooks } from "@/lib/recently-deleted";
import { CSV_LIMITS, csvBookToBackup, sameBookKeys, type CsvBook } from "@/lib/csv-import";

/**
 * The server side of Import from Goodreads and StoryGraph (/books/import,
 * lib/csv-import.ts). The file is read in the browser; its books come here
 * a batch at a time and are added by the backup restore's own writer.
 */

/** What the review step needs to know about the library: the keys of the
 *  books already in it (sameBookKeys), and its shelves' names. */
export async function csvImportLibrary(): Promise<{ keys: string[]; shelves: string[] }> {
  const userId = await requireUserId();
  const [books, shelves] = await Promise.all([
    prisma.book.findMany({ where: { userId }, select: { title: true, authors: true, isbn: true } }),
    prisma.shelf.findMany({ where: { userId }, select: { name: true }, orderBy: { name: "asc" } }),
  ]);
  return { keys: [...new Set(books.flatMap(sameBookKeys))], shelves: shelves.map((s) => s.name) };
}

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable();
const text = (max: number) => z.string().max(max);

const csvBookSchema: z.ZodType<CsvBook> = z.object({
  title: text(CSV_LIMITS.title).min(1),
  authors: z.array(text(CSV_LIMITS.author)).max(CSV_LIMITS.authors),
  isbn: text(20).nullable(),
  pageCount: z.number().int().min(1).max(100_000).nullable(),
  published: text(20).nullable(),
  format: z.enum(BookFormat).nullable(),
  owned: z.boolean(),
  shelf: text(CSV_LIMITS.shelf),
  rating: z.number().int().min(1).max(10).nullable(),
  review: text(CSV_LIMITS.review).nullable(),
  notes: text(CSV_LIMITS.notes).nullable(),
  passes: z.array(z.object({ start: day, finish: day })).max(CSV_LIMITS.passes),
  readCount: z.number().int().min(0).max(1000),
  added: day,
  shelves: z.array(text(CSV_LIMITS.shelf)).max(CSV_LIMITS.shelves),
  moods: z.array(text(CSV_LIMITS.shelf)).max(CSV_LIMITS.moods),
  seriesName: text(CSV_LIMITS.series).nullable(),
  seriesNumber: z.number().min(0).max(10_000).nullable(),
});

/** One batch: kept under a server action's 1 MB by the page. */
const batchSchema = z.object({
  books: z.array(csvBookSchema).min(1).max(500),
  options: z.object({
    statuses: z.record(text(CSV_LIMITS.shelf), text(40)).refine((r) => Object.keys(r).length <= 200),
    shelvesAs: z.enum(["shelves", "tags", "none"]),
    unowned: z.enum(BookOwnership),
  }),
});

export type CsvImportResult =
  | {
      /** The new books, for Undo and for filling in from the catalogues. */
      ids: string[];
      /** Already in the library (or twice in the file), so left out. */
      skipped: number;
      /** Couldn't be added as they were. */
      invalid: number;
      /** Set when the batch stopped part way; the books counted landed. */
      stopped?: string;
    }
  | { error: string };

/**
 * Adds one batch of the file's books, as the reader chose on the review
 * step. A book already in the library, by ISBN or by title and first
 * author, is left as it is, so the same file can be imported again.
 */
export async function importCsvBooks(input: unknown): Promise<CsvImportResult> {
  const userId = await requireUserId();
  const parsed = batchSchema.safeParse(input);
  if (!parsed.success) return { error: "Those books couldn’t be read." };
  const { books, options } = parsed.data;

  const prefs = await getPreferences();
  const payload = {
    format: "myreads-export",
    version: 1,
    shelves: [],
    readingGoals: [],
    pageGoals: [],
    books: books.map((b) => csvBookToBackup(b, options, prefs)),
  };
  const ids: string[] = [];
  const result = await importLibrary(userId, payload, undefined, { createdIds: ids });
  if ("error" in result) return { error: "Those books couldn’t be read." };

  revalidatePath("/books");
  revalidatePath("/stats");
  revalidatePath("/reading");
  return {
    ids,
    skipped: result.booksSkipped,
    invalid: result.booksInvalid,
    ...(result.incomplete && { stopped: result.incomplete.reason }),
  };
}

/** The most books one Undo takes back: a whole file's worth. */
const MAX_UNDO = 20_000;

const undoSchema = z.object({
  ids: z.array(z.string().min(1).max(64)).max(MAX_UNDO),
  shelves: z.array(text(CSV_LIMITS.shelf)).max(1000),
});

/**
 * Undo an import: its books go to Recently deleted, where they can still be
 * put back for 30 days, and the shelves it made go if no book is left on
 * them.
 */
export async function undoCsvImport(input: unknown): Promise<{ count: number } | { error: string }> {
  const userId = await requireUserId();
  const parsed = undoSchema.safeParse(input);
  if (!parsed.success) return { error: "Nothing to undo." };
  const count = parsed.data.ids.length > 0 ? await binBooks(userId, parsed.data.ids) : 0;
  if (parsed.data.shelves.length > 0) {
    await prisma.shelf.deleteMany({
      where: { userId, name: { in: parsed.data.shelves }, books: { none: {} } },
    });
  }
  revalidatePath("/books");
  revalidatePath("/stats");
  revalidatePath("/reading");
  return { count };
}
