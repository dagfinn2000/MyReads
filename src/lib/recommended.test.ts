import { describe, expect, it } from "vitest";
import { ReadingStatus } from "@/lib/enums";
import {
  RECOMMENDER_MAX,
  recommendationSummary,
  recommendedHref,
  tidyRecommender,
  usesRecommendations,
  type RecommendedBook,
} from "@/lib/recommended";

describe("tidyRecommender", () => {
  it("collapses spaces and keeps the reader's own spelling", () => {
    expect(tidyRecommender("  my   book club ")).toBe("my book club");
    expect(tidyRecommender("anna", ["Anna", "Backlisted"])).toBe("Anna");
    expect(tidyRecommender("BACKLISTED", ["Anna", "Backlisted"])).toBe("Backlisted");
    expect(tidyRecommender("Ola", ["Anna"])).toBe("Ola");
  });

  it("is nothing for nothing, and cut to length", () => {
    expect(tidyRecommender("")).toBeNull();
    expect(tidyRecommender("   ")).toBeNull();
    expect(tidyRecommender(null)).toBeNull();
    expect(tidyRecommender(undefined)).toBeNull();
    expect(tidyRecommender("x".repeat(300))).toHaveLength(RECOMMENDER_MAX);
  });
});

describe("recommendedHref", () => {
  it("links to every recommended book, or one person's", () => {
    expect(recommendedHref()).toBe("/books?recommended=yes");
    expect(recommendedHref("Anna & Ola")).toBe("/books?recommended=Anna%20%26%20Ola");
  });
});

const book = (recommendedBy: string | null, status: ReadingStatus, rating: number | null = null, timesRead = 0) =>
  ({ recommendedBy, status, rating, timesRead }) satisfies RecommendedBook;

describe("recommendationSummary", () => {
  const books = [
    book("Anna", ReadingStatus.READ, 10, 1),
    book("Anna", ReadingStatus.READ, 9, 1),
    book("Anna", ReadingStatus.WANT_TO_READ),
    book("Backlisted", ReadingStatus.READ, 6, 1),
    book("Backlisted", ReadingStatus.DNF, 4),
    book("Backlisted", ReadingStatus.READING, null, 1),
    book("Ola", ReadingStatus.READ, 10, 1),
    book(null, ReadingStatus.READ, 6, 1),
    book(null, ReadingStatus.WANT_TO_READ),
  ];

  it("counts each recommender's picks and how they went", () => {
    const s = recommendationSummary(books);
    expect(s.total).toBe(9);
    expect(s.recommended).toBe(7);
    expect(s.recommenders.map((r) => r.name)).toEqual(["Anna", "Backlisted", "Ola"]);
    expect(s.recommenders[0]).toEqual({
      name: "Anna",
      books: 3,
      read: 2,
      toRead: 1,
      stopped: 0,
      rated: 2,
      averageRating: 9.5,
    });
    // A book being read again counts as read; a put-down one as stopped.
    expect(s.recommenders[1]).toMatchObject({ books: 3, read: 2, stopped: 1, rated: 2, averageRating: 5 });
  });

  it("picks whose picks are rated highest, from two ratings up", () => {
    const s = recommendationSummary(books);
    // Ola's one 10 isn't enough to go on.
    expect(s.loved?.name).toBe("Anna");
    expect(s.averageRating).toBeCloseTo((10 + 9 + 6 + 4 + 10 + 6) / 6);
    expect(recommendationSummary(books.filter((b) => b.recommendedBy !== "Anna")).loved?.name).toBe("Backlisted");
    expect(recommendationSummary([book("Ola", ReadingStatus.READ, 8, 1)]).loved).toBeNull();
  });

  it("breaks ties by more ratings, then by name", () => {
    const s = recommendationSummary([
      book("Bea", ReadingStatus.READ, 8, 1),
      book("Bea", ReadingStatus.READ, 8, 1),
      book("Ada", ReadingStatus.READ, 8, 1),
      book("Ada", ReadingStatus.READ, 8, 1),
      book("Cy", ReadingStatus.READ, 8, 1),
      book("Cy", ReadingStatus.READ, 8, 1),
      book("Cy", ReadingStatus.READ, 8, 1),
    ]);
    expect(s.recommenders.map((r) => r.name)).toEqual(["Cy", "Ada", "Bea"]);
    expect(s.loved?.name).toBe("Cy");
  });

  it("is empty without books", () => {
    expect(recommendationSummary([])).toEqual({
      recommenders: [],
      total: 0,
      recommended: 0,
      averageRating: null,
      loved: null,
    });
  });
});

describe("usesRecommendations", () => {
  it("is on once any book says who recommended it", () => {
    expect(usesRecommendations([{ recommendedBy: null }])).toBe(false);
    expect(usesRecommendations([{ recommendedBy: null }, { recommendedBy: "Anna" }])).toBe(true);
  });
});
