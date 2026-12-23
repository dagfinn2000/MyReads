import fs from "node:fs/promises";
import path from "node:path";
import { Prisma } from "@prisma/client";
import { BookFormat, BookOwnership, GoalSpan, GoalUnit, ReadingStatus } from "@/lib/enums";
import { maxGoalDays } from "@/lib/goals";
import {
  CHALLENGE_NAME_MAX,
  CHALLENGE_TARGET_MAX,
  MAX_CHALLENGES,
  challengeQuery,
} from "@/lib/challenges";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { coverFilePath, coversDir, roomForCover } from "@/lib/covers";
import { saveUpload, uploadedBy } from "@/lib/cover-uploads";
import { sniffImageKind } from "@/lib/image-type";
import { buildSearchText, foldForSearch } from "@/lib/utils";
import { isAllowedCoverUrl, shelfNameSchema } from "@/lib/validation";
import { cleanLibraryViewPatch } from "@/lib/library-view";
import { cleanPreferencesPatch, DEFAULT_PREFERENCES, parsePreferences } from "@/lib/preferences";
import { customStatusOf } from "@/lib/statuses";
import { cleanFieldValues } from "@/lib/book-fields";
import { cleanBookMoods } from "@/lib/moods";
import { peopleList, tidyLanguage } from "@/lib/languages";
import { tidyRecommender } from "@/lib/recommended";
import { CHARACTER_NAME_MAX, CHARACTER_NOTE_MAX, CHARACTERS_PER_BOOK } from "@/lib/whos-who";
import { MEANING_MAX, WORD_MAX, WORDS_PER_BOOK } from "@/lib/words";
import { cleanStickers } from "@/lib/stickers";
import { fieldColumns } from "@/lib/field-values";
import { MAX_ENTRY_MINUTES } from "@/lib/reading-time";
import { CHAPTER_MAX, tidyChapter } from "@/lib/book-notes";
import {
  MAX_SAVED_VIEWS,
  SAVED_VIEW_NAME_MAX,
  canonicalViewQueryFromString,
} from "@/lib/saved-views";
import { parseThemeSetting, serializeThemeSetting } from "@/lib/themes";
import { ownThemeRefs, parseOwnThemes } from "@/lib/own-themes";
import { MAX_SHELF_VIEWS, parseShelfViews } from "@/lib/shelf-views";
import { MAX_SMART_SHELVES, smartRulesQuery } from "@/lib/smart-shelves";
import { cleanEmoji, shelfColour } from "@/lib/shelf-look";
import { keepsFinishBy } from "@/lib/finish-by";
import { parseStopReason } from "@/lib/stop-reasons";
import { BACKUP_FORMAT, BACKUP_VERSION, readBackup } from "@/lib/backup-format";
import { sameBookKeys } from "@/lib/csv-import";
import { breather, firstOf, MAX_BACKUP_BOOKS, withinBudget } from "@/lib/restore-limits";

/**
 * Restore of a MyReads backup: the `library.json` from a backup zip (with
 * `getCoverFile` supplying the bundled cover images), or that file on its
 * own. Any version of it restores: lib/backup-format.ts reads an older one
 * as the current one first.
 *
 * Semantics: merge into the current user's library. Books already present —
 * same ISBN, or same title + first author (case-insensitive) — are skipped,
 * so restoring on top of a live library is safe and restoring into a fresh
 * instance brings everything back. A book's local cover path is kept when
 * the file already exists (same instance) or can be restored from the
 * backup, otherwise cleared.
 *
 * Account settings (theme, library view, Preferences) are filled in only
 * where this account hasn't set them: a restore onto a fresh account brings
 * the old setup back, and one onto a live account never undoes choices
 * made since. Saved views and smart shelves merge by name like shelves.
 */

/** The most of each list in one book a restore takes. A list longer than
 *  any real book has is cut there before anything walks it: one book with
 *  a million entries could otherwise hold the server for seconds and make
 *  a single write too big for the database. */
const SHELVES_PER_BOOK = 100;
const AUTHORS_PER_BOOK = 50;
const TAGS_PER_BOOK = 200;
/** Moods, stickers, translators and narrators. */
const SHORT_LIST_PER_BOOK = 200;
const QUOTES_PER_BOOK = 5000;
const NOTES_PER_BOOK = 5000;
const READS_PER_BOOK = 1000;
const PROGRESS_PER_BOOK = 10_000;
const LOANS_PER_BOOK = 1000;
/** New shelves one restore makes, and shelves its list may name. */
const SHELVES_PER_RESTORE = 1000;

/**
 * Shelf names, taken the way the shelf form takes them (trimmed, 1 to 50
 * characters) one by one, so a name that won't do is dropped on its own
 * rather than taking the book's other shelves with it.
 */
const shelfNames = z
  .preprocess(firstOf(SHELVES_PER_BOOK), z.array(z.unknown()))
  .catch([])
  .transform((names) =>
    names.flatMap((name) => {
      const parsed = shelfNameSchema.safeParse(name);
      return parsed.success ? [parsed.data] : [];
    }),
  );

/** Shelves are matched by name in any case, as the shelf form matches them:
 *  a backup's "favourites" is the "Favourites" shelf already here. */
const shelfKey = (name: string) => name.toLowerCase();

/** A date, or none for one that can't be read or isn't in years 1 to 9999:
 *  the database refuses a year 0, which stopped the restore at that book. */
const dateField = z
  .string()
  .nullable()
  .optional()
  .transform((s) => {
    if (!s) return null;
    const d = new Date(s);
    const year = d.getUTCFullYear();
    return year >= 1 && year <= 9999 ? d : null;
  });

/** A quote's or a note's chapter: additive, and one too long to be a
 *  chapter is dropped rather than costing the book. */
const importedChapter = z
  .string()
  .nullable()
  .optional()
  .transform((s) => tidyChapter(s))
  .refine((s) => s === null || s.length <= CHAPTER_MAX)
  .catch(null);

/** Quotes are additive (early backups without them parse to []). */
const importedQuoteSchema = z.object({
  text: z.string().trim().min(1).max(5000),
  page: z.number().int().min(0).max(100000).nullable().optional().catch(null),
  chapter: importedChapter,
  note: z.string().trim().max(2000).nullable().optional(),
  createdAt: dateField,
});

