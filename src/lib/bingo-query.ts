import { cache } from "react";
import { ReadingStatus } from "@/lib/enums";
import { calendarDay } from "@/lib/dates";
import type { BingoEntry } from "@/lib/bingo";
import { prisma } from "@/lib/prisma";

/**
 * The finishes Reading bingo (lib/bingo.ts) fills a year's card from:
 * every time a book was finished in the year, with what the squares ask
 * (a re-read, an author new to the reader, their usual language).
 */

/** Before any dated finish: an undated one ("read it before"). */
const LONG_AGO = "0000-00-00";

const fold = (s: string) => s.trim().toLowerCase();

interface Finish {
  day: string;
  startDay: string | null;
  rating: number | null;
}

/** A book's finished passes, earliest first, undated ones first of all;
 *  times read that left no record count as undated ones too. */
function finishesOf(
  book: {
    status: ReadingStatus;
    timesRead: number;
    dateStarted: Date | null;
    dateFinished: Date | null;
    rating: number | null;
    reads: { dateStarted: Date | null; dateFinished: Date | null; rating: number | null }[];
  },
  timeZone: string,
): Finish[] {
  const day = (d: Date | null) => (d ? calendarDay(d, timeZone) : null);
  const list: Finish[] = book.reads.map((r) => ({
    day: day(r.dateFinished) ?? LONG_AGO,
    startDay: day(r.dateStarted),
    // A pass without its own rating has the book's, as Stats counts it.
    rating: r.rating ?? book.rating,
  }));
  if (book.status === ReadingStatus.READ) {
    list.push({ day: day(book.dateFinished) ?? LONG_AGO, startDay: day(book.dateStarted), rating: book.rating });
  }
  const unrecorded = Math.max(book.timesRead - list.length, 0);
  for (let i = 0; i < unrecorded; i++) list.push({ day: LONG_AGO, startDay: null, rating: null });
  return list.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}

/** Every book finished at some time, with when and by whom: what tells a
 *  new author, the usual language and the years there are. Of thousands of
 *  books only the card's year is asked for in full (bingoEntries). Kept
 *  for the one page being drawn. */
const passesOf = cache(async function (userId: string, timeZone: string) {
  const books = await prisma.book.findMany({
    where: { userId, OR: [{ status: ReadingStatus.READ }, { reads: { some: {} } }] },
    select: {
      id: true,
      authors: true,
      language: true,
      status: true,
      timesRead: true,
      dateStarted: true,
      dateFinished: true,
      rating: true,
      reads: { select: { dateStarted: true, dateFinished: true, rating: true } },
    },
  });
  return books.map((book) => ({ book, finishes: finishesOf(book, timeZone) }));
});

export async function bingoEntries(userId: string, year: number, timeZone: string): Promise<BingoEntry[]> {
  const passes = await passesOf(userId, timeZone);
  const prefix = `${year}-`;
  const inFull = await prisma.book.findMany({
    where: {
      userId,
      id: { in: passes.filter((p) => p.finishes.some((f) => f.day.startsWith(prefix))).map((p) => p.book.id) },
    },
    select: {
      id: true,
      title: true,
      authors: true,
      coverUrl: true,
      pageCount: true,
      format: true,
      ownership: true,
      borrowedFrom: true,
      language: true,
      translatedFrom: true,
      translators: true,
      recommendedBy: true,
      seriesName: true,
      seriesNumber: true,
      moods: true,
      publishedDate: true,
      createdAt: true,
      _count: { select: { quotes: true, notes: true, words: true, loans: true } },
    },
  });
  const byId = new Map(inFull.map((b) => [b.id, b]));

  // The first day each author had a book finished, and how many of their
  // books were finished in the year.
  const firstDay = new Map<string, string>();
  const inYear = new Map<string, Set<string>>();
  const languages = new Map<string, { name: string; n: number }>();
  for (const { book, finishes } of passes) {
    if (!finishes.length) continue;
    for (const a of book.authors.map(fold)) {
      const was = firstDay.get(a);
      if (!was || finishes[0].day < was) firstDay.set(a, finishes[0].day);
      if (finishes.some((f) => f.day.startsWith(prefix))) {
        const set = inYear.get(a) ?? new Set<string>();
        set.add(book.id);
        inYear.set(a, set);
      }
    }
    if (book.language) {
      const k = fold(book.language);
      const entry = languages.get(k) ?? { name: book.language, n: 0 };
      entry.n += 1;
      languages.set(k, entry);
    }
  }
  let usualLanguage: string | null = null;
  let most = 0;
  for (const { name, n } of languages.values()) {
    if (n > most) {
      most = n;
      usualLanguage = name;
    }
  }

  const entries: BingoEntry[] = [];
  for (const { book: { id }, finishes } of passes) {
    const book = byId.get(id);
    if (!book) continue;
    finishes.forEach((f, i) => {
      if (!f.day.startsWith(prefix)) return;
      const authors = book.authors.map(fold);
      entries.push({
        book,
        day: f.day,
        startDay: f.startDay,
        reread: i > 0,
        rating: f.rating,
        quotes: book._count.quotes,
        notes: book._count.notes,
        words: book._count.words,
        loans: book._count.loans,
        newAuthor: i === 0 && authors.length > 0 && authors.some((a) => firstDay.get(a) === f.day),
        authorTwice: authors.some((a) => (inYear.get(a)?.size ?? 0) > 1),
        usualLanguage,
      });
    });
  }
  return entries;
}

/** The years a card can be looked at for: every year with a dated finish,
 *  and this one, newest first. */
export async function bingoYears(userId: string, thisYear: number, timeZone: string): Promise<number[]> {
  const years = new Set<number>([thisYear]);
  for (const { finishes } of await passesOf(userId, timeZone)) {
    for (const { day } of finishes) if (day !== LONG_AGO) years.add(Number(day.slice(0, 4)));
  }
  return [...years].sort((a, b) => b - a);
}
