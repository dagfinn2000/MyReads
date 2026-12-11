import { describe, expect, it } from "vitest";
import { pickYearQuote, spotlightYear, versusText, yearAuthors, yearFormats } from "@/lib/year-review";

describe("yearAuthors", () => {
  it("counts the year's authors once each, and those never finished before", () => {
    const finishes = [
      { authors: ["Ursula K. Le Guin"], day: "2025-06-01" },
      { authors: ["ursula k. le guin "], day: "2026-02-01" },
      { authors: ["Susanna Clarke"], day: "2026-03-01" },
      { authors: ["Susanna Clarke"], day: "2026-08-01" },
      { authors: ["Terry Pratchett", "Neil Gaiman"], day: "2026-05-01" },
      { authors: ["Later Author"], day: "2027-01-02" },
    ];
    expect(yearAuthors(finishes, 2026)).toEqual({ authors: 4, fresh: 3 });
  });

  it("takes a finish with no date as one from before", () => {
    const finishes = [
      { authors: ["Jane Austen"], day: null },
      { authors: ["Jane Austen"], day: "2026-01-10" },
    ];
    expect(yearAuthors(finishes, 2026)).toEqual({ authors: 1, fresh: 0 });
  });

  it("is nothing for a year with no finishes", () => {
    expect(yearAuthors([{ authors: ["A"], day: "2025-01-01" }], 2026)).toEqual({ authors: 0, fresh: 0 });
  });
});

describe("yearFormats", () => {
  it("counts the formats, most first", () => {
    expect(yearFormats(["EBOOK", "PHYSICAL", "PHYSICAL", "AUDIOBOOK", "PHYSICAL", "EBOOK"])).toEqual([
      { format: "PHYSICAL", count: 3 },
      { format: "EBOOK", count: 2 },
      { format: "AUDIOBOOK", count: 1 },
    ]);
  });
});

describe("pickYearQuote", () => {
  const long = "x".repeat(400);
  const quotes = [
    { id: "b", text: "It is a truth universally acknowledged, that a single man…" },
    { id: "a", text: "Not all those who wander are lost." },
    { id: "c", text: "Short." },
    { id: "d", text: long },
  ];

  it("picks one of a good length, the same one every time", () => {
    const picked = pickYearQuote(quotes, 2026);
    expect(["a", "b"]).toContain(picked?.id);
    expect(pickYearQuote([...quotes].reverse(), 2026)?.id).toBe(picked?.id);
  });

  it("falls back to the shortest when none is a good length", () => {
    expect(pickYearQuote([{ id: "c", text: "Short." }, { id: "d", text: long }], 2026)?.id).toBe("c");
  });

  it("is null without quotes", () => {
    expect(pickYearQuote([], 2026)).toBeNull();
  });
});

describe("versusText", () => {
  const fmt = (n: number) => n.toLocaleString("en-US");

  it("says how many more or fewer", () => {
    expect(versusText(47, 35, 2025, false, fmt)).toBe("12 more than in 2025");
    expect(versusText(20_000, 21_500, 2025, false, fmt)).toBe("1,500 fewer than in 2025");
    expect(versusText(10, 10, 2025, false, fmt)).toBe("As many as in 2025");
  });

  it("compares a year under way with the same day a year before", () => {
    expect(versusText(30, 28, 2025, true, fmt)).toBe("2 more than by now in 2025");
  });

  it("says nothing when the year before had nothing", () => {
    expect(versusText(12, 0, 2025, false, fmt)).toBeNull();
  });
});

describe("spotlightYear", () => {
  it("is this year in December and last year in January, and nothing between", () => {
    expect(spotlightYear("2026-12-01")).toBe(2026);
    expect(spotlightYear("2027-01-31")).toBe(2026);
    expect(spotlightYear("2027-02-01")).toBeNull();
    expect(spotlightYear("2026-11-30")).toBeNull();
  });
});