/** The reader's own notes on a book: additive too. */
const importedNoteSchema = z.object({
  text: z.string().trim().min(1).max(5000),
  page: z.number().int().min(0).max(100000).nullable().optional().catch(null),
  chapter: importedChapter,
  createdAt: dateField,
  updatedAt: dateField,
});

/** Who's who on a book (lib/whos-who.ts): additive too. */
const importedCharacterSchema = z.object({
  name: z.string().trim().min(1).max(CHARACTER_NAME_MAX),
  note: z.string().trim().max(CHARACTER_NOTE_MAX).nullable().optional().catch(null),
  page: z.number().int().min(0).max(100000).nullable().optional().catch(null),
  createdAt: dateField,
});

/** Words saved from a book (lib/words.ts): additive too. */
const importedWordSchema = z.object({
  word: z.string().trim().min(1).max(WORD_MAX),
  meaning: z.string().trim().max(MEANING_MAX).nullable().optional().catch(null),
  page: z.number().int().min(0).max(100000).nullable().optional().catch(null),
  createdAt: dateField,
});

/** Past reads are additive too (exports without them parse to []). */
const importedReadSchema = z.object({
  dateStarted: dateField,
  dateFinished: dateField,
  rating: z.number().int().min(1).max(10).nullable().optional().catch(null),
  /** Additive: older exports have no notes on past reads. */
  note: z.string().trim().max(2000).nullable().optional().catch(null),
  createdAt: dateField,
});

/** Lending records are additive too (exports without them parse to []). */
const importedLoanSchema = z.object({
  borrower: z.string().trim().min(1).max(100),
  lentAt: dateField,
  returnedAt: dateField,
  /** Additive: when it was due back. */
  dueAt: dateField,
  note: z.string().trim().max(500).nullable().optional(),
  createdAt: dateField,
});

/** Reading-log entries are additive too; an entry without a usable date is
 *  meaningless (every consumer is time-based) and gets dropped. */
const importedProgressSchema = z.object({
  page: z.number().int().min(0).max(100000),
  date: dateField,
  /** Additive: the time read, from the reading timer. */
  minutes: z.number().int().min(1).max(MAX_ENTRY_MINUTES).nullable().optional().catch(null),
});

/** Translators or narrators from a backup: names only, tidied as the form
 *  tidies them. */
function importedPeople(list: unknown[]): string[] {
  return peopleList(list.filter((n): n is string => typeof n === "string"));
}

const importedBookSchema = z.object({
  title: z.string().trim().min(1).max(500),
  authors: z.preprocess(firstOf(AUTHORS_PER_BOOK), z.array(z.string().trim().max(200))).catch([]),
  isbn: z.string().trim().max(20).nullable().optional(),
  description: z.string().max(10000).nullable().optional(),
  // Same rule as the book form; a bad value drops the cover, not the book.
  coverUrl: z.string().max(2000).refine(isAllowedCoverUrl).nullable().optional().catch(null),
  pageCount: z.number().int().min(1).max(100000).nullable().optional().catch(null),
  /** Additive: an audiobook's running time in minutes. */
  lengthMinutes: z.number().int().min(1).max(60000).nullable().optional().catch(null),
  publishedDate: z.string().trim().max(20).nullable().optional(),
  // Split at commas: the library's tag filter lists tags comma-separated,
  // so "science, fiction" from an older backup becomes two tags.
  // A tag too long to be one is left out alone: checked as a whole list,
  // one such tag cost the book every other tag it had.
  tags: z
    .preprocess(firstOf(TAGS_PER_BOOK), z.array(z.string()))
    .catch([])
    .transform((tags) =>
      tags
        .flatMap((t) => t.toLowerCase().split(",").map((s) => s.trim()))
        .filter((t) => t && t.length <= 50),
    ),
  /** Additive: how the book feels, by mood key (lib/moods.ts), kept where
   *  the account has those moods once its settings are restored. */
  moods: z.preprocess(firstOf(SHORT_LIST_PER_BOOK), z.array(z.unknown())).catch([]),
  /** Additive: the language it's read in and, for a translation, the one
   *  it was written in, tidied like the form's (lib/languages.ts). */
  language: z.string().max(200).nullable().optional().catch(null).transform((s) => tidyLanguage(s)),
  translatedFrom: z.string().max(200).nullable().optional().catch(null).transform((s) => tidyLanguage(s)),
  /** Additive: who translated it, and who reads an audiobook. */
  translators: z.preprocess(firstOf(SHORT_LIST_PER_BOOK), z.array(z.unknown())).catch([]).transform(importedPeople),
  narrators: z.preprocess(firstOf(SHORT_LIST_PER_BOOK), z.array(z.unknown())).catch([]).transform(importedPeople),
  /** Additive: stickers pinned on the cover (lib/stickers.ts); unknown
   *  ones are dropped. */
  stickers: z.preprocess(firstOf(SHORT_LIST_PER_BOOK), z.array(z.unknown())).catch([]),
  format: z.enum(BookFormat).catch(BookFormat.PHYSICAL),
  ownership: z.enum(BookOwnership).catch(BookOwnership.OWNED),
  seriesName: z.string().trim().max(200).nullable().optional(),
  seriesNumber: z.number().min(0).max(10000).nullable().optional().catch(null),
  openLibraryId: z.string().trim().max(50).nullable().optional(),
  status: z.enum(ReadingStatus).catch(ReadingStatus.WANT_TO_READ),
  /** Additive: one of the reader's own statuses (lib/statuses.ts). */
  statusKey: z.string().max(16).nullable().optional().catch(null),
  rating: z.number().int().min(1).max(10).nullable().optional().catch(null),
  /** Additive: the rating broken down (lib/rating-breakdown.ts). */
  plotRating: z.number().int().min(1).max(10).nullable().optional().catch(null),
  charactersRating: z.number().int().min(1).max(10).nullable().optional().catch(null),
  writingRating: z.number().int().min(1).max(10).nullable().optional().catch(null),
  review: z.string().max(20000).nullable().optional(),
  dateStarted: dateField,
  dateFinished: dateField,
  timesRead: z.number().int().min(0).max(1000).catch(0),
  currentPage: z.number().int().min(0).max(100000).nullable().optional().catch(null),
  /** Additive: the book's place on the reader's own Up next list. */
  upNextRank: z.number().int().min(1).max(1_000_000).nullable().optional().catch(null),
  /** Additive: the day to finish it by (lib/finish-by.ts). */
  finishBy: dateField,
  /** Additive: who a borrowed copy is from. */
  borrowedFrom: z.string().trim().max(200).nullable().optional().catch(null),
  /** Additive: who recommended it (lib/recommended.ts). */
  recommendedBy: z.string().max(500).nullable().optional().catch(null).transform((s) => tidyRecommender(s)),
  /** Additive: why a book was put down (lib/stop-reasons.ts); an unknown
   *  key is dropped. */
  stopReason: z.unknown().optional().transform(parseStopReason),
  /** Additive: values of the reader's own fields, by field id, checked
   *  against the account's fields once its settings are restored. */
  fields: z.unknown().optional(),
  shelves: shelfNames,
  quotes: z.preprocess(firstOf(QUOTES_PER_BOOK), z.array(importedQuoteSchema)).catch([]),
  // One by one, like shelf names: a note that won't do is dropped on its
  // own rather than taking the book's other notes with it.
  notes: z
    .preprocess(firstOf(NOTES_PER_BOOK), z.array(z.unknown()))
    .catch([])
    .transform((notes) =>
      notes.flatMap((note) => {
        const parsed = importedNoteSchema.safeParse(note);
        return parsed.success ? [parsed.data] : [];
      }),
    ),
  /** Additive, and one by one like notes. */
  characters: z
    .preprocess(firstOf(CHARACTERS_PER_BOOK), z.array(z.unknown()))
    .catch([])
    .transform((people) =>
      people.slice(0, CHARACTERS_PER_BOOK).flatMap((person) => {
        const parsed = importedCharacterSchema.safeParse(person);
        return parsed.success ? [parsed.data] : [];
      }),
    ),
  /** Additive, and one by one like notes. */
  words: z
    .preprocess(firstOf(WORDS_PER_BOOK), z.array(z.unknown()))
    .catch([])
    .transform((words) =>
      words.slice(0, WORDS_PER_BOOK).flatMap((word) => {
        const parsed = importedWordSchema.safeParse(word);
        return parsed.success ? [parsed.data] : [];
      }),
    ),
  reads: z.preprocess(firstOf(READS_PER_BOOK), z.array(importedReadSchema)).catch([]),
  progress: z.preprocess(firstOf(PROGRESS_PER_BOOK), z.array(importedProgressSchema)).catch([]),
  loans: z.preprocess(firstOf(LOANS_PER_BOOK), z.array(importedLoanSchema)).catch([]),
  createdAt: dateField,
});

