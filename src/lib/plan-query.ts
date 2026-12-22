import { BookOwnership, ReadingStatus } from "@/lib/enums";
import { calendarDay, dayKey } from "@/lib/dates";
import type { CalendarEvent } from "@/lib/calendar-feed";
import { guessLength, paceText, planAhead, stepSpan, usualPace, type Plan } from "@/lib/plan-ahead";
import type { Preferences } from "@/lib/preferences";
import { READING_SHOWN } from "@/lib/page-limits";
import { recentlyReadIds } from "@/lib/recently-read";
import { prisma } from "@/lib/prisma";
import { bookDayPageTotalsForUser, dayPageTotals } from "@/lib/stats-query";
import { UP_NEXT_SHOWN, upNextWithPicks } from "@/lib/up-next";

/**
 * What Plan ahead and the reading calendar read from the database: the
 * books being read, Up next as Now reading shows it (the reader's list,
 * then the suggestions), and the pages logged each day for the pace.
 */

const planSelect = {
  id: true,
  title: true,
  authors: true,
  coverUrl: true,
  status: true,
  format: true,
  pageCount: true,
  lengthMinutes: true,
  currentPage: true,
  finishBy: true,
  ownership: true,
  borrowedFrom: true,
} as const;

export type PlanQueryBook = {
  id: string;
  title: string;
  authors: string[];
  coverUrl: string | null;
  status: ReadingStatus;
  pageCount: number | null;
  lengthMinutes: number | null;
  currentPage: number | null;
  finishBy: Date | null;
  ownership: BookOwnership;
  borrowedFrom: string | null;
};

export interface LoadedPlan {
  /** Null without a pace to plan at: nothing logged lately, none set. */
  plan: Plan<PlanQueryBook> | null;
  /** The reader's pace of late, whether or not it's the one planned at. */
  usual: number | null;
  /** Planned at the pace the reader set. */
  own: boolean;
  /** Ids on the reader's own Up next list, in order. */
  listIds: string[];
  /** Books being read and on Up next, for a plan with no pace. */
  books: { reading: PlanQueryBook[]; picks: PlanQueryBook[]; suggested: PlanQueryBook[] };
  today: string;
}

export async function loadPlan(
  userId: string,
  prefs: Pick<Preferences, "timeZone" | "planPace">,
  now = new Date(),
): Promise<LoadedPlan> {
  const today = dayKey(now, prefs.timeZone);
  const [reading, wantToRead, seriesBooks, logDays, finished] = await Promise.all([
    // The ones read most recently, up to READING_SHOWN (lib/page-limits.ts).
    recentlyReadIds(userId, READING_SHOWN).then(({ ids }) =>
      prisma.book.findMany({ where: { userId, id: { in: ids } }, select: planSelect }),
    ),
    prisma.book.findMany({
      where: { userId, status: ReadingStatus.WANT_TO_READ },
      select: { ...planSelect, timesRead: true, seriesName: true, seriesNumber: true, upNextRank: true },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    }),
    prisma.book.findMany({
      where: { userId, seriesName: { not: null } },
      select: { seriesName: true, seriesNumber: true, status: true, timesRead: true },
    }),
    bookDayPageTotalsForUser(userId, prefs.timeZone),
    prisma.book.findMany({
      where: { userId, status: ReadingStatus.READ, pageCount: { gt: 0 } },
      select: { pageCount: true },
    }),
  ]);
  const { picks, suggested } = upNextWithPicks(wantToRead, seriesBooks, UP_NEXT_SHOWN);
  const usual = usualPace(dayPageTotals(logDays), today);
  const own = prefs.planPace > 0;
  const pace = own ? prefs.planPace : usual;
  const plan =
    pace && pace > 0
      ? planAhead<PlanQueryBook>({
          reading,
          picks,
          suggested,
          pace,
          today,
          guess: guessLength(finished.map((b) => b.pageCount ?? 0)),
          timeZone: prefs.timeZone,
        })
      : null;
  return {
    plan,
    usual,
    own,
    listIds: picks.map((b) => b.id),
    books: { reading, picks, suggested },
    today,
  };
}

/**
 * Everything the reading calendar holds for one reader: the Finish by days
 * of books to read and being read (a borrowed book's as the day it goes
 * back), the days books lent out are due back, and, with `plan`, a bar for
 * each book on the plan.
 */
export async function calendarEvents(
  userId: string,
  prefs: Pick<Preferences, "timeZone" | "planPace" | "dateFormat" | "numberFormat">,
  { plan: withPlan, site }: { plan: boolean; site: string | null },
  now = new Date(),
): Promise<CalendarEvent[]> {
  const bookUrl = (id: string) => (site ? `${site}/books/${id}` : undefined);
  const [dueBooks, loans, loaded] = await Promise.all([
    prisma.book.findMany({
      where: {
        userId,
        status: { in: [ReadingStatus.WANT_TO_READ, ReadingStatus.READING] },
        finishBy: { not: null },
      },
      select: { id: true, title: true, finishBy: true, ownership: true, borrowedFrom: true },
      orderBy: [{ finishBy: "asc" }, { id: "asc" }],
    }),
    prisma.loan.findMany({
      where: { book: { userId }, returnedAt: null, dueAt: { not: null } },
      select: { id: true, borrower: true, dueAt: true, book: { select: { id: true, title: true } } },
      orderBy: [{ dueAt: "asc" }, { id: "asc" }],
    }),
    withPlan ? loadPlan(userId, prefs, now) : null,
  ]);

  const events: CalendarEvent[] = [];
  for (const b of dueBooks) {
    const day = calendarDay(b.finishBy!, prefs.timeZone);
    const borrowed = b.ownership === BookOwnership.BORROWED;
    events.push({
      uid: `finish-by-${b.id}@myreads`,
      start: day,
      end: day,
      summary: borrowed
        ? `Return ${b.title}${b.borrowedFrom ? ` to ${b.borrowedFrom}` : ""}`
        : `Finish ${b.title}`,
      description: borrowed ? "Due back today." : "Your Finish by day for this book.",
      url: bookUrl(b.id),
    });
  }
  for (const loan of loans) {
    const day = calendarDay(loan.dueAt!, prefs.timeZone);
    events.push({
      uid: `loan-${loan.id}@myreads`,
      start: day,
      end: day,
      summary: `${loan.book.title} due back from ${loan.borrower}`,
      description: `The day you asked ${loan.borrower} to bring it back.`,
      url: bookUrl(loan.book.id),
    });
  }
  const plan = loaded?.plan;
  if (plan && loaded) {
    for (const step of plan.steps) {
      events.push({
        uid: `plan-${step.book.id}@myreads`,
        start: step.start,
        end: step.finish,
        summary: `Reading ${step.book.title}`,
        description: `Your MyReads plan, at ${paceText(plan.pace)}: ${stepSpan(step, loaded.today, prefs)}.`,
        url: bookUrl(step.book.id),
      });
    }
  }
  return events;
}
