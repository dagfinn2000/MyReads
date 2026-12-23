import { cache } from "react";
import type { Prisma } from "@prisma/client";
import { ReadingStatus } from "@/lib/enums";
import { prisma } from "@/lib/prisma";
import { inStatsTurn } from "@/lib/stats-turns";
import type { TimedEntry } from "@/lib/reading-habits";
import type { BookDayPages, StatsInputs } from "@/lib/stats-count";

/** The book fields the stats page and the year in review use. */
export const statsBookSelect = {
  id: true,
  title: true,
  authors: true,
  coverUrl: true,
  pageCount: true,
  tags: true,
  moods: true,
  language: true,
  translatedFrom: true,
  translators: true,
  recommendedBy: true,
  format: true,
  status: true,
  timesRead: true,
  rating: true,
  plotRating: true,
  charactersRating: true,
  writingRating: true,
  dateStarted: true,
  dateFinished: true,
  currentPage: true,
  createdAt: true,
  stopReason: true,
} as const satisfies Prisma.BookSelect;

export type StatsBook = Prisma.BookGetPayload<{ select: typeof statsBookSelect }>;

/**
 * Pages logged per book per day, computed in the database, and whether each
 * day's pages belong to the book's current reading pass. Summed per day
 * (dayPageTotals below) they are the reading calendar's totals.
 *
 * The pages for a day are the rises between consecutive entries of a book,
 * the rule `dailyPageTotals` in lib/progress.ts applies in memory (the book
 * page still uses it; stats-query.db.test.ts checks the two agree). Three
 * details keep them equal rather than merely similar:
 *
 *  - The window is ordered by (date, page), matching the JS sort exactly, so
 *    a pass-start anchor and the first real entry of that pass tie-break the
 *    same way.
 *
 *  - Days are bucketed in the *reader's* time zone, not the database's.
 *    `date` is `timestamp without time zone` holding a UTC instant; a naive
 *    `date_trunc` would file late-night reading under the wrong day and
 *    quietly change the calendar and the longest streak.
 *
 *  - There is no date filter. The calendar shows twelve months, but the
 *    longest streak is all time, and every delta needs the entry before it.
 *
 * The current pass starts at the latest page-0 anchor, else on the book's
 * start date (that calendar day in the reader's zone, or later), else at
 * the first entry: the rule currentPassEntries in lib/progress.ts uses.
 * Earlier pages belong to archived passes, which is what keeps a re-read's
 * pages off the pass before it.
 *
 * Days stay dates until the last step: a date is quicker to group by than
 * its text, and there is less to write out once the days are summed. Kept
 * for the one page being drawn (React's cache): Now reading's goal, streak
 * and year cards all ask, and share the one array, so don't change it.
 */
export const bookDayPageTotalsForUser = cache(async function (
  userId: string,
  /** The reader's zone (Preferences). */
  timeZone: string,
): Promise<BookDayPages[]> {
  const rows = await prisma.$queryRaw<
    { bookId: string; day: string; current: boolean; pages: number }[]
  >`
    SELECT "bookId", to_char("day", 'YYYY-MM-DD') AS day, "current", pages
    FROM (
      SELECT
        t."bookId",
        ((t."date" AT TIME ZONE 'UTC') AT TIME ZONE ${timeZone})::date AS "day",
        (CASE
          WHEN t."anchor" IS NOT NULL THEN t."date" >= t."anchor"
          WHEN t."dateStarted" IS NULL THEN true
          WHEN t."date" >= t."dateStarted" THEN true
          ELSE ((t."date" AT TIME ZONE 'UTC') AT TIME ZONE ${timeZone})::date >=
            -- calendarDay: a typed date (midnight UTC) is that day anywhere.
            CASE
              WHEN t."dateStarted" = date_trunc('day', t."dateStarted") THEN t."dateStarted"::date
              ELSE ((t."dateStarted" AT TIME ZONE 'UTC') AT TIME ZONE ${timeZone})::date
            END
        END) AS "current",
        SUM(t.delta)::int AS pages
      FROM (
        SELECT
          pe."bookId",
          pe."date",
          pe."page" - LAG(pe."page") OVER (
            PARTITION BY pe."bookId"
            ORDER BY pe."date" ASC, pe."page" ASC
          ) AS delta,
          MAX(pe."date") FILTER (WHERE pe."page" = 0) OVER (PARTITION BY pe."bookId") AS "anchor",
          b."dateStarted"
        FROM "ProgressEntry" pe
        JOIN "Book" b ON b."id" = pe."bookId"
        WHERE b."userId" = ${userId}
      ) t
      WHERE t.delta > 0
      GROUP BY 1, 2, 3
    ) d
  `;
  return rows.map((r) => ({ bookId: r.bookId, day: r.day, pages: r.pages, current: r.current }));
});