/** A reading goal: for a year or each month of it, counted in books,
 *  pages or reading days. */
const goalSchema = z
  .object({
    year: z.number().int().min(1900).max(2200),
    target: z.number().int().min(1).max(1_000_000),
    unit: z.enum([GoalUnit.BOOKS, GoalUnit.PAGES, GoalUnit.DAYS]),
    span: z.enum([GoalSpan.YEAR, GoalSpan.MONTH]),
    // Additive: early goals count re-reads.
    countRereads: z.boolean().catch(true),
  })
  .refine((g) => g.unit !== GoalUnit.DAYS || g.target <= maxGoalDays(g.year, g.span));

const challengeSchema = z.object({
  name: z.string().trim().min(1).max(CHALLENGE_NAME_MAX),
  year: z.number().int().min(1900).max(2200),
  target: z.number().int().min(1).max(CHALLENGE_TARGET_MAX),
  query: z.string().max(4000),
  /** The shelf the query's `shelfId` named, as for saved views. */
  shelfName: z.string().trim().min(1).max(50).optional().catch(undefined),
});

/** A list whose entries are checked one by one, dropping the bad ones. */
function eachOf<T extends z.ZodType>(schema: T) {
  return z
    .preprocess(firstOf(1000), z.array(z.unknown()))
    .catch([])
    .transform((list) =>
      list.flatMap((item) => {
        const parsed = schema.safeParse(item);
        return parsed.success ? [parsed.data as z.infer<T>] : [];
      }),
    );
}

/** Shelf or saved-view names in a preference, as exported. */
const nameList = z.preprocess(firstOf(500), z.array(z.string().max(100)).optional()).catch([]);

/** A settings value as the backup has it, or none when it holds more than
 *  any account's settings could: each is cleaned field by field after, and
 *  some of that cleaning reads every entry of a list. */
const settingsValue = z
  .unknown()
  .optional()
  .transform((v) => (withinBudget(v) ? v : undefined));

const exportPayloadSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.literal(BACKUP_VERSION),
  shelves: z
    .preprocess(firstOf(SHELVES_PER_RESTORE), z.array(z.unknown()))
    .catch([])
    .transform((list) =>
      list.flatMap((raw) => {
        const s = raw as { name?: unknown; emoji?: unknown; colour?: unknown } | null;
        const name = shelfNameSchema.safeParse(s?.name);
        // Its emoji and colour (lib/shelf-look.ts): ones that won't do are
        // dropped, never the shelf.
        return name.success
          ? [{ name: name.data, emoji: cleanEmoji(s?.emoji), colour: shelfColour(s?.colour as string)?.key ?? null }]
          : [];
      }),
    ),
  goals: eachOf(goalSchema),
  challenges: eachOf(challengeSchema),
  settings: z
    .object({
      theme: z.string().max(100).nullable().catch(null),
      // Optional, or zod 4 drops the whole block when a backup lacks one.
      libraryView: settingsValue,
      preferences: settingsValue,
      defaultViewName: z.string().max(SAVED_VIEW_NAME_MAX).nullable().catch(null),
      // Shelf and saved-view preferences, by name (see restoreSettings).
      shelfOrderNames: nameList,
      hiddenShelfNames: nameList,
      savedViewOrderNames: nameList,
      // Shelf views (lib/shelf-views.ts), checked in restoreSettings.
      shelfViews: settingsValue,
    })
    .nullable()
    .optional()
    .catch(null),
  smartShelves: eachOf(
    z.object({
      name: shelfNameSchema,
      rules: z.string().max(4000),
      /** The shelf the rules' `shelfId` named, as for saved views. */
      shelfName: z.string().trim().min(1).max(50).optional().catch(undefined),
      emoji: z.unknown().optional().transform(cleanEmoji),
      colour: z.unknown().optional().transform((c) => shelfColour(typeof c === "string" ? c : null)?.key ?? null),
    }),
  ),
  savedViews: z
    .preprocess(
      firstOf(1000),
      z.array(
      z.object({
        name: z.string().trim().min(1).max(SAVED_VIEW_NAME_MAX),
        query: z.string().max(4000),
        /** The shelf the query's `shelfId` named, since the id doesn't
         *  survive a move. Additive: older backups don't have it. */
        shelfName: z.string().trim().min(1).max(50).optional().catch(undefined),
      }),
      ),
    )
    .catch([]),
  books: z.array(z.unknown()).max(MAX_BACKUP_BOOKS),
});

