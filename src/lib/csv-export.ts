import { BookFormat, BookOwnership, ReadingStatus } from "@/lib/enums";
import { calendarDay } from "@/lib/dates";
import { isbnVariants, looksLikeIsbn } from "@/lib/isbn";
import { customStatusOf, type StatusPrefs } from "@/lib/statuses";

/**
 * The library as a CSV file in Goodreads' export layout (Account > Backup,
 * GET /api/export/goodreads), for moving to Goodreads, StoryGraph or any
 * other app that imports a Goodreads export.
 *
 * - Goodreads: My Books > Import and export > Import books reads its own
 *   export's columns.
 * - StoryGraph imports only this layout ("Import Goodreads"); it needs
 *   Title, Author, My Rating, Date Added, Exclusive Shelf and Read Count in
 *   every row, and knows "did-not-finish" as a shelf. Goodreads has the same
 *   Did Not Finish shelf since 2026.
 *
 * The columns, their order and the way values are written (ISBNs as
 * ="0765326353", days as 2021/03/14, the series in the title, the review
 * as HTML) are a Goodreads export's, so the apps that import one read this
 * the same way, and so does MyReads' own import (lib/csv-import.ts).
 *
 * What the layout has no room for stays out: half stars become whole ones,
 * only the latest read's day goes out, and moods, start days, quotes and
 * the reading log stay in the MyReads backup.
 */

/** A Goodreads export's columns, in its order. */
export const GOODREADS_COLUMNS = [
  "Book Id",
  "Title",
  "Author",
  "Author l-f",
  "Additional Authors",
  "ISBN",
  "ISBN13",
  "My Rating",
  "Average Rating",
  "Publisher",
  "Binding",
  "Number of Pages",
  "Year Published",
  "Original Publication Year",
  "Date Read",
  "Date Added",
  "Bookshelves",
  "Bookshelves with positions",
  "Exclusive Shelf",
  "My Review",
  "Spoiler",
  "Private Notes",
  "Read Count",
  "Owned Copies",
] as const;

type Column = (typeof GOODREADS_COLUMNS)[number];

/** What the export needs of a book. */
export interface ExportBook {
  title: string;
  authors: readonly string[];
  isbn: string | null;
  pageCount: number | null;
  publishedDate: string | null;
  format: BookFormat;
  ownership: BookOwnership;
  seriesName: string | null;
  seriesNumber: number | null;
  status: ReadingStatus;
  statusKey: string | null;
  /** 1 to 10 in half stars. */
  rating: number | null;
  review: string | null;
  dateFinished: Date | null;
  timesRead: number;
  createdAt: Date;
  tags: readonly string[];
  shelves: readonly { name: string }[];
  notes: readonly { text: string; page: number | null; chapter: string | null }[];
  /** Past readings, for the day it was last read when that isn't now. */
  reads: readonly { dateFinished: Date | null }[];
}

export type ExportPrefs = Pick<StatusPrefs, "customStatuses"> & { timeZone?: string };

/** The four shelves every app knows, by status. */
export const EXCLUSIVE_SHELVES: Record<ReadingStatus, string> = {
  [ReadingStatus.READ]: "read",
  [ReadingStatus.READING]: "currently-reading",
  [ReadingStatus.WANT_TO_READ]: "to-read",
  [ReadingStatus.DNF]: "did-not-finish",
};

const BINDINGS: Record<BookFormat, string> = {
  [BookFormat.PHYSICAL]: "Print",
  [BookFormat.EBOOK]: "ebook",
  [BookFormat.AUDIOBOOK]: "Audiobook",
};

// ---------------------------------------------------------------------------
// Values

/**
 * A cell as a spreadsheet won't run it: text that starts like a formula
 * ("=", "+", "-", "@") gets an apostrophe in front, which Excel and
 * LibreOffice hide and lib/csv-import.ts takes off again.
 */
export function safeCell(text: string): string {
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

/** A field as CSV writes it: quoted when it holds a comma, a quote, a line
 *  break or space at either end, with its quotes doubled. */
export function csvField(value: string): string {
  return /[",\r\n]|^\s|\s$/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** A day as both apps write it: 2021/03/14. */
function day(d: Date | null, timeZone?: string): string {
  return d ? calendarDay(d, timeZone).replace(/-/g, "/") : "";
}

/** Goodreads' way of keeping an ISBN's zeros in a spreadsheet. */
const formulaText = (s: string) => `="${s}"`;

/** The book's ISBN in its 10- and 13-digit forms, as far as it has them. */
export function isbnPair(isbn: string | null): { isbn10: string; isbn13: string } {
  if (!isbn || !looksLikeIsbn(isbn)) return { isbn10: "", isbn13: "" };
  const variants = isbnVariants(isbn);
  return {
    isbn10: variants.find((v) => v.length === 10) ?? "",
    isbn13: variants.find((v) => v.length === 13) ?? "",
  };
}

/** Half stars as Goodreads' whole ones, half up (3.5 is 4); 0 is unrated. */
export function wholeStars(rating: number | null): number {
  if (!rating || rating < 1) return 0;
  return Math.min(5, Math.max(1, Math.round(rating / 2)));
}

/** "Brandon Sanderson" as "Sanderson, Brandon". A name already written
 *  that way ("Tolkien, J.R.R.") stays as it is. */
export function lastFirst(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2 || name.includes(",")) return name.trim();
  const last = parts.pop()!;
  return `${last}, ${parts.join(" ")}`;
}

/**
 * The title with the series after it, as Goodreads writes it: "The Way of
 * Kings (The Stormlight Archive, #1)". Only for a numbered series whose
 * name has no brackets, which is what the import reads back.
 */
export function titleWithSeries(book: Pick<ExportBook, "title" | "seriesName" | "seriesNumber">): string {
  const name = book.seriesName?.trim();
  if (!name || book.seriesNumber === null || /[()]/.test(name)) return book.title;
  return `${book.title} (${name}, #${book.seriesNumber})`;
}

/** A shelf or tag as Goodreads names shelves: lower case, words joined by
 *  hyphens, no commas (which part shelves in the file). */
export function shelfSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/,/g, " ")
    .trim()
    .replace(/\s+/g, "-");
}

