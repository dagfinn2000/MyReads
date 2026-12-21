import { BookOwnership, ReadingStatus } from "@/lib/enums";
import { calendarDay, daysFrom, shiftDayKey } from "@/lib/dates";
import { formatNumber, formatShortDay, MONTHS_SHORT, type FormatPrefs } from "@/lib/display";
import type { FinishByLine } from "@/lib/finish-by";
import { paceLabel } from "@/lib/pace";

/**
 * Plan ahead: when the reader can expect to start and finish each book on
 * Up next, at their pace.
 *
 * The plan reads one book after another: first what's being read now (the
 * one due soonest, then the one nearest its end), then the reader's own Up
 * next list in their order, then the suggestions. Reading two books side by
 * side takes as long as reading them one after the other, so the last day
 * comes out the same; only the days in between are tidier than life.
 *
 * The pace is pages a day over every day, read or not: what the reader got
 * through in the last 90 days, divided by the days. A reader who set a pace
 * of their own (Preferences.planPace) is planned at that instead.
 */

/** Days the usual pace looks back over. */
export const PACE_WINDOW_DAYS = 90;

/** The fewest days a pace is divided by, so a first evening's 80 pages
 *  doesn't promise 80 a day. */
const PACE_MIN_DAYS = 14;

/** A pace a reader can set: whole pages a day, up to this. */
export { PLAN_PACE_MAX } from "@/lib/preferences";

/** A book's length when it has no page count and nothing better to go on. */
const GUESS_PAGES = 300;

/**
 * Pages a day over the last PACE_WINDOW_DAYS days, today included, from
 * the pages logged each day (lib/stats-query.ts dayPageTotals). A reader
 * who began logging inside the window is divided by the days since, at
 * least PACE_MIN_DAYS. Null when nothing was read in the window.
 */
export function usualPace(pagesByDay: ReadonlyMap<string, number>, today: string): number | null {
  const start = shiftDayKey(today, -(PACE_WINDOW_DAYS - 1));
  let pages = 0;
  let first: string | null = null;
  for (const [day, n] of pagesByDay) {
    if (n <= 0) continue;
    if (first === null || day < first) first = day;
    if (day >= start && day <= today) pages += n;
  }
  if (pages <= 0 || first === null) return null;
  const days = first > start ? Math.max(daysFrom(first, today) + 1, PACE_MIN_DAYS) : PACE_WINDOW_DAYS;
  return pages / days;
}

/**
 * The page count to plan a book with no page count of its own at: the
 * reader's usual length (the middle one of the books they've finished,
 * to the nearest 10), else 300.
 */
export function guessLength(finishedPageCounts: readonly number[]): number {
  const counts = finishedPageCounts.filter((n) => n > 0).sort((a, b) => a - b);
  if (!counts.length) return GUESS_PAGES;
  const mid = counts.length >> 1;
  const median = counts.length % 2 ? counts[mid] : (counts[mid - 1] + counts[mid]) / 2;
  return Math.max(Math.round(median / 10) * 10, 10);
}

export interface PlanBook {
  id: string;
  title: string;
  status: ReadingStatus;
  pageCount: number | null;
  currentPage: number | null;
  finishBy: Date | null;
  ownership: BookOwnership;
}

export type PlanKind = "reading" | "pick" | "suggested";

export interface PlanStep<T extends PlanBook = PlanBook> {
  book: T;
  kind: PlanKind;
  /** Place on the reader's own list, from 1; null for the rest. */
  rank: number | null;
  /** Pages still to read, as planned (a guess without a page count). */
  pages: number;
  /** The page count is a guess (guessLength). */
  guessed: boolean;
  /** "YYYY-MM-DD": today for a book under way. */
  start: string;
  finish: string;
  /** Days it takes, start and finish included. */
  days: number;
  /** Its Finish by (or due back) day, while it has one. */
  due: string | null;
  /** Days the plan finishes it after `due`, or 0 when in time. */
  late: number;
}

