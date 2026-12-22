/**
 * Calendar-day helpers. A "day key" is "2026-07-17": sortable, comparable,
 * and the unit every reading-day statistic is counted in.
 *
 * Which day a moment falls on depends on the time zone. Without one these
 * use the server's local zone, which is how MyReads always behaved; with
 * the reader's zone (Preferences) late-evening reading lands on the evening
 * it happened rather than on the server's next day.
 */

/** Zones remembered at once. A zone's name is whatever its reader's settings
 *  say, and "eUrOpE/oSlO" is as good a name as any, so there has to be an
 *  end to them. */
const MAX_ZONES = 50;

/** What `zones` holds for `timeZone`, made the first time it's asked for. A
 *  name that is no zone throws in `make`, and isn't remembered. */
function forZone<T>(zones: Map<string, T>, timeZone: string, make: () => T): T {
  let value = zones.get(timeZone);
  if (value === undefined) {
    value = make();
    if (zones.size >= MAX_ZONES) zones.clear();
    zones.set(timeZone, value);
  }
  return value;
}

const keyFormatters = new Map<string, Intl.DateTimeFormat>();

function keyFormatter(timeZone: string): Intl.DateTimeFormat {
  return forZone(
    keyFormatters,
    timeZone,
    () => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }),
  );
}

/** 1 January 1972, since when every zone's offset is a whole number of
 *  seconds, and 1 January 2100. */
const STEADY_FROM = 63_072_000_000;
const STEADY_TO = 4_102_444_800_000;
/** How far apart a zone's offset is looked up. No zone has changed its
 *  clocks twice in less than 6.9 days, so one that's the same at both ends
 *  of four was the same all through them. */
const STEP_MS = 4 * 86_400_000;
/** Each zone's offset at every step from 1970 asked about so far: at most
 *  some 11,700 of them. */
const stepOffsets = new Map<string, Map<number, number>>();

/** How far `timeZone` is ahead of UTC around `ms`, or null when its clocks
 *  change near then (or the date is out of the ordinary). */
function steadyOffset(ms: number, timeZone: string): number | null {
  if (!(ms >= STEADY_FROM && ms < STEADY_TO)) return null;
  const step = Math.floor(ms / STEP_MS);
  const ask = (step: number) => zoneOffset(step * STEP_MS, timeZone);
  const steps = forZone(stepOffsets, timeZone, () => new Map([[step, ask(step)]]));
  const at = (step: number) => {
    let offset = steps.get(step);
    if (offset === undefined) steps.set(step, (offset = ask(step)));
    return offset;
  };
  const before = at(step);
  return before === at(step + 1) ? before : null;
}

/** The day `d` falls on, in `timeZone` (default: the server's local zone).
 *
 *  Stats asks this of every line of the reading log, tens of thousands of
 *  them in a big library, and Intl is slow to answer, so it's asked only
 *  once every few days, and around the days the clocks change. */
export function dayKey(d: Date, timeZone?: string): string {
  if (!timeZone) {
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${m}-${day}`;
  }
  const offset = steadyOffset(d.getTime(), timeZone);
  if (offset !== null) return new Date(d.getTime() + offset).toISOString().slice(0, 10);
  const parts = keyFormatter(timeZone).formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** A key as midnight UTC — a stable Date for calendar arithmetic, free of
 *  daylight-saving jumps in any zone. */
export function keyToUtcDate(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** A day in milliseconds. Right between two UTC midnights (day keys as
 *  keyToUtcDate gives them) and for rough ages; a day in a zone with
 *  daylight saving can be an hour longer or shorter. */
export const DAY_MS = 86_400_000;

/** Whole days from the day key `from` to `to`: 0 on the same day, 1 the
 *  day after, negative when `to` comes first. */
export function daysFrom(from: string, to: string): number {
  return Math.round((keyToUtcDate(to).getTime() - keyToUtcDate(from).getTime()) / DAY_MS);
}

/** The key `days` days after (or, negative, before) `key`. */
export function shiftDayKey(key: string, days: number): string {
  const d = keyToUtcDate(key);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * The calendar day a stored date means.
 *
 * Dates typed into a date field ("Finished: 12 May") are saved as midnight
 * UTC and mean that day wherever you are, so they read back in UTC — read in
 * New York they would otherwise show the 11th. Anything else is a moment in
 * time (a "finished today" stamp, a reading-log entry) and falls on whatever
 * day it was in the reader's zone.
 */
export function calendarDay(d: Date, timeZone?: string): string {
  const isMidnightUtc =
    d.getUTCHours() === 0 &&
    d.getUTCMinutes() === 0 &&
    d.getUTCSeconds() === 0 &&
    d.getUTCMilliseconds() === 0;
  return isMidnightUtc ? d.toISOString().slice(0, 10) : dayKey(d, timeZone);
}

const offsetFormatters = new Map<string, Intl.DateTimeFormat>();

/** How far `timeZone`'s wall clock is ahead of UTC at `ms`, in ms. */
export function zoneOffset(ms: number, timeZone: string): number {
  const f = forZone(
    offsetFormatters,
    timeZone,
    () =>
      new Intl.DateTimeFormat("en-US", {
        timeZone,
        hourCycle: "h23",
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        second: "numeric",
      }),
  );
  const parts = f.formatToParts(new Date(ms));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const wall = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return wall - Math.floor(ms / 1000) * 1000;
}

/**
 * The moment day `key` starts in `timeZone` (default: the server's zone):
 * local midnight as a real instant. The second pass corrects for a
 * daylight-saving change between UTC midnight and local midnight.
 */
export function zonedDayStart(key: string, timeZone?: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  if (!timeZone) return new Date(y, m - 1, d);
  const utcMidnight = Date.UTC(y, m - 1, d);
  const first = utcMidnight - zoneOffset(utcMidnight, timeZone);
  return new Date(utcMidnight - zoneOffset(first, timeZone));
}

/** The last millisecond of day `key` in `timeZone`. */
export function endOfZonedDay(key: string, timeZone?: string): Date {
  return new Date(zonedDayStart(shiftDayKey(key, 1), timeZone).getTime() - 1);
}