/**
 * Pages read per calendar day, for the reading calendar and the year in
 * review: the log by book and day, summed across books. The stats pages
 * already load that log, so the totals cost no second query.
 */
export function dayPageTotals(logDays: readonly BookDayPages[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const r of logDays) totals.set(r.day, (totals.get(r.day) ?? 0) + r.pages);
  return totals;
}

/**
 * dayPageTotals of the whole log, summed in the database: a row for each
 * day read rather than one for each book and day (15,500 of them for 5,000
 * books). For what only asks how much was read when: the daily goal, the
 * streak, Plan ahead's pace, the reminder. A page that loads the log by
 * book anyway sums that instead. Kept for the one page being drawn, so
 * don't change it.
 */
export const pagesByDayForUser = cache(async function (
  userId: string,
  timeZone: string,
): Promise<ReadonlyMap<string, number>> {
  const rows = await prisma.$queryRaw<{ day: string; pages: number }[]>`
    SELECT to_char("day", 'YYYY-MM-DD') AS day, pages
    FROM (
      SELECT ((t."date" AT TIME ZONE 'UTC') AT TIME ZONE ${timeZone})::date AS "day", SUM(t.delta)::int AS pages
      FROM (
        SELECT
          pe."date",
          pe."page" - LAG(pe."page") OVER (
            PARTITION BY pe."bookId"
            ORDER BY pe."date" ASC, pe."page" ASC
          ) AS delta
        FROM "ProgressEntry" pe
        JOIN "Book" b ON b."id" = pe."bookId"
        WHERE b."userId" = ${userId}
      ) t
      WHERE t.delta > 0
      GROUP BY 1
    ) d
  `;
  return new Map(rows.map((r) => [r.day, r.pages]));
});

/** Everything lib/stats-count.ts needs for one reader, scoped to them,
 *  loaded in the library's turn (lib/stats-turns.ts). */
export function loadStatsInputs(userId: string, timeZone: string): Promise<StatsInputs<StatsBook>> {
  return inStatsTurn(userId, () => loadAllStatsInputs(userId, timeZone));
}

/** Rows a library's load reads at once. Prisma turns a whole result into
 *  objects in one stretch of the server's thread, half a second for 10,000
 *  books, with every other reader's page waiting behind it; a page at a
 *  time, they get in between. */
export const STATS_LOAD_PAGE = 2_000;

type Page = { take: number; skip?: number; cursor?: { id: string } };

/** Every row `load` gives, read STATS_LOAD_PAGE at a time in id order or
 *  after the order `load` sets (it must end on the id). */
async function inPages<T extends { id: string }>(load: (page: Page) => Promise<T[]>): Promise<T[]> {
  const rows: T[] = [];
  for (let after: string | undefined; ; ) {
    const page = await load({ take: STATS_LOAD_PAGE, ...(after && { cursor: { id: after }, skip: 1 }) });
    for (const row of page) rows.push(row);
    if (page.length < STATS_LOAD_PAGE) return rows;
    after = page[page.length - 1].id;
  }
}

