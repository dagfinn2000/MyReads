import { BookFormat, BookOwnership, ReadingStatus } from "@/lib/enums";
import { isbnVariants, looksLikeIsbn, normalizeIsbn } from "@/lib/isbn";
import { allMoods, type MoodPrefs } from "@/lib/moods";
import { parseStatusChoice, statusChoice, type StatusPrefs } from "@/lib/statuses";
import { foldForSearch } from "@/lib/utils";
import { tidyRecommender } from "@/lib/recommended";

/**
 * Import from Goodreads and StoryGraph (/books/import). Both let a reader
 * download their library as a CSV file:
 *
 * - Goodreads: My Books > Import and export > Export Library gives
 *   goodreads_library_export.csv, one row a book, with its "Exclusive Shelf"
 *   (read, currently-reading, to-read or one of the reader's own), rating
 *   out of 5, the day it was read and added, and the reader's shelves.
 * - StoryGraph: Manage account > Export StoryGraph library gives a file with
 *   a "Read Status", a star rating in quarter stars, every pair of dates the
 *   book was read, moods and tags.
 *
 * The file is read in the browser, so this is pure: it turns the file into
 * CsvBooks, the same shape whichever app it came from, which the review step
 * shows and the server turns into books (csvBookToBackup) for the backup
 * restore's own writer (lib/import.ts) to add, skipping any already here.
 */

export type CsvSource = "goodreads" | "storygraph";

export const SOURCE_NAMES: Record<CsvSource, string> = {
  goodreads: "Goodreads",
  storygraph: "StoryGraph",
};

/** One reading of a book: the days it was started and finished, as
 *  "YYYY-MM-DD", either of which the file may not know. */
export interface CsvPass {
  start: string | null;
  finish: string | null;
}

export interface CsvBook {
  title: string;
  authors: string[];
  isbn: string | null;
  pageCount: number | null;
  /** The year it first came out, as a string like the catalogues give. */
  published: string | null;
  /** Null when the file doesn't say: the reader's usual format is used. */
  format: BookFormat | null;
  /** True when the file marks it as owned; anything else is for the
   *  review step to say. */
  owned: boolean;
  /** Where the app keeps it: "read", "to-read", "currently-reading",
   *  "did-not-finish", "paused" or one of the reader's own exclusive
   *  shelves, lowercased. The review step says which status each becomes. */
  shelf: string;
  /** 1 to 10 in half stars, as MyReads keeps them. */
  rating: number | null;
  review: string | null;
  /** Goodreads' private notes, which become a note on the book. */
  notes: string | null;
  /** Every reading with a day to it, oldest first. */
  passes: CsvPass[];
  /** How many times the file says it was read; at least the dated passes. */
  readCount: number;
  /** When it was added, as "YYYY-MM-DD". */
  added: string | null;
  /** Goodreads shelves or StoryGraph tags, as the file names them. */
  shelves: string[];
  /** StoryGraph's moods, by name. */
  moods: string[];
  /** Who recommended it: older Goodreads exports have the column. */
  recommendedBy: string | null;
  seriesName: string | null;
  seriesNumber: number | null;
}

export interface CsvReadResult {
  source: CsvSource;
  books: CsvBook[];
  /** Rows without a title, which can't be a book. */
  skipped: number;
}

/** More rows than any reading life needs; a bigger file is something else. */
export const MAX_CSV_BOOKS = 20_000;

/** Limits each text is cut to, the same as the book form keeps. */
export const CSV_LIMITS = {
  title: 500,
  author: 200,
  authors: 20,
  review: 20_000,
  notes: 5_000,
  shelf: 50,
  shelves: 50,
  moods: 30,
  series: 200,
  passes: 100,
} as const;

// ---------------------------------------------------------------------------
// The CSV itself

/**
 * Rows of a CSV file as RFC 4180 has them: fields split at the delimiter,
 * quoted fields may hold delimiters, line breaks and doubled quotes. Excel
 * set to a language with decimal commas (Norwegian, German, ...) saves with
 * semicolons instead, so the header line decides which one it is.
 */