export interface Plan<T extends PlanBook = PlanBook> {
  steps: PlanStep<T>[];
  /** Pages a day planned at. */
  pace: number;
  /** The day the last book is finished, or null for an empty plan. */
  end: string | null;
  pages: number;
}

/** Books being read in the order the plan takes them: the one due soonest
 *  first, then the one with fewest pages left, then by title. */
function readingOrder<T extends PlanBook>(books: T[], guess: number, timeZone?: string): T[] {
  // Day keys sort as text; a book without a day goes after every day.
  const due = (b: T) => (b.finishBy ? calendarDay(b.finishBy, timeZone) : "9999-99-99");
  return [...books].sort(
    (a, b) =>
      (due(a) < due(b) ? -1 : due(a) > due(b) ? 1 : 0) ||
      pagesLeft(a, guess).pages - pagesLeft(b, guess).pages ||
      a.title.localeCompare(b.title),
  );
}

function pagesLeft(book: PlanBook, guess: number): { pages: number; guessed: boolean } {
  const at = book.status === ReadingStatus.READING ? Math.max(book.currentPage ?? 0, 0) : 0;
  if (book.pageCount && book.pageCount > 0) return { pages: Math.max(book.pageCount - at, 0), guessed: false };
  // A guess never puts the reader past the end of the book they're in.
  return { pages: Math.max(guess - at, Math.round(guess / 10)), guessed: true };
}

/**
 * The plan, from `today` at `pace` pages a day. Book n's pages follow the
 * pages of every book before it: the day a page falls on is how many
 * pages come before it divided by the pace, so a short book can start and
 * finish on the day the one before it ends.
 */
export function planAhead<T extends PlanBook>({
  reading,
  picks,
  suggested,
  pace,
  today,
  guess = GUESS_PAGES,
  timeZone,
}: {
  reading: T[];
  picks: T[];
  suggested: T[];
  pace: number;
  today: string;
  guess?: number;
  timeZone?: string;
}): Plan<T> {
  const queue: { book: T; kind: PlanKind; rank: number | null }[] = [
    ...readingOrder(reading, guess, timeZone).map((book) => ({ book, kind: "reading" as const, rank: null })),
    ...picks.map((book, i) => ({ book, kind: "pick" as const, rank: i + 1 })),
    ...suggested.map((book) => ({ book, kind: "suggested" as const, rank: null })),
  ];
  const dayOf = (page: number) => shiftDayKey(today, Math.floor(page / pace));
  let before = 0;
  const steps = queue.map(({ book, kind, rank }) => {
    const { pages, guessed } = pagesLeft(book, guess);
    const start = kind === "reading" ? today : dayOf(before);
    // The day its last page is read: the page before `before + pages`.
    const finish = pages > 0 ? dayOf(Math.max(before + pages - 1, before)) : start;
    before += pages;
    const due = book.finishBy && keepsDay(book.status) ? calendarDay(book.finishBy, timeZone) : null;
    return {
      book,
      kind,
      rank,
      pages,
      guessed,
      start,
      finish,
      days: daysFrom(start, finish) + 1,
      due,
      late: due ? Math.max(daysFrom(due, finish), 0) : 0,
    };
  });
  return { steps, pace, end: steps.length ? steps[steps.length - 1].finish : null, pages: before };
}

function keepsDay(status: ReadingStatus): boolean {
  return status === ReadingStatus.WANT_TO_READ || status === ReadingStatus.READING;
}

/** The Up next order with one book first: a book on the list moves to the
 *  top, one that isn't goes on at the top. */
export function readFirst(listIds: readonly string[], bookId: string): string[] {
  return [bookId, ...listIds.filter((id) => id !== bookId)];
}

/** "about 38 pages a day". */
export function paceText(pace: number): string {
  const label = paceLabel(pace);
  return `about ${label} ${label === "1" ? "page" : "pages"} a day`;
}