export interface ImportSummary {
  booksCreated: number;
  booksSkipped: number;
  booksInvalid: number;
  shelvesCreated: number;
  smartShelvesRestored: number;
  goalsRestored: number;
  challengesRestored: number;
  savedViewsRestored: number;
  /** True when the backup's theme, library view or preferences were applied
   *  (only ever to an account that had none). */
  settingsRestored: boolean;
  coversRestored: number;
  quotesRestored: number;
  notesRestored: number;
  readsRestored: number;
  progressRestored: number;
  loansRestored: number;
  /** Set when the restore stopped early. Everything counted above did land —
   *  a restore is resumable by re-running it, since books already present are
   *  skipped — but the caller must not present the run as complete. */
  incomplete?: { after: number; reason: string };
}

/** Why a restore stopped, as the reader is told: the error itself is in
 *  the server's log. */
export const STOPPED_REASON = "a book couldn’t be saved; the server’s log says why";

/** How many book creates are in flight at once. Each book is a single nested
 *  write (book + its quotes, reads and progress), so per-book atomicity is
 *  already guaranteed by the database; this only bounds how many of those
 *  round-trips overlap. Sequential made a 1000-book restore 1000 waits long;
 *  unbounded would open 1000 connections. */
const IMPORT_CONCURRENCY = 10;

/**
 * Runs `worker` over `items`, at most `limit` at a time, preserving order in
 * the returned results and stopping at the first failure.
 *
 * "Stopping" has to be done deliberately. Letting the rejection propagate out
 * of `Promise.all` returns while the other runners are still pulling items and
 * writing — so the caller reads its progress counters mid-flight and reports a
 * total lower than what actually reached the database, which is exactly the
 * number a user is told to trust when re-running an interrupted restore. A
 * second runner failing afterwards would also surface as an unhandled
 * rejection, since nothing is awaiting it any more.
 *
 * So: the first error is captured, remaining runners stop claiming new work,
 * everything already in flight is allowed to settle, and only then is the
 * error rethrown.
 */
async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  let failure: unknown = null;

  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      if (failure !== null) return;
      const i = next++;
      if (i >= items.length) return;
      try {
        results[i] = await worker(items[i], i);
      } catch (err) {
        failure ??= err;
        return;
      }
    }
  });

  await Promise.all(runners); // always settles: runners swallow their own error
  if (failure !== null) throw failure;
  return results;
}

/** Reads a cover image bundled with the backup (zip imports supply this). */
export type CoverFileReader = (filename: string) => Promise<Uint8Array | null>;

/** Only names the cover cache itself produces get written back — and only
 *  extensions /api/covers actually serves. Keeps a hand-crafted backup from
 *  planting arbitrary files in the cache directory; the bytes must also be
 *  an image, the same check /api/covers/upload makes. */
const SAFE_COVER_FILENAME = /^[A-Za-z0-9][A-Za-z0-9._-]*\.(jpg|png|gif|webp)$/;

type ResolvedCover = { url: string | null; restored: boolean };

/**
 * A local cover path from the export is kept if the file already exists on
 * this instance, or can be written back from the backup; otherwise cleared.
 * Returns the resolved URL and whether a file was restored from the backup.
 *
 * An uploaded photo ("upload-…") is kept only if it's the reader's own
 * (lib/cover-uploads.ts): naming another reader's in a backup made by hand
 * mustn't make it theirs to see. One from the zip is written back as a new
 * photo of theirs, under a new name. Each photo once per restore, however
 * many books have it.
 */
function coverResolver(userId: string, getCoverFile: CoverFileReader | undefined) {
  const done = new Map<string, Promise<ResolvedCover>>();
  return async (coverUrl: string | null | undefined): Promise<ResolvedCover> => {
    if (!coverUrl) return { url: null, restored: false };
    if (!coverUrl.startsWith("/api/covers/")) return { url: coverUrl, restored: false }; // remote URL — keep
    const filename = path.basename(coverUrl);
    const first = !done.has(filename);
    if (first) done.set(filename, resolveCoverFile(userId, coverUrl, filename, getCoverFile));
    const resolved = await done.get(filename)!;
    // Only the first book to name it counts as a cover restored.
    return first ? resolved : { url: resolved.url, restored: false };
  };
}

async function resolveCoverFile(
  userId: string,
  coverUrl: string,
  filename: string,
  getCoverFile: CoverFileReader | undefined,
): Promise<ResolvedCover> {
  const target = coverFilePath(filename);
  const fromZip = async () => {
    if (!getCoverFile || !SAFE_COVER_FILENAME.test(filename)) return null;
    const data = await getCoverFile(filename).catch(() => null);
    const kind = data && sniffImageKind(data);
    return data && kind && (await roomForCover(data.length)) ? { data, kind } : null;
  };

  if (filename.startsWith("upload-")) {
    // Same instance: the photo survived, and is theirs. Otherwise one from
    // the zip is written under a new name, never over the one named.
    const theirs = (await uploadedBy(userId, [filename])).has(filename);
    if (theirs && (await fs.access(target).then(() => true, () => false))) return { url: coverUrl, restored: false };
    try {
      const picture = await fromZip();
      if (picture) return { url: await saveUpload(prisma, userId, picture.data, picture.kind), restored: true };
    } catch {
      // disk error — treat as missing
    }
    return { url: null, restored: false };
  }

  // Any other cover is written back only where nothing is: made and
  // claimed in one step, so a file that appears meanwhile is never
  // written over.
  let file: fs.FileHandle;
  try {
    await fs.mkdir(coversDir(), { recursive: true });
    file = await fs.open(target, "wx");
  } catch (err) {
    // Same instance: the file survived.
    if ((err as NodeJS.ErrnoException).code === "EEXIST") return { url: coverUrl, restored: false };
    return { url: null, restored: false };
  }
  let written = false;
  try {
    const picture = await fromZip();
    if (picture) {
      await file.writeFile(picture.data);
      written = true;
    }
  } catch {
    // unreadable zip entry / disk error — treat as missing
  } finally {
    await file.close();
    if (!written) await fs.unlink(target).catch(() => {});
  }
  return written ? { url: coverUrl, restored: true } : { url: null, restored: false };
}

