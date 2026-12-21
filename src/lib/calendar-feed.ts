import { randomBytes, scrypt } from "node:crypto";
import { promisify } from "node:util";
import { shiftDayKey } from "@/lib/dates";

export { calendarPath, webcalUrl } from "@/lib/calendar-feed-url";

/**
 * The reading calendar: a private link a calendar app (Apple Calendar,
 * Google Calendar, Outlook, Thunderbird) subscribes to, with the reader's
 * Finish by days, the days books are due back, and, unless they turn it
 * off, their plan (lib/plan-ahead.ts) as a bar from start to finish for
 * each book.
 *
 * Calendar apps can't sign in, so the link carries a key of its own:
 * "cal_" and 32 random bytes in base64url, in the address
 * (/api/calendar/cal_….ics). Only a hash is kept (CalendarFeed.hash), as
 * for API keys (lib/api-keys.ts), so the link is shown once, when it's
 * made; making a new one stops the old one working.
 */

export const CALENDAR_KEY_PREFIX = "cal_";

const KEY_SHAPE = /^cal_[A-Za-z0-9_-]{43}$/;

/** The key's start the Plan ahead page shows, to tell links apart. */
const START_LENGTH = CALENDAR_KEY_PREFIX.length + 4;

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: string,
  length: number,
  options: { N: number; r: number; p: number },
) => Promise<Buffer>;

/** The stored form of a key, as hex: a light scrypt with one salt for the
 *  server, so a request finds its feed by one indexed read (as
 *  lib/api-keys.ts explains). */
export async function hashCalendarKey(key: string): Promise<string> {
  const hash = await scryptAsync(key, "myreads-calendar-feed", 32, { N: 4096, r: 8, p: 1 });
  return hash.toString("hex");
}

export async function makeCalendarKey(): Promise<{ key: string; start: string; hash: string }> {
  const key = CALENDAR_KEY_PREFIX + randomBytes(32).toString("base64url");
  return { key, start: key.slice(0, START_LENGTH), hash: await hashCalendarKey(key) };
}

/** The key in the last part of a feed address ("cal_….ics", the ".ics"
 *  optional), or null for anything that can't be one. */
export function calendarKeyFrom(part: string): string | null {
  const key = part.endsWith(".ics") ? part.slice(0, -4) : part;
  return KEY_SHAPE.test(key) ? key : null;
}

/** One all-day event, from `start` to `end`, both "YYYY-MM-DD" and both
 *  included. */
export interface CalendarEvent {
  /** Stays the same from one fetch to the next, so an app moves the
   *  event rather than adding another. */
  uid: string;
  start: string;
  end: string;
  summary: string;
  description?: string;
  url?: string;
}

/** A TEXT value as RFC 5545 §3.3.11 wants it. */
export function escapeText(text: string): string {
  // A carriage return alone ends a line too, for some calendar apps: a
  // title holding one (a friend's book lent to you, say) mustn't start a
  // property of its own.
  return text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");
}

/**
 * A content line folded at 75 octets (§3.1): the rest goes on lines that
 * start with a space. Never inside a character: UTF-8 bytes are counted,
 * and a character that doesn't fit moves to the next line.
 */
export function foldLine(line: string): string {
  const out: string[] = [];
  let current = "";
  let bytes = 0;
  for (const ch of line) {
    const size = Buffer.byteLength(ch);
    const limit = out.length ? 74 : 75; // a continuation's space counts
    if (bytes + size > limit) {
      out.push(current);
      current = "";
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  out.push(current);
  return out.join("\r\n ");
}

/** "20261221T093000Z". */
function stamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/** "20261221". */
function dateValue(key: string): string {
  return key.replace(/-/g, "");
}

/** The whole calendar, as text/calendar. */
export function calendarText(events: readonly CalendarEvent[], now: Date): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//MyReads//Reading calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:MyReads",
    `X-WR-CALDESC:${escapeText("Finish by days, books due back and your reading plan, from MyReads.")}`,
    // How often to look again: a plan moves a little every day.
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
    "X-PUBLISHED-TTL:PT6H",
  ];
  const at = stamp(now);
  for (const e of events) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.uid}`,
      `DTSTAMP:${at}`,
      `DTSTART;VALUE=DATE:${dateValue(e.start)}`,
      // An all-day event ends on the morning after its last day.
      `DTEND;VALUE=DATE:${dateValue(shiftDayKey(e.end, 1))}`,
      `SUMMARY:${escapeText(e.summary)}`,
    );
    if (e.description) lines.push(`DESCRIPTION:${escapeText(e.description)}`);
    if (e.url) lines.push(`URL:${e.url}`);
    // Reading doesn't make anyone busy.
    lines.push("TRANSP:TRANSPARENT", "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
