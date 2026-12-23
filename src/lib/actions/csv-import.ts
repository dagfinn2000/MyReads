"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { BookFormat, BookOwnership } from "@/lib/enums";
import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/actions/helpers";
import { takeMetadataBudget } from "@/lib/api-guard";
import { BACKUP_FORMAT, BACKUP_VERSION } from "@/lib/backup-format";
import { catalogueBookValues } from "@/lib/catalogue-values";
import { localizeCoverAfterResponse } from "@/lib/cover-localize";
import { getPreferences } from "@/lib/current-user";
import { importLibrary } from "@/lib/import";
import { isbnVariants, normalizeIsbn } from "@/lib/isbn";
import { CataloguesUnreachableError, getBookDetails, searchBooks, type BookMetadata } from "@/lib/metadata";
import { idSchema } from "@/lib/reading-log-input";
import { binBooks } from "@/lib/recently-deleted";
import { busyMessage, takeRestoreTurn } from "@/lib/restore-limits";
import { tagImportFor } from "@/lib/user-tags";
import { isAllowedCoverUrl } from "@/lib/validation";
import { CSV_LIMITS, csvBookToBackup, reviewKeys, sameWork, type CsvBook } from "@/lib/csv-import";
import { RECOMMENDER_MAX } from "@/lib/recommended";

/**
 * The server side of Import from Goodreads and StoryGraph (/books/import,
 * lib/csv-import.ts). The file is read in the browser; its books come here
 * a batch at a time and are added by the backup restore's own writer.
 */

/** What the review step needs to know about the library: the keys of the
 *  books already in it (reviewKeys), and its shelves' names. */
export async function csvImportLibrary(): Promise<{ keys: string[]; shelves: string[] }> {
  const userId = await requireUserId();
  const [books, shelves] = await Promise.all([
    prisma.book.findMany({ where: { userId }, select: { title: true, authors: true, isbn: true } }),
    prisma.shelf.findMany({ where: { userId }, select: { name: true }, orderBy: { name: "asc" } }),
  ]);
  return { keys: [...new Set(books.flatMap((b) => reviewKeys(b, "library")))], shelves: shelves.map((s) => s.name) };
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
  recommendedBy: text(RECOMMENDER_MAX).nullable().catch(null),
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
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    shelves: [],
    goals: [],
    books: books.map((b) => csvBookToBackup(b, options, prefs)),
  };
  const ids: string[] = [];
  // One import or restore at a time per account: two at once each looked
  // for duplicates before the other wrote, so both added every book.
  const turn = takeRestoreTurn(userId, { big: false });
  if (typeof turn === "string") return { error: busyMessage(turn) };
  let result: Awaited<ReturnType<typeof importLibrary>>;
  try {
    result = await importLibrary(userId, payload, undefined, { createdIds: ids });
  } finally {
    turn.release();
  }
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

/** What asking the catalogues about one imported book came to. */
export type CatalogueFillResult =
  | { kind: "filled"; cover: boolean }
  | { kind: "nothing" }
  /** The lookup budget is spent: ask again after the wait. */
  | { kind: "paused"; retryInMs: number }
  | { kind: "error"; message: string };

/** A search, then the work, the exact edition and Google Books: the
 *  budget units one book costs, as the shelf scan counts them. */
const FILL_COST = 3;

/**
 * After an import: asks the catalogues about one of the new books and fills
 * in what the export didn't have: its cover, page count, description, year,
 * Open Library id and, by the reader's tag settings, tags. A book with an
 * ISBN is found by it; one without, by its title and author, and only a
 * row with the same title by the same author counts (lib/csv-import.ts
 * sameWork). Only what's still empty is filled, and a book changed since
 * it was read here is left alone. Spends the reader's lookup budget like
 * the add page; nothing is revalidated, the page refreshes once at the end.
 */