/** Where the pace comes from, under the page's heading. */
export function paceSource(own: boolean): string {
  return own ? "the pace you set" : `your pace over the last ${PACE_WINDOW_DAYS} days`;
}

/** "Fri 2 Jan": a plan looks ahead, so a day in the coming months goes
 *  without its year (next January is plainly next year's); one further off,
 *  or in an earlier year, has it. */
export function planDay(key: string, today: string, prefs: FormatPrefs): string {
  const ahead = daysFrom(today, key);
  const withYear = ahead > 300 || (ahead < 0 && key.slice(0, 4) !== today.slice(0, 4));
  return formatShortDay(key, prefs.dateFormat, withYear);
}

/** The words for a step's days: "Reading now · done around Thu 1 Jan". */
export function stepWhen(step: PlanStep, today: string, prefs: FormatPrefs): string {
  const finish = planDay(step.finish, today, prefs);
  if (step.kind === "reading") {
    return step.finish === today ? "Reading now · done today at this pace" : `Reading now · done around ${finish}`;
  }
  const start = planDay(step.start, today, prefs);
  if (step.start === step.finish) return `Start and finish around ${start}`;
  return `Start around ${start} · done around ${finish}`;
}

/** The same days for a sentence: "start around Fri 2 Jan, done around
 *  Fri 9 Jan", or "done around Thu 1 Jan" for a book under way. */
export function stepSpan(step: PlanStep, today: string, prefs: FormatPrefs): string {
  const finish = `done around ${planDay(step.finish, today, prefs)}`;
  if (step.kind === "reading") return finish;
  if (step.start === step.finish) return `start and finish around ${planDay(step.start, today, prefs)}`;
  return `start around ${planDay(step.start, today, prefs)}, ${finish}`;
}

/** "9 days · 312 pages" (or "about 300 pages, a guess" without a count). */
export function stepSize(step: PlanStep, prefs: FormatPrefs): string {
  const days = `${step.days} ${step.days === 1 ? "day" : "days"}`;
  const n = formatNumber(step.pages, prefs);
  const pages = step.guessed
    ? `about ${n} pages, a guess`
    : `${n} ${step.pages === 1 ? "page" : "pages"}${step.kind === "reading" ? " left" : ""}`;
  return `${days} · ${pages}`;
}

/**
 * A step's Finish by (or due back) day against the plan, in the words and
 * tones of lib/finish-by.ts: green when the plan gets there, red when it
 * doesn't. Null for a book without one.
 */
export function dueLine(step: PlanStep, today: string, prefs: FormatPrefs): FinishByLine | null {
  if (!step.due) return null;
  const borrowed = step.book.ownership === BookOwnership.BORROWED;
  const day = planDay(step.due, today, prefs);
  const label = borrowed ? `Due back ${day}` : `Finish by ${day}`;
  if (step.due < today) {
    const ago = daysFrom(step.due, today);
    return { label, detail: `${ago === 1 ? "A day" : `${ago} days`} past it.`, tone: "late" };
  }
  if (step.late > 0) {
    const days = step.late === 1 ? "a day" : `${step.late} days`;
    return { label, detail: `This plan gets there ${days} late.`, tone: "late" };
  }
  const spare = daysFrom(step.finish, step.due);
  return {
    label,
    detail: spare === 0 ? "This plan gets there on the day." : `This plan gets there with ${spare === 1 ? "a day" : `${spare} days`} to spare.`,
    tone: "good",
  };
}

/** Month starts between two days, inclusive of the second, as offsets in
 *  days from `start`: the ticks under the plan's strip. */
export function monthTicks(start: string, end: string): { day: number; label: string }[] {
  const ticks: { day: number; label: string }[] = [];
  let [y, m] = start.split("-").map(Number);
  for (;;) {
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    const key = `${y}-${String(m).padStart(2, "0")}-01`;
    if (key > end) break;
    ticks.push({ day: daysFrom(start, key), label: m === 1 ? String(y) : MONTHS_SHORT[m - 1] });
  }
  return ticks;
}
