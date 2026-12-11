import type { BookFormat } from "@/lib/enums";
import { seedOf, seeded } from "@/lib/quote-card";

/**
 * The parts of a Year in review (components/year-review.tsx) worked out
 * from more than one year: the authors read for the first time, the year
 * against the one before, and the line picked from the year's quotes. Kept
 * apart from the page so they can be tested.
 */

/** The years a review can be opened for; the arrows stop at them too. */
export const FIRST_YEAR = 1900;
export const LAST_YEAR = 2200;

/** The year in a review's address, or null when it isn't one. */
export function parseYear(raw: string): number | null {
  const year = Number(raw);
  if (!Number.isInteger(year) || year < FIRST_YEAR || year > LAST_YEAR) return null;
  return year;
}

/** A finished pass as these helpers need it: whose book, and when. */
export interface AuthoredFinish {
  authors: readonly string[];
  /** The finish day, "YYYY-MM-DD"; null when the date isn't known. */
  day: string | null;
}

/** How an author's name is matched: case and outer spaces don't count. */
function authorKey(name: string): string {
  return name.trim().toLocaleLowerCase();
}

/**
 * The authors behind the year's finished books, and how many of them were
 * new: no book of theirs had been finished before the year began. A
 * finish with no date counts as before, as a book marked read without a
 * date usually was ("read it before").
 */
export function yearAuthors(
  finishes: readonly AuthoredFinish[],
  year: number,
): { authors: number; fresh: number } {
  const start = `${year}-01-01`;
  const inYear = new Set<string>();
  const before = new Set<string>();
  for (const f of finishes) {
    const keys = f.authors.map(authorKey).filter(Boolean);
    if (f.day === null || f.day < start) keys.forEach((k) => before.add(k));
    else if (f.day.startsWith(`${year}-`)) keys.forEach((k) => inYear.add(k));
  }
  let fresh = 0;
  for (const k of inYear) if (!before.has(k)) fresh++;
  return { authors: inYear.size, fresh };
}

/** The year's books by format, most first; a format with none is left out. */
export function yearFormats(formats: readonly BookFormat[]): { format: BookFormat; count: number }[] {
  const counts = new Map<BookFormat, number>();
  for (const f of formats) counts.set(f, (counts.get(f) ?? 0) + 1);
  return [...counts.entries()]
    .map(([format, count]) => ({ format, count }))
    .sort((a, b) => b.count - a.count);
}

export const FORMAT_WORDS: Record<BookFormat, { one: string; many: string }> = {
  PHYSICAL: { one: "in print", many: "in print" },
  EBOOK: { one: "ebook", many: "ebooks" },
  AUDIOBOOK: { one: "audiobook", many: "audiobooks" },
};

/** Shortest and longest a quote may be to stand alone on the page and in
 *  the story: a line, not a fragment or a chapter. */
const QUOTE_MIN = 25;
const QUOTE_MAX = 280;

/**
 * One of the year's quotes to show as "A line you kept". The same one on
 * every visit (picked by a seed from the year and the quotes themselves),
 * from those of a good length when there are any, else the shortest. Null
 * when the year has none.
 */
export function pickYearQuote<Q extends { id: string; text: string }>(quotes: readonly Q[], year: number): Q | null {
  if (quotes.length === 0) return null;
  const sorted = [...quotes].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const good = sorted.filter((q) => {
    const length = q.text.trim().length;
    return length >= QUOTE_MIN && length <= QUOTE_MAX;
  });
  if (good.length === 0) return sorted.reduce((a, b) => (b.text.trim().length < a.text.trim().length ? b : a));
  const random = seeded(seedOf(`${year}:${good.map((q) => q.id).join(",")}`));
  return good[Math.floor(random() * good.length)];
}

/**
 * A number set beside the year before's: "12 more than in 2025", "3 fewer
 * than by now in 2025", "As many as in 2025". Null when the year before
 * had nothing to compare with.
 */
export function versusText(
  now: number,
  then: number,
  thenYear: number,
  soFar: boolean,
  fmt: (n: number) => string,
): string | null {
  if (then <= 0) return null;
  const when = soFar ? `by now in ${thenYear}` : `in ${thenYear}`;
  if (now === then) return `As many as ${when}`;
  const diff = Math.abs(now - then);
  return `${fmt(diff)} ${now > then ? "more" : "fewer"} than ${when}`;
}

/**
 * The year Stats points to its Year in review for: this year through
 * December, and the one just gone through January. Null the rest of the
 * year, when the review is a link among the yearly bars.
 */
export function spotlightYear(todayKey: string): number | null {
  const year = Number(todayKey.slice(0, 4));
  const month = Number(todayKey.slice(5, 7));
  if (month === 12) return year;
  if (month === 1) return year - 1;
  return null;
}

/** Remembers, in this browser, the year whose card on Stats was put away. */
export const SPOTLIGHT_COOKIE = "myreads-year-card";