export function parseCsv(text: string): string[][] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const firstLine = src.slice(0, src.search(/\r?\n|$/));
  const commas = firstLine.split(",").length;
  const semicolons = firstLine.split(";").length;
  const tabs = firstLine.split("\t").length;
  const delimiter = tabs > commas && tabs > semicolons ? "\t" : semicolons > commas ? ";" : ",";

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i++;
        continue;
      }
      field += c;
      i++;
      continue;
    }
    if (c === '"' && field === "") {
      quoted = true;
      i++;
    } else if (c === delimiter) {
      row.push(field);
      field = "";
      i++;
    } else if (c === "\n" || c === "\r") {
      row.push(field);
      field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
      i += c === "\r" && src[i + 1] === "\n" ? 2 : 1;
    } else {
      field += c;
      i++;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    if (row.length > 1 || row[0] !== "") rows.push(row);
  }
  return rows;
}

/** Which app wrote the file, by its header; null for neither. */
export function detectSource(header: string[]): CsvSource | null {
  const has = new Set(header.map((h) => h.trim().toLowerCase()));
  if (has.has("exclusive shelf") && has.has("title")) return "goodreads";
  if (has.has("read status") && has.has("title")) return "storygraph";
  return null;
}

// ---------------------------------------------------------------------------
// Values

const clean = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

function cut(s: string, max: number): string {
  return s.length > max ? s.slice(0, max).trimEnd() : s;
}

/**
 * Goodreads writes ISBNs as ="0765326353" so a spreadsheet keeps the zeros;
 * one saved again by Excel may have lost them, or turned into 9.78E+12,
 * which can't be read back and is no ISBN.
 */
export function readIsbn(raw: string | undefined): string | null {
  const s = clean(raw).replace(/^="?|"$/g, "");
  if (!s || !looksLikeIsbn(s)) return null;
  return normalizeIsbn(s);
}

/** A day in the file as "YYYY-MM-DD": 2021/03/14 (both apps), 2021-03-14,
 *  or 14.03.2021 as a Norwegian or German Excel saves it. Null when it
 *  isn't a real day between 1900 and next year. */
