import { describe, expect, it } from "vitest";
import { BookOwnership, ReadingStatus } from "@/lib/enums";
import {
  dueLine,
  guessLength,
  monthTicks,
  planAhead,
  planDay,
  readFirst,
  stepSize,
  stepWhen,
  usualPace,
  type PlanBook,
} from "@/lib/plan-ahead";

const book = (id: string, over: Partial<PlanBook> = {}): PlanBook => ({
  id,
  title: id,
  status: ReadingStatus.WANT_TO_READ,
  pageCount: 100,
  currentPage: null,
  finishBy: null,
  ownership: BookOwnership.OWNED,
  ...over,
});

const prefs = { dateFormat: "d-mmm-y" as const };

describe("usualPace", () => {
  it("divides the last 90 days' pages by 90", () => {
    const days = new Map([
      ["2026-12-20", 450],
      ["2026-10-01", 450],
      ["2026-01-01", 5000], // before the window, but shows reading began long ago
    ]);
    expect(usualPace(days, "2026-12-21")).toBe(10);
  });

  it("divides a newer reader's pages by the days since they began, at least 14", () => {
    expect(usualPace(new Map([["2026-12-01", 210]]), "2026-12-21")).toBe(10);
    expect(usualPace(new Map([["2026-12-20", 140]]), "2026-12-21")).toBe(10);
  });

  it("is null with nothing read lately", () => {
    expect(usualPace(new Map(), "2026-12-21")).toBeNull();
    expect(usualPace(new Map([["2025-01-01", 300]]), "2026-12-21")).toBeNull();
  });
});

describe("guessLength", () => {
  it("is the middle length of the finished books, to the nearest 10", () => {
    expect(guessLength([200, 451, 90])).toBe(200);
    expect(guessLength([200, 300])).toBe(250);
    expect(guessLength([0, 0])).toBe(300);
    expect(guessLength([])).toBe(300);
  });
});

describe("planAhead", () => {
  it("reads one book after another, from today", () => {
    const plan = planAhead({
      reading: [book("now", { status: ReadingStatus.READING, currentPage: 70 })],
      picks: [book("a"), book("b", { pageCount: 5 })],
      suggested: [book("c", { pageCount: 40 })],
      pace: 20,
      today: "2026-12-21",
    });
    expect(plan.steps.map((s) => [s.book.id, s.kind, s.rank, s.pages, s.start, s.finish, s.days])).toEqual([
      // 30 pages left: today and tomorrow.
      ["now", "reading", null, 30, "2026-12-21", "2026-12-22", 2],
      // Pages 31-130: starts on the 22nd with the 10 pages left of it.
      ["a", "pick", 1, 100, "2026-12-22", "2026-12-27", 6],
      // Pages 131-135 all fall on the 27th.
      ["b", "pick", 2, 5, "2026-12-27", "2026-12-27", 1],
      ["c", "suggested", null, 40, "2026-12-27", "2026-12-29", 3],
    ]);
    expect(plan.end).toBe("2026-12-29");
    expect(plan.pages).toBe(175);
  });

  it("takes the book due soonest first, then the one nearest its end", () => {
    const plan = planAhead({
      reading: [
        book("long", { status: ReadingStatus.READING, currentPage: 0 }),
        book("short", { status: ReadingStatus.READING, currentPage: 90 }),
        book("due", { status: ReadingStatus.READING, currentPage: 0, finishBy: new Date("2027-01-10T00:00:00Z") }),
      ],
      picks: [],
      suggested: [],
      pace: 10,
      today: "2026-12-21",
    });
    expect(plan.steps.map((s) => s.book.id)).toEqual(["due", "short", "long"]);
  });

  it("guesses a length for a book without a page count", () => {
    const plan = planAhead({
      reading: [book("r", { status: ReadingStatus.READING, pageCount: null, currentPage: 280 })],
      picks: [book("p", { pageCount: null })],
      suggested: [],
      pace: 50,
      today: "2026-12-21",
      guess: 250,
    });
    // Past the guess already: a tenth of it is still to go.
    expect(plan.steps[0]).toMatchObject({ pages: 25, guessed: true });
    expect(plan.steps[1]).toMatchObject({ pages: 250, guessed: true });
  });

  it("says how late the plan gets a book in", () => {
    const plan = planAhead({
      reading: [],
      picks: [book("a"), book("due", { finishBy: new Date("2026-12-25T00:00:00Z") })],
      suggested: [],
      pace: 25,
      today: "2026-12-21",
    });
    // a: 21-24, due: 25-28.
    expect(plan.steps[1]).toMatchObject({ start: "2026-12-25", finish: "2026-12-28", due: "2026-12-25", late: 3 });
    expect(dueLine(plan.steps[1], "2026-12-21", prefs)).toEqual({
      label: "Finish by Fri 25 Dec",
      detail: "This plan gets there 3 days late.",
      tone: "late",
    });
  });

  it("words a borrowed book's day as due back, and a day in time as good", () => {
    const plan = planAhead({
      reading: [],
      picks: [book("lib", { ownership: BookOwnership.BORROWED, finishBy: new Date("2027-01-04T00:00:00Z") })],
      suggested: [],
      pace: 50,
      today: "2026-12-21",
    });
    expect(dueLine(plan.steps[0], "2026-12-21", prefs)).toEqual({
      label: "Due back Mon 4 Jan",
      detail: "This plan gets there with 13 days to spare.",
      tone: "good",
    });
    const past = planAhead({
      reading: [],
      picks: [book("old", { finishBy: new Date("2026-12-19T00:00:00Z") })],
      suggested: [],
      pace: 50,
      today: "2026-12-21",
    });
    expect(dueLine(past.steps[0], "2026-12-21", prefs)?.detail).toBe("2 days past it.");
  });
});

