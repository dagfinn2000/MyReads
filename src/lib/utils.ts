import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Letters that NFD doesn't split into base + accent, spelled the way
 *  someone without the key would type them. */
const FOLDED_LETTERS: Record<string, string> = {
  æ: "ae",
  ø: "o",
  œ: "oe",
  ß: "ss",
  đ: "d",
  ð: "d",
  ł: "l",
  þ: "th",
};

/**
 * Lowercases and strips accents, so "Brontë" and "Bjørn" are found by
 * "bronte" and "bjorn". Applied to both the stored searchText and the words
 * typed into search; the two have to agree exactly.
 *
 * Rows keep the folding they were saved with, so a change here needs a
 * migration that folds the stored searchText and reviewSearchText again.
 */
export function foldForSearch(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC")
    .replace(/[æøœßđðłþ]/g, (c) => FOLDED_LETTERS[c]);
}

/** Folded title+authors+series blob stored on Book.searchText: makes
 *  case- and accent-insensitive search a `contains` query (Prisma can't
 *  substring-search a String[] column). Shared by the book actions and the
 *  backup import so the two can never drift. */
export function buildSearchText(
  title: string,
  authors: string[],
  seriesName?: string | null,
): string {
  return foldForSearch([title, ...authors, seriesName ?? ""].join(" ").trim());
}

/** Escapes LIKE's wildcards. Prisma's `contains` passes `%` and `_` through,
 *  so a search for "%" would otherwise match every book. */
export function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, "\\$&");
}

/** A Prisma filter for a string equal to `s` but for case. Prisma writes
 *  `equals` with `mode: "insensitive"` as an ILIKE, where `%` and `_` are
 *  wildcards too: unescaped, the series "Wolf_Hall" matched "Wolf Hall",
 *  and a shelf "To_lend" was refused as a copy of "To lend". */
export function equalsIgnoringCase(s: string) {
  return { equals: escapeLike(s), mode: "insensitive" as const };
}

/** The words of a search query, folded like searchText, each once, at most
 *  ten. For matching in JS; searchTerms is the same list escaped for SQL. */
export function searchWords(q: string): string[] {
  const words = foldForSearch(q).split(/\s+/).filter(Boolean);
  return [...new Set(words)].slice(0, 10);
}

/**
 * The words of a search query, folded like searchText and escaped for
 * `contains`. Each word is matched on its own, so "tolkien hobbit" finds
 * The Hobbit by J.R.R. Tolkien even though that phrase appears nowhere.
 */
export function searchTerms(q: string): string[] {
  return searchWords(q).map(escapeLike);
}

/** A URL parameter as one string: "" when it's missing or given twice.
 *  Null bytes are dropped: Postgres refuses them in text, so `?tag=%00`
 *  used to crash the page. */
export function searchParam(v: string | string[] | undefined): string {
  return typeof v === "string" ? v.replace(/\0/g, "") : "";
}

/** Adds to the list a map keeps under `key`, starting it when there's none.
 *  The list grows in place: copying it for every item ("[...list, item]")
 *  makes a tag on 2,000 books two million copies. */
export function addTo<K, V>(map: Map<K, V[]>, key: K, item: V): void {
  const list = map.get(key);
  if (list) list.push(item);
  else map.set(key, [item]);
}
