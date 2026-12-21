import { ReadingStatus } from "@/lib/enums";

/**
 * Who recommended a book (Book.recommendedBy): a friend, a podcast, a book
 * club. Kept as the reader types it, but matched against the names they've
 * used already, so "anna" and "Anna " are one recommender in filters,
 * groups and Stats. Pure and client-safe.
 */

/** Longest recommender kept. */
export const RECOMMENDER_MAX = 100;

/** The `recommended` filter's value for every recommended book, whoever
 *  recommended it. */
export const RECOMMENDED_ANY = "yes";

/** The group for books nobody recommended. */
export const FOUND_ON_YOUR_OWN = "Found on your own";

/**
 * A recommender as typed, tidied: spaces collapsed, cut to
 * RECOMMENDER_MAX, and spelt as a name the reader has used before when it
 * matches one but for case. Null for nothing.
 */
export function tidyRecommender(raw: string | null | undefined, known: readonly string[] = []): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.replace(/\s+/g, " ").trim().slice(0, RECOMMENDER_MAX).trim();
  if (!name) return null;
  const lower = name.toLocaleLowerCase("en");
  return known.find((k) => k.toLocaleLowerCase("en") === lower) ?? name;
}

/** The library address of one recommender's picks, or of every
 *  recommended book. */
export function recommendedHref(name: string = RECOMMENDED_ANY): string {
  return `/books?recommended=${encodeURIComponent(name)}`;
}

/** What the Stats card needs of a book. */
export interface RecommendedBook {
  recommendedBy: string | null;
  status: ReadingStatus;
  timesRead: number;
  /** 1–10 in half stars; null or 0 = unrated. */
  rating: number | null;
}

export interface Recommender {
  name: string;
  /** Their picks in the library. */
  books: number;
  /** Of those, read at least once. */
  read: number;
  /** Still waiting on the to-read pile. */
  toRead: number;
  /** Put down. */
  stopped: number;
  /** How many of their picks have a rating, and the average, 1–10. */
  rated: number;
  averageRating: number | null;
}

export interface RecommendationSummary {
  /** Most picks first, then A to Z. */
  recommenders: Recommender[];
  /** The books looked at, and how many of them were recommended. */
  total: number;
  recommended: number;
  /** The average rating of every rated book looked at, 1–10. */
  averageRating: number | null;
  /** Whose picks the reader rates highest: at least two rated, best
   *  average first, then more rated, then A to Z. Null without one. */
  loved: Recommender | null;
}

const isRead = (b: RecommendedBook) => b.status === ReadingStatus.READ || b.timesRead > 0;
const rated = (b: RecommendedBook) => b.rating !== null && b.rating > 0;

/** Who recommended the books, and how their picks went. */
export function recommendationSummary(books: readonly RecommendedBook[]): RecommendationSummary {
  const by = new Map<string, Recommender & { sum: number }>();
  let sum = 0;
  let count = 0;
  for (const b of books) {
    if (rated(b)) {
      sum += b.rating!;
      count++;
    }
    if (!b.recommendedBy) continue;
    const r = by.get(b.recommendedBy) ?? {
      name: b.recommendedBy,
      books: 0,
      read: 0,
      toRead: 0,
      stopped: 0,
      rated: 0,
      averageRating: null,
      sum: 0,
    };
    r.books++;
    if (isRead(b)) r.read++;
    if (b.status === ReadingStatus.WANT_TO_READ) r.toRead++;
    if (b.status === ReadingStatus.DNF) r.stopped++;
    if (rated(b)) {
      r.rated++;
      r.sum += b.rating!;
    }
    by.set(b.recommendedBy, r);
  }
  const recommenders: Recommender[] = [...by.values()].map(({ sum: s, ...r }) => ({
    ...r,
    averageRating: r.rated > 0 ? s / r.rated : null,
  }));
  const byName = (a: Recommender, b: Recommender) => a.name.localeCompare(b.name, "en");
  recommenders.sort((a, b) => b.books - a.books || byName(a, b));
  const loved =
    recommenders
      .filter((r) => r.rated >= 2)
      .sort((a, b) => b.averageRating! - a.averageRating! || b.rated - a.rated || byName(a, b))[0] ?? null;
  return {
    recommenders,
    total: books.length,
    recommended: recommenders.reduce((n, r) => n + r.books, 0),
    averageRating: count > 0 ? sum / count : null,
    loved,
  };
}

/** Whether any book says who recommended it: the Stats card shows only
 *  then. */
export function usesRecommendations(books: readonly Pick<RecommendedBook, "recommendedBy">[]): boolean {
  return books.some((b) => !!b.recommendedBy);
}