describe("the plan's words", () => {
  const plan = planAhead({
    reading: [book("now", { status: ReadingStatus.READING, currentPage: 90 })],
    picks: [book("a", { pageCount: 1 })],
    suggested: [book("b", { pageCount: 300 })],
    pace: 30,
    today: "2026-12-21",
  });

  it("says when each is started and finished", () => {
    expect(stepWhen(plan.steps[0], "2026-12-21", prefs)).toBe("Reading now · done today at this pace");
    expect(stepWhen(plan.steps[1], "2026-12-21", prefs)).toBe("Start and finish around Mon 21 Dec");
    expect(stepWhen(plan.steps[2], "2026-12-21", prefs)).toBe("Start around Mon 21 Dec · done around Thu 31 Dec");
  });

  it("says how long and how many pages", () => {
    expect(stepSize(plan.steps[0], {})).toBe("1 day · 10 pages left");
    expect(stepSize(plan.steps[1], {})).toBe("1 day · 1 page");
    expect(stepSize(plan.steps[2], {})).toBe("11 days · 300 pages");
  });
});

describe("planDay", () => {
  it("gives the year only to a day far off, or in an earlier year", () => {
    expect(planDay("2027-02-22", "2026-12-21", prefs)).toBe("Mon 22 Feb");
    expect(planDay("2027-12-01", "2026-12-21", prefs)).toBe("Wed 1 Dec 2027");
    expect(planDay("2025-12-30", "2026-01-02", prefs)).toBe("Tue 30 Dec 2025");
  });
});

describe("readFirst", () => {
  it("moves a book to the top, or puts it there", () => {
    expect(readFirst(["a", "b", "c"], "c")).toEqual(["c", "a", "b"]);
    expect(readFirst(["a", "b"], "x")).toEqual(["x", "a", "b"]);
  });
});

describe("monthTicks", () => {
  it("marks each month's first day, with the year at January", () => {
    expect(monthTicks("2026-12-21", "2027-02-10")).toEqual([
      { day: 11, label: "2027" },
      { day: 42, label: "Feb" },
    ]);
    expect(monthTicks("2026-12-01", "2026-12-31")).toEqual([]);
  });
});