async function loadAllStatsInputs(userId: string, timeZone: string): Promise<StatsInputs<StatsBook>> {
  const [books, reads, logDays, lastLogs] = await Promise.all([
    inPages((page) =>
      prisma.book.findMany({ where: { userId }, select: statsBookSelect, orderBy: { id: "asc" }, ...page }),
    ),
    // Archived passes from the read history: re-reads and pre-app reads.
    inPages((page) =>
      prisma.read.findMany({
        where: { book: { userId } },
        select: { id: true, bookId: true, dateStarted: true, dateFinished: true, rating: true },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        ...page,
      }),
    ),
    bookDayPageTotalsForUser(userId, timeZone),
    prisma.progressEntry.groupBy({
      by: ["bookId"],
      where: { book: { userId, status: ReadingStatus.DNF } },
      _max: { date: true },
    }),
  ]);

  const lastLogDates = new Map<string, Date>();
  for (const row of lastLogs) {
    if (row._max.date) lastLogDates.set(row.bookId, row._max.date);
  }
  return { books, reads: reads.map(({ id: _id, ...read }) => read), logDays, lastLogDates };
}

/** Minutes read on one day in one book. */
export interface DayMinutes {
  /** "2026-05-12", in the reader's zone. */
  day: string;
  bookId: string;
  audiobook: boolean;
  minutes: number;
}

/**
 * Minutes read per calendar day and book in the reader's zone, from the
 * log entries that carry a time (the reading timer, or a time typed in),
 * marked by whether the book is an audiobook so Stats can leave those out
 * (Preferences > What counts) while the daily goal counts them. Untimed
 * entries are left out, so a reader who never times anything gets nothing
 * back. Most callers only want each day's total (dayMinuteTotals); the
 * reading calendar also says which book the time went to. Kept for the one
 * page being drawn, like the pages above.
 */
export const minutesByDayForUser = cache(async function (
  userId: string,
  timeZone: string,
): Promise<DayMinutes[]> {
  return prisma.$queryRaw<DayMinutes[]>`
    SELECT to_char("day", 'YYYY-MM-DD') AS day, "bookId", audiobook, minutes
    FROM (
      SELECT
        ((pe."date" AT TIME ZONE 'UTC') AT TIME ZONE ${timeZone})::date AS "day",
        pe."bookId" AS "bookId",
        (b."format" = 'AUDIOBOOK') AS audiobook,
        SUM(pe."minutes")::int AS minutes
      FROM "ProgressEntry" pe
      JOIN "Book" b ON b."id" = pe."bookId"
      WHERE b."userId" = ${userId} AND pe."minutes" IS NOT NULL
      GROUP BY 1, 2, 3
    ) d
  `;
});

/**
 * Every timed log entry (lib/reading-habits.ts): its day in the reader's
 * zone, its minutes, and the pages since the book's entry before it, by
 * the same rule as the reading log (a step back, such as a re-read's page-0
 * anchor, adds nothing). A book's first entry has no pages to give.
 */
export async function timedEntriesForUser(userId: string, timeZone: string): Promise<TimedEntry[]> {
  return prisma.$queryRaw<TimedEntry[]>`
    SELECT
      to_char((t."date" AT TIME ZONE 'UTC') AT TIME ZONE ${timeZone}, 'YYYY-MM-DD') AS day,
      minutes,
      CASE WHEN prev IS NULL THEN NULL ELSE GREATEST(page - prev, 0) END AS pages,
      audiobook
    FROM (
      SELECT
        pe."date" AS "date",
        pe."minutes" AS minutes,
        pe."page" AS page,
        LAG(pe."page") OVER (PARTITION BY pe."bookId" ORDER BY pe."date", pe."page") AS prev,
        (b."format" = 'AUDIOBOOK') AS audiobook
      FROM "ProgressEntry" pe
      JOIN "Book" b ON b."id" = pe."bookId"
      WHERE b."userId" = ${userId}
    ) t
    WHERE minutes IS NOT NULL
  `;
}

/** Those minutes summed per day, with or without audiobooks. */
export function dayMinuteTotals(
  rows: readonly DayMinutes[],
  withoutAudiobooks = false,
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const r of rows) {
    if (withoutAudiobooks && r.audiobook) continue;
    totals.set(r.day, (totals.get(r.day) ?? 0) + r.minutes);
  }
  return totals;
}
