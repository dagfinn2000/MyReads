import { describe, expect, it } from "vitest";
import {
  calendarKeyFrom,
  calendarPath,
  calendarText,
  escapeText,
  foldLine,
  hashCalendarKey,
  makeCalendarKey,
  webcalUrl,
} from "@/lib/calendar-feed";

describe("calendar keys", () => {
  it("makes a key, its start and its hash", async () => {
    const { key, start, hash } = await makeCalendarKey();
    expect(key).toMatch(/^cal_[A-Za-z0-9_-]{43}$/);
    expect(start).toBe(key.slice(0, 8));
    expect(hash).toBe(await hashCalendarKey(key));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("reads the key from the end of the address, .ics or not", async () => {
    const { key } = await makeCalendarKey();
    expect(calendarKeyFrom(`${key}.ics`)).toBe(key);
    expect(calendarKeyFrom(key)).toBe(key);
    expect(calendarKeyFrom("cal_short.ics")).toBeNull();
    expect(calendarKeyFrom(`mr_${key.slice(4)}`)).toBeNull();
    expect(calendarPath(key)).toBe(`/api/calendar/${key}.ics`);
  });

  it("asks the calendar app to subscribe with webcal://", () => {
    expect(webcalUrl("https://books.example.com/api/calendar/x.ics")).toBe("webcal://books.example.com/api/calendar/x.ics");
    expect(webcalUrl("http://localhost:3000/a")).toBe("webcal://localhost:3000/a");
  });
});

describe("calendarText", () => {
  it("escapes text as iCalendar wants it", () => {
    expect(escapeText("Guns, Germs; and\\Steel\nNew line")).toBe("Guns\\, Germs\\; and\\\\Steel\\nNew line");
    // A lone carriage return can't start a line of its own.
    expect(escapeText("Title\rATTACH:https://example.com\r\nNext")).toBe("Title\\nATTACH:https://example.com\\nNext");
  });

  it("folds long lines at 75 bytes, never inside a character", () => {
    const line = "SUMMARY:" + "ø".repeat(60);
    const folded = foldLine(line);
    const parts = folded.split("\r\n");
    expect(parts.length).toBeGreaterThan(1);
    for (const [i, part] of parts.entries()) {
      expect(Buffer.byteLength(part)).toBeLessThanOrEqual(75);
      if (i > 0) expect(part.startsWith(" ")).toBe(true);
    }
    expect(parts.map((p, i) => (i ? p.slice(1) : p)).join("")).toBe(line);
    expect(foldLine("SHORT")).toBe("SHORT");
  });

  it("writes all-day events that end the morning after their last day", () => {
    const text = calendarText(
      [
        { uid: "plan-1@myreads", start: "2026-12-30", end: "2027-01-02", summary: "Reading Dune, again", url: "https://x.test/books/1" },
        { uid: "finish-by-2@myreads", start: "2027-01-05", end: "2027-01-05", summary: "Finish Emma", description: "Your day" },
      ],
      new Date("2026-12-21T09:30:15.123Z"),
    );
    expect(text.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(text).not.toMatch(/[^\r]\n/);
    const lines = text.split("\r\n");
    expect(lines.slice(0, 2)).toEqual(["BEGIN:VCALENDAR", "VERSION:2.0"]);
    expect(lines).toContain("DTSTAMP:20261221T093015Z");
    expect(lines).toContain("DTSTART;VALUE=DATE:20261230");
    expect(lines).toContain("DTEND;VALUE=DATE:20270103");
    expect(lines).toContain("SUMMARY:Reading Dune\\, again");
    expect(lines).toContain("URL:https://x.test/books/1");
    expect(lines).toContain("DTEND;VALUE=DATE:20270106");
    expect(lines).toContain("DESCRIPTION:Your day");
    expect(lines.filter((l) => l === "BEGIN:VEVENT")).toHaveLength(2);
    expect(lines.filter((l) => l === "TRANSP:TRANSPARENT")).toHaveLength(2);
  });
});