export async function importLibrary(
  userId: string,
  payload: unknown,
  getCoverFile?: CoverFileReader,
  /** The new books' ids are added to `createdIds`, for an import that can
   *  be undone (lib/actions/csv-import.ts). */
  opts: { createdIds?: string[] } = {},
): Promise<ImportSummary | { error: string }> {
  // Before anything walks the list (readBackup does, for an older backup).
  const rawBooks = (payload as { books?: unknown } | null)?.books;
  if (Array.isArray(rawBooks) && rawBooks.length > MAX_BACKUP_BOOKS) {
    return {
      error: `This backup has more than ${MAX_BACKUP_BOOKS.toLocaleString("en")} books, more than one restore takes.`,
    };
  }
  const read = readBackup(payload);
  if ("error" in read) return read;
  const parsed = exportPayloadSchema.safeParse(read.payload);
  if (!parsed.success) {
    return { error: "Not a MyReads backup, or a damaged one." };
  }
  const data = parsed.data;
  // Checking every book takes a while; the server answers everyone else
  // in between.
  const pause = breather();

  // Shelves: create the missing ones, map every name to an id.
  const existingShelves = await prisma.shelf.findMany({
    where: { userId },
    select: { id: true, name: true },
  });
  // Keyed by shelfKey; where names differ only in case, the first wins.
  const shelfIdByName = new Map<string, string>();
  for (const s of existingShelves) {
    if (!shelfIdByName.has(shelfKey(s.name))) shelfIdByName.set(shelfKey(s.name), s.id);
  }
  // The shelves to make, up to SHELVES_PER_RESTORE: a book on one past
  // that comes back without it.
  const wantedShelves = new Map<string, string>();
  const want = (name: string) => {
    const key = shelfKey(name);
    if (shelfIdByName.has(key) || wantedShelves.has(key)) return;
    if (wantedShelves.size < SHELVES_PER_RESTORE) wantedShelves.set(key, name);
  };
  data.shelves.forEach((s) => want(s.name));
  for (const raw of data.books) {
    await pause();
    shelfNames.parse((raw as { shelves?: unknown } | null)?.shelves).forEach(want);
  }
  // Missing shelves in one statement, then read back to learn their ids —
  // two round-trips instead of one per shelf.
  const missingShelves = [...wantedShelves]
    .filter(([key]) => !shelfIdByName.has(key))
    .map(([, name]) => name);
  let shelvesCreated = 0;
  if (missingShelves.length > 0) {
    // A shelf made here takes its emoji and colour from the backup; one
    // already here keeps its own.
    const lookByName = new Map(data.shelves.map((s) => [shelfKey(s.name), s]));
    const created = await prisma.shelf.createMany({
      data: missingShelves.map((name) => {
        const look = lookByName.get(shelfKey(name));
        return { userId, name, emoji: look?.emoji ?? null, colour: look?.colour ?? null };
      }),
      skipDuplicates: true,
    });
    shelvesCreated = created.count;
    const refreshed = await prisma.shelf.findMany({
      where: { userId, name: { in: missingShelves } },
      select: { id: true, name: true },
    });
    for (const s of refreshed) shelfIdByName.set(shelfKey(s.name), s.id);
  }

  // Smart shelves: the ones whose names are new here (no shelf of either
  // kind has them), up to the cap, with the shelf their rules keep to found
  // by name. One whose shelf can't be found is left out: without it, it
  // would hold far more than it did.
  const existingSmart = await prisma.smartShelf.findMany({
    where: { userId },
    select: { id: true, name: true },
  });
  const takenNames = new Set([...shelfIdByName.keys(), ...existingSmart.map((s) => shelfKey(s.name))]);
  const newSmart = data.smartShelves
    .flatMap((s) => {
      if (takenNames.has(shelfKey(s.name))) return [];
      const params = new URLSearchParams(smartRulesQuery(s.rules));
      if (params.get("shelfId")) {
        const id = s.shelfName ? shelfIdByName.get(shelfKey(s.shelfName)) : undefined;
        if (!id) return [];
        params.set("shelfId", id);
      }
      const rules = smartRulesQuery(params.toString());
      if (!rules) return [];
      takenNames.add(shelfKey(s.name));
      return [{ userId, name: s.name, rules, emoji: s.emoji, colour: s.colour }];
    })
    .slice(0, Math.max(0, MAX_SMART_SHELVES - existingSmart.length));
  const smartCreated = await prisma.smartShelf.createMany({ data: newSmart, skipDuplicates: true });
  // Every smart shelf by name, for challenges and the shelf order.
  const smartIdByName = new Map(
    (await prisma.smartShelf.findMany({ where: { userId }, select: { id: true, name: true } })).map(
      (s) => [shelfKey(s.name), s.id],
    ),
  );
  const anyShelfId = (name: string) =>
    shelfIdByName.get(shelfKey(name)) ?? smartIdByName.get(shelfKey(name));

  // Reading goals: upsert per year and span, concurrently — they're
  // independent. A year has one goal for the year and one for each month;
  // where a backup lists two for the same, the last wins.
  const goalsBySlot = new Map(data.goals.map((g) => [`${g.year}|${g.span}`, g]));
  const goals = [...goalsBySlot.values()];
  await mapWithConcurrency(goals, IMPORT_CONCURRENCY, (goal) =>
    prisma.readingGoal.upsert({
      where: { userId_year_span: { userId, year: goal.year, span: goal.span } },
      create: {
        userId,
        year: goal.year,
        span: goal.span,
        target: goal.target,
        unit: goal.unit,
        countRereads: goal.countRereads,
      },
      update: { target: goal.target, unit: goal.unit, countRereads: goal.countRereads },
    }),
  );

  // Saved views: add the ones whose names are new here, up to the cap.
  // Queries are rebuilt the same way saving one does, so a hand-edited
  // backup can't store parameters the library doesn't know. A view kept to
  // one shelf is pointed at that shelf here, found by name; when there's no
  // such shelf (or an older backup gave only an id from elsewhere), the
  // shelf is dropped rather than left naming one that matches nothing.
  const ownShelfIds = new Set(shelfIdByName.values());
  const restoredQuery = (view: { query: string; shelfName?: string }) => {
    const params = new URLSearchParams(view.query);
    const oldId = params.get("shelfId");
    if (oldId) {
      const id = view.shelfName
        ? shelfIdByName.get(shelfKey(view.shelfName))
        : ownShelfIds.has(oldId)
          ? oldId
          : undefined;
      if (id) params.set("shelfId", id);
      else params.delete("shelfId");
    }
    return canonicalViewQueryFromString(params.toString());
  };
  // Challenges: the ones not here yet, up to the cap, each pointed at its
  // shelf (of either kind) found by name.
  // A challenge kept to a shelf that can't be found here is left out:
  // dropping the shelf, as a saved view does, would count every book.
  const ownSmartIds = new Set(smartIdByName.values());
  const restoredChallengeQuery = (c: { query: string; shelfName?: string }) => {
    const params = new URLSearchParams(c.query);
    const oldId = params.get("shelfId");
    if (oldId) {
      const id = c.shelfName
        ? anyShelfId(c.shelfName)
        : ownShelfIds.has(oldId) || ownSmartIds.has(oldId)
          ? oldId
          : undefined;
      if (!id) return null;
      params.set("shelfId", id);
    }
    return challengeQuery(params.toString());
  };
  // The same challenge is one already here with the same name, year and
  // books; two that only share a name both come back.
  const challengeKey = (c: { name: string; year: number; query: string }) =>
    `${c.year}|${c.name.toLowerCase()}|${c.query}`;
  const existingChallenges = await prisma.challenge.findMany({
    where: { userId },
    select: { name: true, year: true, query: true },
  });
  const haveChallenge = new Set(existingChallenges.map(challengeKey));
  const newChallenges = data.challenges
    .flatMap((c) => {
      const query = restoredChallengeQuery(c);
      if (query === null) return [];
      const restored = { name: c.name, year: c.year, target: c.target, query };
      if (haveChallenge.has(challengeKey(restored))) return [];
      haveChallenge.add(challengeKey(restored));
      return [restored];
    })
    .slice(0, Math.max(0, MAX_CHALLENGES - existingChallenges.length));
  const challengesCreated = await prisma.challenge.createMany({
    data: newChallenges.map((c) => ({ userId, ...c })),
  });

  const existingViewCount = await prisma.savedView.count({ where: { userId } });
  const viewsCreated = await prisma.savedView.createMany({
    data: data.savedViews
      .slice(0, Math.max(0, MAX_SAVED_VIEWS - existingViewCount))
      .map((v) => ({ userId, name: v.name, query: restoredQuery(v) })),
    skipDuplicates: true,
  });

  const settingsRestored = data.settings ? await restoreSettings(userId, data.settings, getCoverFile) : false;
  // The account's own statuses, fields and moods as they now stand: a book
  // keeps its status of the reader's own, its fields' values and its moods
  // only where the account has them (the backup's came with its settings unless the
  // account already had some).
  const account = parsePreferences(
    (await prisma.user.findUnique({ where: { id: userId }, select: { preferences: true } }))?.preferences,
  );

  // Existing books, for duplicate detection.
  const existing = await prisma.book.findMany({
    where: { userId },
    select: { title: true, authors: true, isbn: true },
  });
  // ISBNs in both forms and title + first author, compared the way the
  // Goodreads import's review step does (lib/csv-import.ts).
  const existingKeys = new Set(existing.flatMap(sameBookKeys));

  let booksSkipped = 0;
  let booksInvalid = 0;

  // Pass 1 — decide, sequentially. A book already in the library (same
  // ISBN, or same title and first author) is skipped, so a restore can be
  // re-run. Within the file itself only a true repeat is skipped: the same
  // ISBN, or with no ISBN the same title, author and format. Two editions
  // of one book (a hardback and its audiobook) both come back, as the
  // library had them. Each accepted book is folded into `seen` as the file
  // is walked; that ordering dependency is why the decisions stay serial;
  // only the slow database work below is parallelised.
  const seen = new Set<string>();
  const accepted: { b: z.infer<typeof importedBookSchema>; isbn: string | null }[] = [];
  for (const raw of data.books) {
    await pause();
    const parsedBook = importedBookSchema.safeParse(raw);
    if (!parsedBook.success) {
      booksInvalid++;
      continue;
    }
    const b = parsedBook.data;
    const isbn = b.isbn?.replace(/[\s-]/g, "") || null;
    const keys = sameBookKeys({ title: b.title, authors: b.authors, isbn });
    const repeat = isbn ? `isbn|${isbn}` : `${keys[0]}|${b.format}`;
    if (keys.some((k) => existingKeys.has(k)) || seen.has(repeat)) {
      booksSkipped++;
      continue;
    }
    seen.add(repeat);
    accepted.push({ b, isbn });
  }

  let booksCreated = 0;
  const resolveCover = coverResolver(userId, getCoverFile);
  let coversRestored = 0;
  let quotesRestored = 0;
  let notesRestored = 0;
  let readsRestored = 0;
  let progressRestored = 0;
  let loansRestored = 0;
  let incomplete: ImportSummary["incomplete"];

  // Pass 2 — write, with bounded concurrency. Each book is one nested create,
  // so a book and its quotes/reads/progress can never land half-written.
  const createOne = async ({ b, isbn }: (typeof accepted)[number]) => {
    const cover = await resolveCover(b.coverUrl);

    // Read history. Older exports have no `reads` — materialize the history
    // that timesRead implies as undated past reads (the finished pass itself
    // lives on the Book row), exactly like the migration backfill. Either
    // way timesRead ends up consistent with the restored rows.
    const isRead = b.status === ReadingStatus.READ;
    const pastReads: {
      dateStarted: Date | null;
      dateFinished: Date | null;
      rating: number | null;
      note: string | null;
      createdAt: Date | null;
    }[] =
      b.reads.length > 0
        ? b.reads.map((r) => ({
            dateStarted: r.dateStarted,
            dateFinished: r.dateFinished,
            rating: r.rating ?? null,
            note: r.note || null,
            createdAt: r.createdAt,
          }))
        : Array.from(
            { length: Math.max(b.timesRead - (isRead ? 1 : 0), 0) },
            () => ({ dateStarted: null, dateFinished: null, rating: null, note: null, createdAt: null }),
          );
    const timesRead = pastReads.length + (isRead ? 1 : 0);

    const created = await prisma.book.create({
      select: { id: true },
      data: {
        userId,
        title: b.title,
        authors: b.authors,
        isbn,
        description: b.description ?? null,
        coverUrl: cover.url,
        pageCount: b.pageCount ?? null,
        lengthMinutes: b.lengthMinutes ?? null,
        publishedDate: b.publishedDate ?? null,
        tags: [...new Set(b.tags)],
        moods: cleanBookMoods(b.moods, account),
        stickers: cleanStickers(b.stickers),
        language: b.language,
        translatedFrom: b.translatedFrom === b.language ? null : b.translatedFrom,
        translators: b.translators,
        narrators: b.narrators,
        format: b.format,
        ownership: b.ownership,
        seriesName: b.seriesName ?? null,
        seriesNumber: b.seriesNumber ?? null,
        openLibraryId: b.openLibraryId ?? null,
        status: b.status,
        statusKey: customStatusOf(b, account)?.key ?? null,
        rating: b.rating ?? null,
        plotRating: b.plotRating ?? null,
        charactersRating: b.charactersRating ?? null,
        writingRating: b.writingRating ?? null,
        review: b.review ?? null,
        reviewSearchText: foldForSearch(b.review ?? ""),
        dateStarted: b.dateStarted,
        dateFinished: b.dateFinished,
        timesRead,
        currentPage: b.currentPage ?? null,
        upNextRank: b.status === ReadingStatus.WANT_TO_READ ? (b.upNextRank ?? null) : null,
        finishBy: keepsFinishBy(b.status) ? (b.finishBy ?? null) : null,
        borrowedFrom: b.borrowedFrom || null,
        recommendedBy: b.recommendedBy,
        stopReason: b.status === ReadingStatus.DNF ? b.stopReason : null,
        searchText: buildSearchText(b.title, b.authors, b.seriesName),
        ...fieldColumns(cleanFieldValues(b.fields, account.customFields), account.customFields),
        // Preserve "date added" ordering from the original library.
        ...(b.createdAt && { createdAt: b.createdAt }),
        shelves: {
          connect: [
            ...new Set(
              b.shelves
                .map((name) => shelfIdByName.get(shelfKey(name)))
                .filter((id): id is string => !!id),
            ),
          ].map((id) => ({ id })),
        },
        quotes: {
          create: b.quotes.map((q) => ({
            text: q.text,
            page: q.page || null,
            chapter: q.chapter,
            note: q.note ?? null,
            ...(q.createdAt && { createdAt: q.createdAt }),
          })),
        },
        notes: {
          create: b.notes.map((n) => ({
            text: n.text,
            page: n.page || null,
            chapter: n.chapter,
            ...(n.createdAt && { createdAt: n.createdAt }),
            ...(n.updatedAt && { updatedAt: n.updatedAt }),
          })),
        },
        characters: {
          create: b.characters.map((c) => ({
            name: c.name,
            note: c.note || null,
            page: c.page || null,
            ...(c.createdAt && { createdAt: c.createdAt }),
          })),
        },
        words: {
          create: b.words.map((w) => ({
            word: w.word,
            meaning: w.meaning || null,
            page: w.page || null,
            ...(w.createdAt && { createdAt: w.createdAt }),
          })),
        },
        reads: {
          create: pastReads.map((r) => ({
            dateStarted: r.dateStarted,
            dateFinished: r.dateFinished,
            rating: r.rating,
            note: r.note,
            ...(r.createdAt && { createdAt: r.createdAt }),
          })),
        },
        progress: {
          create: b.progress
            .filter((e) => e.date != null)
            .map((e) => ({ page: e.page, date: e.date!, minutes: e.minutes ?? null })),
        },
        loans: {
          // An undated loan cannot be reasoned about (how long has it been
          // out?), so lentAt falls back to the record's creation date and
          // finally to now rather than dropping the borrower entirely.
          create: b.loans.map((l) => ({
            borrower: l.borrower,
            lentAt: l.lentAt ?? l.createdAt ?? new Date(),
            returnedAt: l.returnedAt,
            dueAt: l.dueAt,
            note: l.note ?? null,
            ...(l.createdAt && { createdAt: l.createdAt }),
          })),
        },
      },
    });

    // Counted only after the write lands, so the summary never claims a book
    // the database rejected.
    if (cover.restored) coversRestored++;
    booksCreated++;
    opts.createdIds?.push(created.id);
    quotesRestored += b.quotes.length;
    notesRestored += b.notes.length;
    readsRestored += pastReads.length;
    progressRestored += b.progress.filter((e) => e.date != null).length;
    loansRestored += b.loans.length;
  };

  try {
    await mapWithConcurrency(accepted, IMPORT_CONCURRENCY, createOne);
  } catch (err) {
    // A restore is not one transaction — wrapping thousands of nested writes
    // in a single long-running transaction trades this failure mode for a
    // worse one. Instead the books written so far stay written, and the run
    // says so. Re-running the same backup finishes the job: everything
    // already restored is detected as a duplicate and skipped.
    // The database's own words (a Prisma error names tables and columns)
    // go to the server's log, not to the reader's screen.
    console.error(
      JSON.stringify({
        time: new Date().toISOString(),
        level: "error",
        kind: "import",
        userId,
        after: booksCreated,
        error: (err instanceof Error ? `${err.name}: ${err.message}` : String(err)).slice(0, 1000),
      }),
    );
    incomplete = { after: booksCreated, reason: STOPPED_REASON };
  }

  return {
    booksCreated,
    booksSkipped,
    booksInvalid,
    shelvesCreated,
    smartShelvesRestored: smartCreated.count,
    goalsRestored: goals.length,
    challengesRestored: challengesCreated.count,
    savedViewsRestored: viewsCreated.count,
    settingsRestored,
    coversRestored,
    quotesRestored,
    notesRestored,
    readsRestored,
    progressRestored,
    loansRestored,
    ...(incomplete && { incomplete }),
  };
}

