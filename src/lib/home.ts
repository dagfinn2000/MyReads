import { keyToUtcDate, shiftDayKey } from "@/lib/dates";
import { calendarWeeks, currentRun, longestRun, streakRuns } from "@/lib/reading-calendar";
import {
  HOME_CARDS,
  HOME_SIZE_LABELS,
  HOME_SIZES,
  type HomeCard,
  type HomeSize,
  type Preferences,
  type WeekStart,
} from "@/lib/preferences";

/**
 * Now reading as the reader's own home page: which cards it shows, in what
 * order and how wide (Preferences.homeCards, hiddenHomeCards,
 * homeCardSizes), and the small sums its newer cards need. The page itself
 * is app/(app)/reading/page.tsx; the cards components/home-cards.tsx.
 */

/** The page's grid: one column on a phone, two on a tablet, six on a
 *  computer, where a card takes two, three, four or all six. Each card
 *  keeps its own height: a quote beside the books being read would
 *  otherwise stretch to their whole list. On a tablet, where the reader
 *  didn't lay the page out, a narrow card fills a gap left before a wide
 *  one; on a computer every card stays where it was put. */
export const HOME_GRID = "grid grid-cols-1 items-start gap-6 sm:grid-cols-2 sm:grid-flow-row-dense lg:grid-cols-6 lg:grid-flow-row";
export const HOME_ARRANGE_GRID = "grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-6";

const SIZE_CLASSES: Record<HomeSize, string> = {
  small: "lg:col-span-2",
  medium: "lg:col-span-3",
  large: "sm:col-span-2 lg:col-span-4",
  full: "sm:col-span-2 lg:col-span-6",
};

/** The classes that give a card its width in HOME_GRID. */
export function homeSizeClass(size: string): string {
  return SIZE_CLASSES[(HOME_SIZES as readonly string[]).includes(size) ? (size as HomeSize) : "full"];
}

/** The sizes as Arrange offers them, each with its share of the page. */
export const HOME_SIZE_OPTIONS = HOME_SIZES.map((value) => ({
  value,
  label: HOME_SIZE_LABELS[value],
  share: { small: 1 / 3, medium: 1 / 2, large: 2 / 3, full: 1 }[value],
  className: SIZE_CLASSES[value],
}));

/** The cards to load: the shown ones. A hidden card costs no query. */
export function shownHomeCards(prefs: Pick<Preferences, "hiddenHomeCards">): Set<HomeCard> {
  const hidden = new Set(prefs.hiddenHomeCards);
  return new Set(HOME_CARDS.filter((c) => !hidden.has(c)));
}

/**
 * Which of `count` quotes is today's: the same one all day, a different one
 * tomorrow, and every quote in turn before any comes round again (a step
 * through them that shares no factor with the count, from a start that
 * moves with the year).
 */
export function quoteOfTheDay(count: number, today: string): number {
  if (count <= 0) return -1;
  const day = Math.round(keyToUtcDate(today).getTime() / 86_400_000);
  let step = Math.max(1, Math.floor(count * 0.618));
  while (gcd(step, count) !== 1) step++;
  const year = Number(today.slice(0, 4));
  return (((day * step + year * 7) % count) + count) % count;
}

function gcd(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a;
}

/** One day of the Reading days card's five weeks. */
export interface StreakDay {
  key: string;
  read: boolean;
  /** Still to come this week: drawn faint. */
  ahead: boolean;
  today: boolean;
}

export interface StreakSummary {
  /** Five weeks, each from the reader's first weekday, ending with this one. */
  weeks: StreakDay[][];
  /** Days in a row up to today (or yesterday, while today has nothing yet). */
  current: number;
  /** Whether that run needs today's reading to go on. */
  waiting: boolean;
  longest: number;
  /** Reading days in the last 30, today among them. */
  lastThirty: number;
}

/** The Reading days card: the last five weeks, the streak and the best one. */
export function streakSummary(days: Iterable<string>, today: string, weekStart: WeekStart): StreakSummary {
  const read = new Set([...days].filter((d) => d <= today));
  const runs = streakRuns(read);
  const now = currentRun(runs, today);
  const weeks = calendarWeeks({ from: shiftDayKey(today, -28), to: today, last: today }, weekStart).slice(-5);
  const thirtyAgo = shiftDayKey(today, -29);
  return {
    weeks: weeks.map((week) =>
      week.map((key) => ({ key, read: read.has(key), ahead: key > today, today: key === today })),
    ),
    current: now?.days ?? 0,
    waiting: now?.waiting ?? false,
    longest: longestRun(runs)?.days ?? 0,
    lastThirty: [...read].filter((d) => d >= thirtyAgo).length,
  };
}
