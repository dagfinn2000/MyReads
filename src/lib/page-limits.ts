/**
 * How much of a list one page draws. A page is drawn in one go on the
 * server's only thread, so a page that drew every row let one big library
 * (thousands of books being read, of series, or of entries in one book's
 * journal) hold every request on the server for seconds, and a dozen
 * loads at once ran it out of memory. Each limit is far past what a
 * reader keeps; past it the page says how many more there are, and where
 * to find them.
 */

/** Books being read, on Now reading, Plan ahead and a friend's page. */
export const READING_SHOWN = 50;

/** Want to Read books the Up next editor offers to add: the suggestions,
 *  then the newest. Its search looks through these. */
export const UP_NEXT_EDITOR_SHOWN = 2000;

/** Log entries of each book on Now reading: the newest, which hold the
 *  current pass (lib/progress.ts) and the few the card lists. */
export const READING_LOG_SHOWN = 500;

/** One book's journal on its page: the newest of each. */
export const BOOK_PAGE_SHOWN = {
  progress: 300,
  reads: 100,
  quotes: 200,
  notes: 200,
  loans: 50,
  asks: 50,
} as const;

/** Books on the reader's own Up next list. Every one is drawn on Now
 *  reading and planned on Plan ahead, so the list stops here. */
export const UP_NEXT_MAX = 100;

/** Series on one page of /series (Authors has AUTHORS_PAGE_SIZE). */
export const SERIES_PAGE_SIZE = 60;

/** Words the Words page lists, A to Z, and searches in the browser; the
 *  flashcard download has every one. */
export const WORDS_SHOWN = 3000;

/** Each list on the Friends page: requests, loans and asks either way.
 *  Other readers can add to them, so they are kept short. */
export const FRIENDS_LIST_SHOWN = 50;

/** The page asked for, 1 to `pages`, from `?page=`. */
export function pageNumber(raw: string | string[] | undefined, pages: number): number {
  const n = Number.parseInt(Array.isArray(raw) ? (raw[0] ?? "") : (raw ?? ""), 10);
  return Number.isFinite(n) ? Math.min(Math.max(n, 1), Math.max(pages, 1)) : 1;
}

/** One page of a list, and how many pages there are. */
export function onePage<T>(
  list: readonly T[],
  raw: string | string[] | undefined,
  size: number,
): { items: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(list.length / size));
  const page = pageNumber(raw, pages);
  return { items: list.slice((page - 1) * size, page * size), page, pages };
}