export async function fillFromCatalogues(bookId: unknown): Promise<CatalogueFillResult> {
  const userId = await requireUserId();
  const id = idSchema.safeParse(bookId);
  if (!id.success) return { kind: "error", message: "Book not found" };
  const book = await prisma.book.findFirst({
    where: { id: id.data, userId },
    select: {
      title: true,
      authors: true,
      isbn: true,
      openLibraryId: true,
      coverUrl: true,
      pageCount: true,
      description: true,
      publishedDate: true,
      tags: true,
      format: true,
      language: true,
      translatedFrom: true,
      updatedAt: true,
    },
  });
  if (!book) return { kind: "nothing" };
  const wantPages = book.pageCount == null && book.format !== BookFormat.AUDIOBOOK;
  if (book.coverUrl && !wantPages && book.description && book.publishedDate && book.openLibraryId) {
    return { kind: "nothing" };
  }

  const budget = takeMetadataBudget(userId, FILL_COST);
  if (!budget.ok) return { kind: "paused", retryInMs: budget.retryInMs };
  const prefs = await getPreferences();
  const author = book.authors[0] ?? "";

  let row: BookMetadata | null = null;
  try {
    if (book.isbn) {
      const variants = isbnVariants(book.isbn);
      row =
        (await searchBooks(book.isbn, prefs.catalogues)).find(
          (r) => r.isbn && variants.includes(normalizeIsbn(r.isbn)),
        ) ?? null;
    }
    // No ISBN, or none the catalogues know: by title and author, when
    // there's budget for the extra search.
    if (!row && !book.openLibraryId && (!book.isbn || takeMetadataBudget(userId).ok)) {
      const rows = await searchBooks(`${book.title} ${author}`.trim(), prefs.catalogues);
      row = rows.find((r) => sameWork(r, book)) ?? null;
    }
  } catch (e) {
    if (e instanceof CataloguesUnreachableError) return { kind: "error", message: "Couldn’t reach the book catalogues." };
    throw e;
  }
  if (!row && !book.isbn && !book.openLibraryId) return { kind: "nothing" };

  const details = await getBookDetails(
    {
      openLibraryId: book.openLibraryId ?? row?.openLibraryId ?? null,
      // A row found by title may be any edition: its ISBN isn't this copy's.
      isbn: book.isbn,
      title: book.title,
      author,
    },
    prefs.catalogues,
  ).catch(() => null);
  if (!row && !details) return { kind: "nothing" };

  const values = catalogueBookValues(row, details, await tagImportFor(userId, prefs), book.isbn ?? undefined);
  const cover =
    !book.coverUrl && /^https?:\/\//i.test(values.coverUrl) && values.coverUrl.length <= 2000 && isAllowedCoverUrl(values.coverUrl)
      ? values.coverUrl
      : null;
  const pages = wantPages && /^[1-9]\d{0,4}$|^100000$/.test(values.pageCount) ? Number(values.pageCount) : null;
  const data = {
    ...(cover && { coverUrl: cover }),
    ...(pages && { pageCount: pages }),
    ...(!book.description && values.description && { description: values.description.slice(0, 10_000) }),
    ...(!book.publishedDate && values.publishedDate && { publishedDate: values.publishedDate.slice(0, 20) }),
    ...(!book.openLibraryId && values.openLibraryId && { openLibraryId: values.openLibraryId.slice(0, 50) }),
    // Only for this copy's own ISBN: a book found by title may be another
    // edition, in another language.
    ...(!book.language && book.isbn && values.language && { language: values.language }),
    ...(!book.language &&
      !book.translatedFrom &&
      book.isbn &&
      values.translatedFrom && { translatedFrom: values.translatedFrom }),
    ...(book.tags.length === 0 &&
      values.tags && { tags: [...new Set(values.tags.split(",").map((t) => t.trim()).filter(Boolean))].slice(0, 20) }),
  };
  if (Object.keys(data).length === 0) return { kind: "nothing" };

  // Unless the reader saved the book in the meantime.
  const updated = await prisma.book.updateMany({ where: { id: id.data, userId, updatedAt: book.updatedAt }, data });
  if (updated.count === 0) return { kind: "nothing" };
  if (cover) localizeCoverAfterResponse(id.data, cover, userId);
  return { kind: "filled", cover: !!cover };
}

/** Called when a run of fills is done, so the library shows them. */
export async function finishCatalogueFill(): Promise<void> {
  await requireUserId();
  revalidatePath("/books");
  revalidatePath("/reading");
}