/** Plain text as Goodreads keeps a review: HTML, lines as <br/>. */
export function reviewHtml(text: string): string {
  return text
    .trim()
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\r?\n/g, "<br/>");
}

/** The book's notes as one private note: each on its own, with where in
 *  the book it was ("Chapter 3, p. 12: ..."). */
export function privateNotes(notes: ExportBook["notes"]): string {
  return notes
    .filter((n) => n.text.trim())
    .map((n) => {
      const where = [n.chapter?.trim() || null, n.page !== null ? `p. ${n.page}` : null].filter(Boolean).join(", ");
      return where ? `${where}: ${n.text.trim()}` : n.text.trim();
    })
    .join("\n\n");
}

// ---------------------------------------------------------------------------
// Books to rows

/** One book as a row of a Goodreads export, by column. */
export function goodreadsRow(book: ExportBook, prefs: ExportPrefs): Record<Column, string> {
  const tz = prefs.timeZone || undefined;
  const [author = "", ...others] = book.authors.map((a) => a.trim()).filter(Boolean);
  const { isbn10, isbn13 } = isbnPair(book.isbn);
  const exclusive = EXCLUSIVE_SHELVES[book.status];
  const isRead = book.status === ReadingStatus.READ;

  // A book read now goes out with its own finish day; any other with the
  // latest of its past reads, as Goodreads does for a book read again.
  const lastPast = book.reads
    .flatMap((r) => (r.dateFinished ? [r.dateFinished] : []))
    .reduce<Date | null>((a, b) => (!a || b > a ? b : a), null);
  const dateRead = isRead ? book.dateFinished : lastPast;

  // The reader's own status ("Paused") goes as a shelf, so it isn't lost
  // on an app that has only the four.
  const custom = customStatusOf(book, prefs);
  const shelves: string[] = [];
  const statusShelves = new Set(Object.values(EXCLUSIVE_SHELVES));
  for (const name of [custom?.name, ...book.shelves.map((s) => s.name), ...book.tags]) {
    const slug = name ? shelfSlug(name) : "";
    if (slug && !statusShelves.has(slug) && !shelves.includes(slug)) shelves.push(slug);
  }

  return {
    "Book Id": "",
    Title: safeCell(titleWithSeries(book)),
    // StoryGraph needs an author in every row.
    Author: safeCell(author || "Unknown"),
    "Author l-f": safeCell(author ? lastFirst(author) : "Unknown"),
    "Additional Authors": safeCell(others.join(", ")),
    ISBN: formulaText(isbn10),
    ISBN13: formulaText(isbn13),
    "My Rating": String(wholeStars(book.rating)),
    "Average Rating": "",
    Publisher: "",
    Binding: BINDINGS[book.format],
    "Number of Pages": book.pageCount ? String(book.pageCount) : "",
    "Year Published": /^-?\d{1,4}/.exec(book.publishedDate?.trim() ?? "")?.[0] ?? "",
    "Original Publication Year": "",
    "Date Read": day(dateRead, tz),
    "Date Added": day(book.createdAt, tz),
    Bookshelves: safeCell(shelves.join(", ")),
    "Bookshelves with positions": "",
    "Exclusive Shelf": exclusive,
    "My Review": safeCell(book.review ? reviewHtml(book.review) : ""),
    Spoiler: "",
    "Private Notes": safeCell(privateNotes(book.notes)),
    "Read Count": String(Math.max(book.timesRead, isRead ? 1 : 0)),
    "Owned Copies": book.ownership === BookOwnership.OWNED ? "1" : "0",
  };
}

/** The file's first line, the columns' names, with its line break. */
export function goodreadsCsvHeader(): string {
  return GOODREADS_COLUMNS.map(csvField).join(",") + "\n";
}

/** One book's line, with its line break. */
export function goodreadsCsvLine(book: ExportBook, prefs: ExportPrefs): string {
  const row = goodreadsRow(book, prefs);
  return GOODREADS_COLUMNS.map((c) => csvField(row[c])).join(",") + "\n";
}

/** The whole file: a header line, then a line a book, in the given order.
 *  /api/export/goodreads writes the same lines a page of books at a time. */
export function goodreadsCsv(books: readonly ExportBook[], prefs: ExportPrefs): string {
  return goodreadsCsvHeader() + books.map((book) => goodreadsCsvLine(book, prefs)).join("");
}
