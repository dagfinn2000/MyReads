import { dayKey } from "@/lib/dates";
import { formatDayKey, formatNumber } from "@/lib/display";
import { ReadingStatus } from "@/lib/enums";
import { goalPace, describePace, monthSpan, yearClock } from "@/lib/goals";
import { goalReadingDays, progressIn, todayRead } from "@/lib/goal-progress";
import { prisma } from "@/lib/prisma";
import { readingStreaks } from "@/lib/progress";
import { readerPrefs } from "@/lib/reading-log-write";
import { buildPasses, countWindow, tally } from "@/lib/stats-count";
import { yearWindow } from "@/lib/stats-period";
import { dayMinuteTotals, dayPageTotals, loadStatsInputs, minutesByDayForUser } from "@/lib/stats-query";

/**
 * GET /api/v1/stats (docs/API.md): the numbers a dashboard shows, counted
 * as the Stats page counts them, by the reader's own "What counts"
 * preferences and time zone, so the two never disagree.
 */
export async function apiStats(userId: string, now = new Date()) {
  const prefs = await readerPrefs(userId);
  const zone = prefs.timeZone;
  const [inputs, dayMinutes, goals] = await Promise.all([
    loadStatsInputs(userId, zone),
    minutesByDayForUser(userId, zone),
    prisma.readingGoal.findMany({ where: { userId, span: "YEAR" } }),
  ]);
  const { books } = inputs;
  const today = dayKey(now, zone);
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));

  const library = { books: books.length, wantToRead: 0, reading: 0, read: 0, stopped: 0 };
  for (const b of books) {
    if (b.status === ReadingStatus.WANT_TO_READ) library.wantToRead++;
    else if (b.status === ReadingStatus.READING) library.reading++;
    else if (b.status === ReadingStatus.READ) library.read++;
    else if (b.status === ReadingStatus.DNF) library.stopped++;
  }

  const passes = buildPasses(inputs, prefs, zone);
  const thisYear = tally(countWindow(passes, yearWindow(year), prefs));
  const thisMonth = tally(countWindow(passes, monthSpan(year, month), prefs));

  // Reading days as the reading calendar and a days goal count them.
  const readingDays = goalReadingDays(
    inputs.logDays,
    dayMinutes,
    new Set(books.filter((b) => b.format === "AUDIOBOOK").map((b) => b.id)),
    prefs,
  );
  const streak = readingStreaks(readingDays, now, zone);

  const goal = goals.find((g) => g.year === year) ?? null;
  const goalContext = { passes, rules: prefs, readingDays };
  const fmt = (n: number) => formatNumber(n, prefs);
  const goalJson = goal
    ? (() => {
        const done = progressIn(goal, `${year}-01-01`, `${year}-12-31`, goalContext);
        const pace = goalPace(done, goal.target, goal.unit, yearClock(today, year), todayRead(goal, today, goalContext));
        return {
          target: goal.target,
          unit: goal.unit.toLowerCase(),
          done,
          percent: goal.target > 0 ? Math.min(100, Math.round((done / goal.target) * 100)) : 0,
          pace: pace.kind,
          paceText: describePace(pace, goal.unit, fmt, formatDayKey(`${year}-01-01`, prefs.dateFormat)),
        };
      })()
    : null;

  return {
    today: {
      day: today,
      pages: dayPageTotals(inputs.logDays).get(today) ?? 0,
      minutes: dayMinuteTotals(dayMinutes).get(today) ?? 0,
      read: readingDays.has(today),
    },
    streak,
    library,
    year: { year, books: thisYear.books, pages: thisYear.pages, goal: goalJson },
    month: { month: today.slice(0, 7), books: thisMonth.books, pages: thisMonth.pages },
  };
}
