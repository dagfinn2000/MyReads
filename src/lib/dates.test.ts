import { describe, expect, it, vi } from "vitest";
import {
  calendarDay,
  dayKey,
  endOfZonedDay,
  shiftDayKey,
  zonedDayStart,
} from "@/lib/dates";

describe("dayKey", () => {
  // 03:30 UTC on 2 March: still the 1st in New York, already the 2nd in Tokyo.
  const moment = new Date("2026-03-02T03:30:00Z");

  it("reads a moment in the given zone", () => {
    expect(dayKey(moment, "America/New_York")).toBe("2026-03-01");
    expect(dayKey(moment, "Asia/Tokyo")).toBe("2026-03-02");
    expect(dayKey(moment, "UTC")).toBe("2026-03-02");
  });

  /** What the browser's own calendar says, asked every time. */
  const asked = (d: Date, timeZone: string) =>
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

  it("is right through a whole year, clock changes and all", () => {
    // Half hours, a half-hour summer time (Lord Howe), Ramadan's two changes
    // a month apart (Casablanca), and both ends of the date line.
    const zones = [
      "Europe/Oslo",
      "America/New_York",
      "Australia/Lord_Howe",
      "Africa/Casablanca",
      "Asia/Kathmandu",
      "Pacific/Kiritimati",
      "Pacific/Pago_Pago",
    ];
    const wrong: string[] = [];
    for (const zone of zones) {
      for (let ms = Date.UTC(2026, 0, 1); ms < Date.UTC(2027, 0, 1); ms += 3.7 * 3_600_000) {
        const d = new Date(ms);
        if (dayKey(d, zone) !== asked(d, zone)) wrong.push(`${zone} ${d.toISOString()}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it("is right to the second around midnight and a clock change", () => {
    // Oslo's clocks go forward at 01:00 UTC on 29 March 2026.
    for (const iso of [
      "2026-03-28T22:59:59.999Z",
      "2026-03-28T23:00:00.000Z",
      "2026-03-29T21:59:59.999Z",
      "2026-03-29T22:00:00.000Z",
    ]) {
      expect(dayKey(new Date(iso), "Europe/Oslo"), iso).toBe(asked(new Date(iso), "Europe/Oslo"));
    }
    expect(dayKey(new Date("2026-03-28T22:59:59.999Z"), "Europe/Oslo")).toBe("2026-03-28");
    expect(dayKey(new Date("2026-03-29T22:00:00.000Z"), "Europe/Oslo")).toBe("2026-03-30");
  });

  it("knows the day Samoa skipped, and dates out of the ordinary", () => {
    // Samoa went from 29 to 31 December 2011.
    expect(dayKey(new Date("2011-12-30T09:59:00Z"), "Pacific/Apia")).toBe("2011-12-29");
    expect(dayKey(new Date("2011-12-30T10:00:00Z"), "Pacific/Apia")).toBe("2011-12-31");
    expect(dayKey(new Date("1931-05-05T12:00:00Z"), "Europe/Oslo")).toBe("1931-05-05");
    expect(dayKey(new Date("2150-05-05T23:30:00Z"), "Asia/Tokyo")).toBe("2150-05-06");
  });

  it("answers the same after more zones than it remembers, and refuses one that isn't", () => {
    for (const zone of Intl.supportedValuesOf("timeZone").slice(0, 120)) dayKey(moment, zone);
    expect(dayKey(moment, "America/New_York")).toBe("2026-03-01");
    expect(dayKey(moment, "Asia/Tokyo")).toBe("2026-03-02");
    expect(() => dayKey(moment, "Not/AZone")).toThrow(RangeError);
  });
});

describe("the zones remembered", () => {
  it("come to an end, however many ways a reader spells one", () => {
    // "eUrOpE/oSlO" is a zone too: each spelling used to be kept for good.
    const spellings = Array.from({ length: 60 }, (_, n) =>
      [..."europe/oslo"].map((c, i) => ((n >> i) & 1 ? c.toUpperCase() : c)).join(""),
    );
    const made = vi.spyOn(Intl, "DateTimeFormat");
    // One day with a clock change in it, one from before offsets are steady:
    // between them they ask everything that remembers a zone.
    const ask = (zone: string) => [
      dayKey(new Date("2026-03-29T23:30:00Z"), zone),
      dayKey(new Date("1931-05-05T23:30:00Z"), zone),
    ];
    try {
      expect(ask(spellings[0])).toEqual(["2026-03-30", "1931-05-06"]);
      made.mockClear();
      ask(spellings[0]);
      expect(made).not.toHaveBeenCalled();
      for (const zone of spellings.slice(1)) expect(ask(zone)).toEqual(["2026-03-30", "1931-05-06"]);
      made.mockClear();
      // Long forgotten: made afresh, both of them.
      ask(spellings[0]);
      expect(made).toHaveBeenCalledTimes(2);
    } finally {
      made.mockRestore();
    }
  });
});

describe("shiftDayKey", () => {
  it("steps across month, year and leap-day boundaries", () => {
    expect(shiftDayKey("2026-01-31", 1)).toBe("2026-02-01");
    expect(shiftDayKey("2026-01-01", -1)).toBe("2025-12-31");
    expect(shiftDayKey("2028-02-28", 1)).toBe("2028-02-29");
  });

  it("is unaffected by daylight-saving changes", () => {
    // Europe and the US both change clocks in March.
    expect(shiftDayKey("2026-03-28", 1)).toBe("2026-03-29");
    expect(shiftDayKey("2026-03-08", 1)).toBe("2026-03-09");
  });
});

describe("calendarDay", () => {
  it("reads a typed date (midnight UTC) as that day everywhere", () => {
    const typed = new Date("2026-05-12T00:00:00.000Z");
    expect(calendarDay(typed, "America/Los_Angeles")).toBe("2026-05-12");
    expect(calendarDay(typed, "Pacific/Auckland")).toBe("2026-05-12");
  });

  it("reads any other moment in the reader's zone", () => {
    const evening = new Date("2026-05-12T23:30:00.000Z");
    expect(calendarDay(evening, "America/Los_Angeles")).toBe("2026-05-12");
    expect(calendarDay(evening, "Europe/Oslo")).toBe("2026-05-13");
  });
});

describe("zonedDayStart", () => {
  const iso = (key: string, tz: string) => zonedDayStart(key, tz).toISOString();

  it("is local midnight as an instant", () => {
    expect(iso("2026-01-15", "UTC")).toBe("2026-01-15T00:00:00.000Z");
    expect(iso("2026-01-15", "Europe/Oslo")).toBe("2026-01-14T23:00:00.000Z");
    expect(iso("2026-07-01", "Europe/Oslo")).toBe("2026-06-30T22:00:00.000Z");
    expect(iso("2026-01-15", "America/New_York")).toBe("2026-01-15T05:00:00.000Z");
    expect(iso("2026-01-15", "Asia/Tokyo")).toBe("2026-01-14T15:00:00.000Z");
    expect(iso("2026-01-01", "Pacific/Kiritimati")).toBe("2025-12-31T10:00:00.000Z");
  });

  it("handles the days the clocks change", () => {
    // Oslo springs forward at 02:00 on 29 March and falls back on 25 October.
    expect(iso("2026-03-29", "Europe/Oslo")).toBe("2026-03-28T23:00:00.000Z");
    expect(iso("2026-03-30", "Europe/Oslo")).toBe("2026-03-29T22:00:00.000Z");
    expect(iso("2026-10-26", "Europe/Oslo")).toBe("2026-10-25T23:00:00.000Z");
    expect(iso("2026-11-01", "America/New_York")).toBe("2026-11-01T04:00:00.000Z");
  });

  it("falls on the day it was asked for", () => {
    for (const tz of ["Europe/Oslo", "America/New_York", "Asia/Tokyo", "Pacific/Kiritimati"]) {
      expect(dayKey(zonedDayStart("2026-03-29", tz), tz)).toBe("2026-03-29");
      expect(dayKey(new Date(zonedDayStart("2026-03-29", tz).getTime() - 1), tz)).toBe(
        "2026-03-28",
      );
    }
  });

  it("ends a millisecond before the next day starts", () => {
    expect(endOfZonedDay("2026-03-28", "Europe/Oslo").toISOString()).toBe(
      "2026-03-28T22:59:59.999Z",
    );
  });
});