export function readDay(raw: string | undefined): string | null {
  const s = clean(raw);
  let m = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/.exec(s);
  let y: number, mo: number, d: number;
  if (m) {
    [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  } else if ((m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s))) {
    [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  } else {
    return null;
  }
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  if (y < 1900 || y > new Date().getUTCFullYear() + 1) return null;
  return date.toISOString().slice(0, 10);
}

function readCount(raw: string | undefined): number {
  const n = Number(clean(raw));
  return Number.isInteger(n) && n > 0 ? Math.min(n, 1000) : 0;
}

function readPages(raw: string | undefined): number | null {
  const n = Number(clean(raw));
  return Number.isInteger(n) && n > 0 && n <= 100_000 ? n : null;
}

function readYear(...raws: (string | undefined)[]): string | null {
  for (const raw of raws) {
    const m = /^-?\d{1,4}$/.exec(clean(raw));
    if (m && Number(m[0]) > 0 && Number(m[0]) <= new Date().getUTCFullYear() + 1) return m[0];
  }
  return null;
}

/** Stars out of 5 (Goodreads in whole stars, StoryGraph in quarters) in
 *  MyReads' half stars, the nearest one; 0 or none is unrated. */
export function readRating(raw: string | undefined): number | null {
  const n = Number(clean(raw).replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(10, Math.max(1, Math.round(n * 2)));
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/**
 * A Goodreads review is HTML: line breaks as <br />, <i> and <b>, links and
 * spoiler tags. MyReads keeps reviews as plain text, so the breaks become
 * new lines and the rest of the markup goes; the words stay.
 */
export function htmlToText(html: string): string {
  if (!/<[a-z/][^>]*>|&[a-z#0-9]+;/i.test(html)) return html.trim();
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|blockquote|li)>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code: string) => {
      if (code[0] === "#") {
        const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
        return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : whole;
      }
      return ENTITIES[code.toLowerCase()] ?? whole;
    })
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** "Name One, Name Two" as names, each once. */
function names(raw: string | undefined): string[] {
  return clean(raw)
    .split(",")
    .map((s) => cut(clean(s), CSV_LIMITS.author))
    .filter(Boolean);
}

/** Shelves, tags or moods listed in one cell, each once (case aside). */
function list(raw: string | undefined, max: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of clean(raw).split(",")) {
    const name = cut(clean(part), CSV_LIMITS.shelf);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push(name);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Goodreads puts the series in the title: "The Way of Kings (The Stormlight
 * Archive, #1)". Taken out of the title, it becomes the book's series.
 * A collection numbered "#1-3" keeps its series but no number.
 */
export function splitSeries(title: string): { title: string; seriesName: string | null; seriesNumber: number | null } {
  const m = /^(.+?)\s*\(([^()]+?),?\s+#\s*(\d+(?:\.\d+)?)?(?:\s*-\s*\d+(?:\.\d+)?)?\)$/.exec(title.trim());
  if (!m || !m[1].trim()) return { title: title.trim(), seriesName: null, seriesNumber: null };
  const ranged = /#\s*\d+(?:\.\d+)?\s*-/.test(title);
  const n = m[3] !== undefined && !ranged ? Number(m[3]) : null;
  return {
    title: m[1].trim(),
    seriesName: cut(m[2].trim(), CSV_LIMITS.series),
    seriesNumber: n !== null && n >= 0 && n <= 10000 ? n : null,
  };
}

/** Goodreads' "Binding", StoryGraph's "Format". Null when it says nothing. */
export function readFormat(raw: string | undefined): BookFormat | null {
  const s = clean(raw).toLowerCase();
  if (!s) return null;
  if (/audio|audible|mp3|cassette|\bcd\b/.test(s)) return BookFormat.AUDIOBOOK;
  if (/kindle|e-?book|digital|nook|kobo|epub|electronic/.test(s)) return BookFormat.EBOOK;
  return BookFormat.PHYSICAL;
}

/**
 * StoryGraph's "Dates Read": each reading as "2023/01/05-2023/01/20",
 * several joined by commas, with either side missing when it wasn't set
 * ("2024/05/01-" for a book still being read).
 */
export function readPasses(raw: string | undefined): CsvPass[] {
  const DAY = String.raw`\d{4}/\d{1,2}/\d{1,2}`;
  const range = new RegExp(String.raw`^(${DAY})?\s*-\s*(${DAY})?$`);
  const passes: CsvPass[] = [];
  for (const part of clean(raw).split(",")) {
    const s = part.trim();
    if (!s) continue;
    const m = range.exec(s);
    const pass = m ? { start: readDay(m[1]), finish: readDay(m[2]) } : { start: null, finish: readDay(s) };
    if (pass.start || pass.finish) passes.push(pass);
  }
  return sortPasses(passes);
}

const passDay = (p: CsvPass) => p.finish ?? p.start ?? "";

function sortPasses(passes: CsvPass[]): CsvPass[] {
  return passes.sort((a, b) => passDay(a).localeCompare(passDay(b))).slice(-CSV_LIMITS.passes);
}

// ---------------------------------------------------------------------------
// Rows to books

type Row = (name: string) => string;

/** A cell as written: MyReads' own export (lib/csv-export.ts) puts an
 *  apostrophe before text that starts like a spreadsheet formula. */
const unguard = (cell: string) => (/^'[=+\-@\t\r]/.test(cell) ? cell.slice(1) : cell);

function rowReader(header: string[], cells: string[]): Row {
  const index = new Map(header.map((h, i) => [h.trim().toLowerCase(), i]));
  return (name) => {
    const i = index.get(name.toLowerCase());
    return i === undefined ? "" : unguard(cells[i] ?? "");
  };
}

/** Goodreads' stand-in for a book with no author, which is none. */
const isNoAuthor = (name: string) => /^unknown( author)?$/i.test(name);

function goodreadsBook(get: Row): CsvBook | null {
  const rawTitle = cut(clean(get("Title")), CSV_LIMITS.title);
  if (!rawTitle) return null;
  const { title, seriesName, seriesNumber } = splitSeries(rawTitle);
  const shelf = cut(clean(get("Exclusive Shelf")).toLowerCase(), CSV_LIMITS.shelf) || "to-read";
  const finish = readDay(get("Date Read"));
  const start = readDay(get("Date Started"));
  const passes = finish || start ? [{ start, finish }] : [];
  const STATUS_SHELVES = new Set(["read", "currently-reading", "to-read", shelf]);
  // One name, as written: only Additional Authors lists several.
  const main = cut(clean(get("Author")), CSV_LIMITS.author);
  const author = main && !isNoAuthor(main) ? [main] : [];
  return {
    title,
    authors: [...new Set([...author, ...names(get("Additional Authors"))])].slice(0, CSV_LIMITS.authors),
    isbn: readIsbn(get("ISBN13")) ?? readIsbn(get("ISBN")),
    pageCount: readPages(get("Number of Pages")),
    published: readYear(get("Original Publication Year"), get("Year Published")),
    format: readFormat(get("Binding")),
    owned: readCount(get("Owned Copies")) > 0,
    shelf,
    rating: readRating(get("My Rating")),
    review: cut(htmlToText(get("My Review")), CSV_LIMITS.review) || null,
    notes: cut(htmlToText(get("Private Notes")), CSV_LIMITS.notes) || null,
    passes,
    readCount: Math.max(readCount(get("Read Count")), shelf === "read" ? 1 : 0, finish ? 1 : 0),
    added: readDay(get("Date Added")),
    shelves: list(get("Bookshelves"), CSV_LIMITS.shelves + STATUS_SHELVES.size)
      .filter((s) => !STATUS_SHELVES.has(s.toLowerCase()))
      .slice(0, CSV_LIMITS.shelves),
    moods: [],
    recommendedBy: tidyRecommender(clean(get("Recommended By"))),
    seriesName,
    seriesNumber,
  };
}

function storygraphBook(get: Row): CsvBook | null {
  const rawTitle = cut(clean(get("Title")), CSV_LIMITS.title);
  if (!rawTitle) return null;
  const { title, seriesName, seriesNumber } = splitSeries(rawTitle);
  const shelf = cut(clean(get("Read Status")).toLowerCase(), CSV_LIMITS.shelf) || "to-read";
  let passes = readPasses(get("Dates Read"));
  const last = readDay(get("Last Date Read"));
  if (passes.length === 0 && last) passes = [{ start: null, finish: last }];
  return {
    title,
    authors: (get("Authors") ? names(get("Authors")) : names(get("Author"))).slice(0, CSV_LIMITS.authors),
    isbn: readIsbn(get("ISBN/UID")) ?? readIsbn(get("ISBN")),
    pageCount: readPages(get("Pages")),
    published: null,
    format: readFormat(get("Format")),
    owned: /^(yes|true|1)$/i.test(clean(get("Owned?"))),
    shelf,
    rating: readRating(get("Star Rating")),
    review: cut(htmlToText(get("Review")), CSV_LIMITS.review) || null,
    notes: null,
    passes,
    readCount: Math.max(readCount(get("Read Count")), passes.filter((p) => p.finish).length),
    added: readDay(get("Date Added")),
    shelves: list(get("Tags"), CSV_LIMITS.shelves),
    moods: list(get("Moods"), CSV_LIMITS.moods).map((m) => m.toLowerCase()),
    recommendedBy: null,
    seriesName,
    seriesNumber,
  };
}

/**
 * The books in a Goodreads or StoryGraph export, in the file's order.
 * Throws a message for the reader when the file is neither.
 */
export function readExport(text: string): CsvReadResult {
  const rows = parseCsv(text);
  const header = rows[0] ?? [];
  const source = detectSource(header);
  if (!source) {
    throw new CsvImportError(
      "This isn’t a Goodreads or StoryGraph export. Choose the CSV file the export gave you, as it downloaded.",
    );
  }
  const books: CsvBook[] = [];
  let skipped = 0;
  for (const cells of rows.slice(1)) {
    const get = rowReader(header, cells);
    const book = source === "goodreads" ? goodreadsBook(get) : storygraphBook(get);
    if (book) books.push(book);
    else skipped++;
    if (books.length >= MAX_CSV_BOOKS) break;
  }
  if (books.length === 0) throw new CsvImportError("There are no books in this file.");
  return { source, books, skipped };
}

/** A problem with the file, worded for the reader. */
export class CsvImportError extends Error {}

/**
 * The text of a file as read from disk. A file saved again by Excel on
 * Windows can be in its old Western encoding rather than UTF-8, which reads
 * as "�" wherever a letter like "ø" was; read that way instead.
 */
export function decodeExport(bytes: Uint8Array): string {
  const utf8 = new TextDecoder("utf-8").decode(bytes);
  if (!utf8.includes("�")) return utf8;
  return new TextDecoder("windows-1252").decode(bytes);
}

// ---------------------------------------------------------------------------
// Statuses, shelves and moods

/** The status a shelf of the file goes on, before the reader says. */
export function defaultStatusFor(shelf: string): ReadingStatus {
  const s = shelf.toLowerCase();
  if (s === "read") return ReadingStatus.READ;
  if (s === "currently-reading" || s === "reading") return ReadingStatus.READING;
  if (/did-?not-?finish|\bdnf\b|abandon|gave-?up|dropped|unfinished|quit/.test(s)) return ReadingStatus.DNF;
  if (/paused|on-?hold/.test(s)) return ReadingStatus.READING;
  return ReadingStatus.WANT_TO_READ;
}

/** What the app calls its own shelves, for the review step. */
export function shelfLabel(source: CsvSource, shelf: string): string {
  const known: Record<string, string> = {
    read: "Read",
    "currently-reading": "Currently reading",
    "to-read": "To read",
    "did-not-finish": "Did not finish",
    dnf: "DNF",
    paused: "Paused",
  };
  return known[shelf] ?? prettyName(shelf);
}

/**
 * A Goodreads shelf name ("book-club", "sci-fi") as a MyReads shelf would
 * be named: hyphens between words become spaces, a hyphen joining a short
 * part ("sci-fi", "non-fiction", "re-read") stays, and it starts with a
 * capital. StoryGraph tags are already written as words.
 */
export function prettyName(name: string): string {
  const parts = name.trim().split(/[-_]/);
  let out = parts[0] ?? "";
  for (let i = 1; i < parts.length; i++) {
    const short = parts[i - 1].length <= 3 || parts[i].length <= 3;
    out += (short && /\p{L}$/u.test(parts[i - 1]) && /^\p{L}/u.test(parts[i]) ? "-" : " ") + parts[i];
  }
  out = out.replace(/\s+/g, " ").trim();
  return out ? out[0].toLocaleUpperCase() + out.slice(1) : name;
}

/** StoryGraph's moods that MyReads names another way. */
const MOOD_ALIASES: Record<string, string> = {
  reflective: "thoughtful",
  relaxing: "cosy",
  cozy: "cosy",
  "light-hearted": "lighthearted",
};

/** A mood's name or key, as compared: folded, letters and digits only. */
export const moodKeyOf = (s: string) => sameKey(MOOD_ALIASES[s.trim().toLowerCase()] ?? s);

// ---------------------------------------------------------------------------
// The same book

/** Text as books are compared: folded, letters and digits only, so
 *  "Philosopher’s Stone" and "Philosopher's Stone" are the same, and
 *  "J.K. Rowling" is "J. K. Rowling". */
export function sameKey(s: string): string {
  return foldForSearch(s).replace(/[^\p{L}\p{N}]+/gu, "");
}

/**
 * The keys a book is known by when deciding whether it's already in the
 * library: its ISBN in both forms, and its title with its first author.
 * One key in common is the same book. Shared by the backup restore and
 * this import, so the review step's "already here" is what the import
 * then skips.
 */
export function sameBookKeys(book: { title: string; authors: readonly string[]; isbn?: string | null }): string[] {
  const keys = [`t:${sameKey(book.title)}|${sameKey(book.authors[0] ?? "")}`];
  if (book.isbn && looksLikeIsbn(book.isbn)) keys.push(...isbnVariants(book.isbn).map((v) => `i:${v}`));
  return keys;
}

/**
 * The title before its subtitle: "Sapiens" for "Sapiens: A Brief History of
 * Humankind", "The Hobbit" for "The Hobbit, or There and Back Again". Null
 * for a title without one, or whose first part is too short to mean much.
 */
export function mainTitle(title: string): string | null {
  const m = /^(.+?)(?:\s*[:;]\s|\s+[-–—]\s+|,\s+or[\s,]|\s+\()/iu.exec(title);
  if (!m || sameKey(m[1]).length < 3) return null;
  return m[1];
}

/**
 * The keys for the review step's "already in your library", a little wider
 * than sameBookKeys: a title in the file is also the library's book of its
 * main title by the same author, and the other way round, as Goodreads
 * gives subtitles that catalogues keep apart ("The Hobbit, or There and
 * Back Again" is the library's "The Hobbit"). Two titles that both have a
 * subtitle must still be the same, so "Mistborn: The Final Empire" isn't
 * "Mistborn: The Hero of Ages". `side` says which the book is from: keys
 * from the file match keys from the library.
 */
export function reviewKeys(
  book: { title: string; authors: readonly string[]; isbn?: string | null },
  side: "file" | "library",
): string[] {
  const author = sameKey(book.authors[0] ?? "");
  const main = mainTitle(book.title);
  const [whole, short] = side === "library" ? ["w", "s"] : ["s", "w"];
  return [
    ...sameBookKeys(book),
    `${whole}:${sameKey(book.title)}|${author}`,
    ...(main ? [`${short}:${sameKey(main)}|${author}`] : []),
  ];
}

// ---------------------------------------------------------------------------
// Books for the restore

/** What the reader chose on the review step. */
export interface CsvImportOptions {
  /** Each shelf of the file's status, as a status menu's value ("READ",
   *  "READING:k3f9"). A shelf left out goes where defaultStatusFor says. */
  statuses: Record<string, string>;
  /** What the file's shelves (Goodreads) or tags (StoryGraph) become. */
  shelvesAs: "shelves" | "tags" | "none";
  /** Where a book stands that the file doesn't mark as owned. */
  unowned: BookOwnership;
}

/** What shelvesAs starts as: Goodreads shelves are shelves, StoryGraph's
 *  tags are tags. */
export function defaultShelvesAs(source: CsvSource): CsvImportOptions["shelvesAs"] {
  return source === "goodreads" ? "shelves" : "tags";
}

/** The status menu value a shelf of the file starts on: one of the
 *  reader's own statuses with the same name ("Paused", "On hold"), or
 *  defaultStatusFor's. */
export function initialStatusChoice(source: CsvSource, shelf: string, prefs: Pick<StatusPrefs, "customStatuses">): string {
  const name = sameKey(shelfLabel(source, shelf));
  const own = prefs.customStatuses.find((c) => sameKey(c.name) === name);
  return own ? statusChoice(own.base, own.key) : defaultStatusFor(shelf);
}

/** The status a book goes on, from the reader's choice for its shelf. */
export function statusOfShelf(
  shelf: string,
  options: Pick<CsvImportOptions, "statuses">,
  prefs: Pick<StatusPrefs, "customStatuses">,
): { status: ReadingStatus; statusKey: string | null } {
  const chosen = Object.hasOwn(options.statuses, shelf) ? options.statuses[shelf] : undefined;
  return parseStatusChoice(chosen, prefs) ?? { status: defaultStatusFor(shelf), statusKey: null };
}

/** A shelf of the file as a MyReads shelf name, or as a tag. */
export function shelfAsName(name: string): string {
  return cut(prettyName(name), CSV_LIMITS.shelf);
}
export function shelfAsTag(name: string): string {
  return prettyName(name).toLowerCase();
}

const atMidnight = (day: string | null) => (day ? `${day}T00:00:00.000Z` : null);

/**
 * One book of the file as a book of a MyReads backup (lib/import.ts), so
 * the restore adds it the way it adds any other: shelves made where they're
 * missing, past readings kept, and books already here skipped.
 *
 * Its readings: for a book that's read, the latest is the book's own dates
 * and the earlier ones are past reads, with undated ones for any more times
 * the file counts. A book being read or put down keeps the start of the
 * latest; a book to read keeps only the finished ones, as past reads.
 */
export function csvBookToBackup(
  book: CsvBook,
  options: CsvImportOptions,
  account: Pick<StatusPrefs, "customStatuses"> &
    Pick<MoodPrefs, "customMoods"> & { newBookFormat: BookFormat },
) {
  const { status, statusKey } = statusOfShelf(book.shelf, options, account);

  const passes = [...book.passes];
  let current: CsvPass | null = null;
  if (status === ReadingStatus.READ) {
    const lastFinished = passes.findLastIndex((p) => p.finish);
    current = lastFinished >= 0 ? passes.splice(lastFinished, 1)[0] : null;
  } else if (status === ReadingStatus.READING) {
    const open = passes.findLastIndex((p) => !p.finish);
    current = open >= 0 ? passes.splice(open, 1)[0] : null;
  } else if (status === ReadingStatus.DNF) {
    current = passes.pop() ?? null;
  }
  const past = passes.filter((p) => p.finish);
  const isRead = status === ReadingStatus.READ;
  const undated = isRead ? Math.max(0, book.readCount - 1 - past.length) : 0;
  const reads = [
    ...Array.from({ length: undated }, () => ({ dateStarted: null, dateFinished: null })),
    ...past.map((p) => ({ dateStarted: atMidnight(p.start), dateFinished: atMidnight(p.finish) })),
  ];

  // By key, then by name; the built-in moods first, so their names win.
  const moodKeys = new Map<string, string>();
  for (const m of allMoods(account)) {
    for (const k of [sameKey(m.key), sameKey(m.name)]) if (!moodKeys.has(k)) moodKeys.set(k, m.key);
  }
  const moods = [...new Set(book.moods.flatMap((m) => moodKeys.get(moodKeyOf(m)) ?? []))];

  return {
    title: book.title,
    authors: book.authors,
    isbn: book.isbn,
    pageCount: book.pageCount,
    publishedDate: book.published,
    format: book.format ?? account.newBookFormat,
    ownership: book.owned ? BookOwnership.OWNED : options.unowned,
    seriesName: book.seriesName,
    seriesNumber: book.seriesNumber,
    status,
    statusKey,
    rating: book.rating,
    review: book.review,
    dateStarted: atMidnight(current?.start ?? null),
    dateFinished: isRead ? atMidnight(current?.finish ?? null) : null,
    timesRead: reads.length + (isRead ? 1 : 0),
    reads,
    notes: book.notes ? [{ text: cut(book.notes, CSV_LIMITS.notes) }] : [],
    shelves: options.shelvesAs === "shelves" ? book.shelves.map(shelfAsName) : [],
    tags: options.shelvesAs === "tags" ? book.shelves.map(shelfAsTag) : [],
    moods,
    recommendedBy: book.recommendedBy,
    createdAt: atMidnight(book.added),
  };
}

// ---------------------------------------------------------------------------
// Finding an imported book in the catalogues

/**
 * Whether a catalogue's search row is the book, for a book without an ISBN
 * (a Kindle edition on Goodreads, a StoryGraph book known by its own id):
 * the same title, or the same title before a subtitle, by an author with
 * the same surname. A near miss is no match, so no book gets another's
 * cover.
 */
export function sameWork(
  row: { title: string; authors: readonly string[] },
  book: { title: string; authors: readonly string[] },
): boolean {
  const main = (t: string) => sameKey(t.split(/[:(]/)[0] ?? t);
  const titled =
    sameKey(row.title) === sameKey(book.title) ||
    (main(book.title).length >= 3 && main(row.title) === main(book.title));
  if (!titled) return false;
  const surname = sameKey(book.authors[0]?.trim().split(/\s+/).pop() ?? "");
  if (!surname) return true;
  return row.authors.some((a) => sameKey(a).includes(surname));
}
