import { describe, expect, it } from "vitest";
import { shiftDayKey } from "@/lib/dates";
import { HOME_SIZE_OPTIONS, quoteOfTheDay, shownHomeCards, streakSummary } from "@/lib/home";
import { DEFAULT_PREFERENCES, HOME_CARDS, parsePreferences } from "@/lib/preferences";

describe("Now reading's cards in Preferences", () => {
  it("come with the cards it always had, and hide the ones a reader adds", () => {
    const prefs = parsePreferences({});
    expect(prefs.homeCards).toEqual([...HOME_CARDS]);
    expect([...shownHomeCards(prefs)]).toEqual(["goal", "reading", "soon", "onThisDay", "upNext"]);
    expect(prefs.homeCardSizes).toEqual({});
  });

  it("keep a saved order, with cards it leaves out after it", () => {
    const prefs = parsePreferences({ homeCards: ["upNext", "quote", "nonsense", "upNext"] });
    expect(prefs.homeCards.slice(0, 2)).toEqual(["upNext", "quote"]);
    expect(prefs.homeCards).toHaveLength(HOME_CARDS.length);
  });

  it("show every card once the reader has shown them all", () => {
    expect(parsePreferences({ hiddenHomeCards: [] }).hiddenHomeCards).toEqual([]);
    expect(parsePreferences({ hiddenHomeCards: ["reading", "bogus"] }).hiddenHomeCards).toEqual(["reading"]);
  });

  it("keep known sizes only, and not full width, which is what no size means", () => {
    expect(
      parsePreferences({ homeCardSizes: { goal: "small", upNext: "full", quote: "huge", bogus: "small" } })
        .homeCardSizes,
    ).toEqual({ goal: "small" });
    expect(parsePreferences({ homeCardSizes: ["small"] }).homeCardSizes).toEqual({});
  });

  it("give each size its share of the grid", () => {
    const classOf = Object.fromEntries(HOME_SIZE_OPTIONS.map((o) => [o.value, o.className]));
    expect(classOf.small).toBe("lg:col-span-2");
    expect(classOf.full).toContain("lg:col-span-6");
    expect(DEFAULT_PREFERENCES.hiddenHomeCards).toContain("friends");
  });
});

describe("quoteOfTheDay", () => {
  it("is the same all day and none without quotes", () => {
    expect(quoteOfTheDay(0, "2026-12-19")).toBe(-1);
    expect(quoteOfTheDay(1, "2026-12-19")).toBe(0);
    expect(quoteOfTheDay(7, "2026-12-19")).toBe(quoteOfTheDay(7, "2026-12-19"));
  });

  it("goes through every quote before one comes round again", () => {
    for (const count of [2, 5, 8, 12, 30]) {
      const seen = new Set<number>();
      for (let i = 0; i < count; i++) seen.add(quoteOfTheDay(count, shiftDayKey("2026-03-01", i)));
      expect(seen.size).toBe(count);
    }
  });
});

describe("streakSummary", () => {
  const today = "2026-12-19"; // a Saturday
  const back = (n: number) => shiftDayKey(today, -n);

  it("lays out five weeks from the reader's first weekday, ending this week", () => {
    const s = streakSummary([], today, "monday");
    expect(s.weeks).toHaveLength(5);
    expect(s.weeks[4][0].key).toBe("2026-12-14");
    expect(s.weeks[4][5]).toMatchObject({ key: today, today: true, ahead: false });
    expect(s.weeks[4][6]).toMatchObject({ key: "2026-12-20", ahead: true });
    expect(streakSummary([], today, "sunday").weeks[4][0].key).toBe("2026-12-13");
  });

  it("counts the streak up to today, or yesterday while today waits", () => {
    const s = streakSummary([today, back(1), back(2), back(5), back(6), back(7), back(8)], today, "monday");
    expect(s).toMatchObject({ current: 3, waiting: false, longest: 4, lastThirty: 7 });
    expect(streakSummary([back(1), back(2)], today, "monday")).toMatchObject({ current: 2, waiting: true });
    expect(streakSummary([back(3)], today, "monday").current).toBe(0);
  });

  it("leaves days still to come out of the count", () => {
    expect(streakSummary([shiftDayKey(today, 1), today], today, "monday")).toMatchObject({ current: 1, lastThirty: 1 });
  });
});