/**
 * Applies a backup's account settings wherever this account hasn't chosen
 * its own: the theme if none is saved, and each library-view and
 * Preferences field the account has never set. Field by field rather than
 * all or nothing, because a fresh account already has a little saved — its
 * time zone is filled in on the very first page load. Each value goes
 * through the same cleaning a save does, so nothing unknown is stored; the
 * default saved view is matched by name, since view ids are new on every
 * instance.
 */
async function restoreSettings(
  userId: string,
  settings: {
    theme: string | null;
    libraryView?: unknown;
    preferences?: unknown;
    defaultViewName: string | null;
    shelfOrderNames?: string[];
    hiddenShelfNames?: string[];
    savedViewOrderNames?: string[];
    shelfViews?: unknown;
  },
  getCoverFile?: CoverFileReader,
): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { theme: true, libraryView: true, shelfViews: true, preferences: true },
  });
  if (!user) return false;

  const asObject = (v: unknown): Record<string, unknown> =>
    v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  /** The backup's fields that the stored object doesn't have yet. */
  const missing = (stored: Record<string, unknown>, backup: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(backup).filter(([k]) => !(k in stored)));

  const data: Prisma.UserUpdateInput = {};

  // The theme can be one of the reader's own: the ones the account keeps,
  // or, if it has none stored yet, the ones the backup brings.
  const storedOwn = asObject(user.preferences).ownThemes;
  const ownThemes = parseOwnThemes(storedOwn !== undefined ? storedOwn : asObject(settings.preferences).ownThemes);
  const theme = parseThemeSetting(settings.theme, ownThemeRefs(ownThemes));
  if (user.theme === null && theme) data.theme = serializeThemeSetting(theme);

  const storedView = asObject(user.libraryView);
  const viewAdds = missing(storedView, cleanLibraryViewPatch(settings.libraryView));
  if (Object.keys(viewAdds).length > 0) {
    data.libraryView = { ...storedView, ...viewAdds } as Prisma.InputJsonObject;
  }

  const storedPrefs = asObject(user.preferences);
  // The backup's own ids point at shelves and views on the old instance;
  // they come back through the names exported beside them. Where the
  // monthly email's links go is this server's to say, as in
  // savePreferences: the old instance's address, or one written into the
  // file by hand, would send the reader's "Stop these emails" elsewhere.
  const {
    defaultViewId: _oldViewId,
    shelfOrder: _oldShelfOrder,
    hiddenShelves: _oldHiddenShelves,
    savedViewOrder: _oldViewOrder,
    emailSite: _oldEmailSite,
    // Nor can a file say the address is confirmed: only the link sent to
    // it can (lib/monthly-email-confirm.ts).
    emailConfirmed: _oldEmailConfirmed,
    ...backupPrefs
  } = cleanPreferencesPatch(settings.preferences);
  const prefAdds: Record<string, unknown> = missing(storedPrefs, backupPrefs);
  // The photo behind the pages comes back like a cover: kept if this
  // instance still has the file, written back from the zip if not, and
  // dropped (with Background back to plain) if neither.
  if (backupPrefs.wallpaper?.url && "wallpaper" in prefAdds) {
    const photo = await coverResolver(userId, getCoverFile)(backupPrefs.wallpaper.url);
    prefAdds.wallpaper = { ...backupPrefs.wallpaper, url: photo.url ?? "" };
    if (!photo.url && prefAdds.background === "photo") prefAdds.background = DEFAULT_PREFERENCES.background;
  }

  const [shelves, smartShelves, views] = await Promise.all([
    prisma.shelf.findMany({ where: { userId }, select: { id: true, name: true } }),
    prisma.smartShelf.findMany({ where: { userId }, select: { id: true, name: true } }),
    prisma.savedView.findMany({ where: { userId }, select: { id: true, name: true } }),
  ]);
  // Smart shelves share the shelf order and hiding; a shelf of the
  // reader's own wins a name both kinds have.
  const shelfIds = new Map(
    [...smartShelves, ...shelves].map((s) => [shelfKey(s.name), s.id] as const),
  );
  const viewIds = new Map(views.map((v) => [v.name, v.id]));
  const idsOf = (
    names: string[] | undefined,
    ids: Map<string, string>,
    key: (name: string) => string = (name) => name,
  ) => (names ?? []).flatMap((name) => ids.get(key(name)) ?? []);
  const byName: [string, string[]][] = [
    ["shelfOrder", idsOf(settings.shelfOrderNames, shelfIds, shelfKey)],
    ["hiddenShelves", idsOf(settings.hiddenShelfNames, shelfIds, shelfKey)],
    ["savedViewOrder", idsOf(settings.savedViewOrderNames, viewIds)],
  ];
  for (const [key, ids] of byName) {
    if (ids.length > 0 && !(key in storedPrefs)) prefAdds[key] = ids;
  }
  if (settings.defaultViewName && !("defaultViewId" in storedPrefs)) {
    const id = viewIds.get(settings.defaultViewName);
    if (id) prefAdds.defaultViewId = id;
  }
  if (Object.keys(prefAdds).length > 0) {
    data.preferences = { ...storedPrefs, ...prefAdds } as Prisma.InputJsonObject;
  }

  // Shelf views: a status tab's by its key, a shelf's by its name (its id
  // is new here), each only where the account has none for it yet.
  if (Array.isArray(settings.shelfViews)) {
    const byScope: Record<string, unknown> = {};
    for (const item of settings.shelfViews.slice(0, MAX_SHELF_VIEWS)) {
      if (!item || typeof item !== "object") continue;
      const { scope, shelfName, ...entry } = item as Record<string, unknown>;
      const id = typeof shelfName === "string" ? shelfIds.get(shelfKey(shelfName)) : undefined;
      const key = id ? `shelf:${id}` : typeof scope === "string" && scope.startsWith("status:") ? scope : null;
      if (key) byScope[key] = entry;
    }
    const storedViews = asObject(user.shelfViews);
    const viewAdds = missing(storedViews, parseShelfViews(byScope, ownThemeRefs(ownThemes)));
    if (Object.keys(viewAdds).length > 0) {
      data.shelfViews = { ...storedViews, ...viewAdds } as Prisma.InputJsonObject;
    }
  }

  if (Object.keys(data).length === 0) return false;
  await prisma.user.update({ where: { id: userId }, data });
  return true;
}
