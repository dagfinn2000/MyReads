import { describe, expect, it } from "vitest";
import { BookFormat, BookOwnership } from "@/lib/enums";
import {
  BINGO_PICKS,
  BINGO_SQUARES,
  FREE_INDEX,
  bingoCells,
  bingoSummary,
  cardFor,
  dealCard,
  fillCard,
  parseBingoCards,
  spareSquares,
  swapSquare,
  yearCard,
  type BingoEntry,
} from "@/lib/bingo";

const entry = (id: string, over: Partial<BingoEntry["book"]> = {}, more: Partial<BingoEntry> = {}): BingoEntry => ({
  book: {
    id,
    title: id,
    authors: ["Someone"],
    coverUrl: null,
    pageCount: 300,
    format: BookFormat.PHYSICAL,
    ownership: BookOwnership.OWNED,
    borrowedFrom: null,
    language: null,
    translatedFrom: null,
    translators: [],
    recommendedBy: null,
    seriesName: null,
    seriesNumber: null,
    moods: [],
    publishedDate: null,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    ...over,
  },
  day: "2026-03-01",
  startDay: null,
  reread: false,
  rating: null,
  quotes: 0,
  notes: 0,
  words: 0,
  loans: 0,
  newAuthor: false,
  authorTwice: false,
  usualLanguage: null,
  ...more,
});

const fits = (key: string, e: BingoEntry, year = 2026) => BINGO_SQUARES.find((s) => s.key === key)!.fits(e, year);

describe("the squares", () => {
  it("have keys of their own, and enough for a card and some to spare", () => {
    expect(new Set(BINGO_SQUARES.map((s) => s.key)).size).toBe(BINGO_SQUARES.length);
    expect(BINGO_SQUARES.length).toBeGreaterThan(BINGO_PICKS + 5);
  });

  it("tell what fits", () => {
    expect(fits("long", entry("a", { pageCount: 501 }))).toBe(true);
    expect(fits("long", entry("a", { pageCount: 500 }))).toBe(false);
    expect(fits("short", entry("a", { pageCount: null }))).toBe(false);
    expect(fits("short", entry("a", { pageCount: 150 }))).toBe(true);
    expect(fits("translated", entry("a", { translators: ["Edith Grossman"] }))).toBe(true);
    expect(fits("language", entry("a", { language: "Norwegian" }, { usualLanguage: "English" }))).toBe(true);
    expect(fits("language", entry("a", { language: "english" }, { usualLanguage: "English" }))).toBe(false);
    expect(fits("series-start", entry("a", { seriesName: "Dune", seriesNumber: 1 }))).toBe(true);
    expect(fits("series-start", entry("a", { seriesName: "Dune", seriesNumber: 2 }))).toBe(false);
    expect(fits("borrowed", entry("a", { borrowedFrom: "the library" }))).toBe(true);
    expect(fits("five-stars", entry("a", {}, { rating: 10 }))).toBe(true);
    expect(fits("five-stars", entry("a", {}, { rating: 9 }))).toBe(false);
    expect(fits("classic", entry("a", { publishedDate: "1949-06-08" }))).toBe(true);
    expect(fits("classic", entry("a", { publishedDate: null }))).toBe(false);
    expect(fits("new-release", entry("a", { publishedDate: "2025" }))).toBe(true);
    expect(fits("new-release", entry("a", { publishedDate: "2024" }))).toBe(false);
    expect(fits("long-wait", entry("a", { createdAt: new Date("2025-03-01T10:00:00Z") }))).toBe(true);
    expect(fits("long-wait", entry("a", { createdAt: new Date("2025-03-02T10:00:00Z") }))).toBe(false);
    expect(fits("quick", entry("a", {}, { startDay: "2026-02-23" }))).toBe(true);
    expect(fits("quick", entry("a", {}, { startDay: "2026-02-22" }))).toBe(false);
    expect(fits("slow", entry("a", {}, { startDay: "2026-01-20" }))).toBe(true);
    expect(fits("number-title", entry("Catch-22"))).toBe(true);
    expect(fits("number-title", entry("One Hundred Years of Solitude"))).toBe(true);
    expect(fits("number-title", entry("Someone"))).toBe(false);
    expect(fits("colour-title", entry("The Color Purple"))).toBe(true);
    expect(fits("colour-title", entry("Redwall"))).toBe(false);
    expect(fits("one-word", entry("The Stranger"))).toBe(true);
    expect(fits("one-word", entry("War and Peace"))).toBe(false);
    expect(fits("dark", entry("a", { moods: ["spooky"] }))).toBe(true);
    expect(fits("december", entry("a", {}, { day: "2026-12-24" }))).toBe(true);
  });
});

describe("cards", () => {
  it("deals 24 different squares, the same for the same seed", () => {
    const card = dealCard(42);
    expect(card).toHaveLength(BINGO_PICKS);
    expect(new Set(card).size).toBe(BINGO_PICKS);
    expect(dealCard(42)).toEqual(card);
    expect(dealCard(43)).not.toEqual(card);
    expect(yearCard(2026)).toEqual(yearCard(2026));
    expect(yearCard(2027)).not.toEqual(yearCard(2026));
  });

  it("keeps a reader's own card, and gives the year's otherwise", () => {
    const own = dealCard(7);
    expect(cardFor(2026, { "2026": own })).toEqual(own);
    expect(cardFor(2025, { "2026": own })).toEqual(yearCard(2025));
  });

  it("keeps only whole cards of known squares", () => {
    const good = dealCard(1);
    expect(
      parseBingoCards({
        "2026": good,
        "2025": good.slice(1),
        "2024": [...good.slice(1), good[0], "nope"].slice(1),
        "20x5": good,
        "2023": [...good.slice(1), good[1]],
      }),
    ).toEqual({ "2026": good });
    expect(parseBingoCards(null)).toEqual({});
    expect(parseBingoCards([good])).toEqual({});
  });

  it("swaps a square for one not on the card", () => {
    const card = dealCard(3);
    const spare = spareSquares(card);
    expect(spare).toHaveLength(BINGO_SQUARES.length - BINGO_PICKS);
    const swapped = swapSquare(card, card[5], spare[0].key)!;
    expect(swapped[5]).toBe(spare[0].key);
    expect(swapped.filter((k, i) => k !== card[i])).toHaveLength(1);
    expect(swapSquare(card, card[5], card[6])).toBeNull();
    expect(swapSquare(card, "nope", spare[0].key)).toBeNull();
    expect(swapSquare(card, card[5], "nope")).toBeNull();
  });
});

describe("fillCard", () => {
  // A card whose first row asks for long, short, translated, audiobook,
  // five stars; the rest are squares these books can't fill.
  const rest = BINGO_SQUARES.map((s) => s.key).filter(
    (k) => !["long", "short", "translated", "audiobook", "five-stars"].includes(k),
  );
  const card = ["long", "short", "translated", "audiobook", "five-stars", ...rest].slice(0, BINGO_PICKS);

  it("puts each book where it's needed, one book to a square", () => {
    const filled = fillCard(
      card,
      [
        // Fits long and translated: translated is the only square left for it
        // once the other long book takes long.
        entry("long-translated", { pageCount: 600, translators: ["T"] }, { day: "2026-01-05" }),
        entry("long", { pageCount: 700 }, { day: "2026-02-05" }),
        entry("short", { pageCount: 120 }, { day: "2026-03-05" }),
        entry("audio", { format: BookFormat.AUDIOBOOK }, { day: "2026-04-05" }),
        entry("loved", {}, { rating: 10, day: "2026-05-05" }),
      ],
      2026,
    );
    const at = (i: number) => filled.squares[i].entry?.book.id ?? null;
    expect([at(0), at(1), at(2), at(3), at(4)]).toEqual(["long", "short", "long-translated", "audio", "loved"]);
    expect(filled.filled).toBe(6); // five and the free one
    expect(filled.lines).toEqual([[0, 1, 2, 3, 4]]);
    expect(bingoSummary(filled)).toBe("6 of 25 squares · a bingo");
    expect(filled.squares[FREE_INDEX].def).toBeNull();
  });

  it("gives a square to the book finished first", () => {
    const filled = fillCard(
      card,
      [entry("later", { pageCount: 800 }, { day: "2026-09-01" }), entry("earlier", { pageCount: 900 }, { day: "2026-02-01" })],
      2026,
    );
    expect(filled.squares[0].entry?.book.id).toBe("earlier");
    expect(filled.squares[0].more).toBe(1);
    expect(filled.lines).toEqual([]);
  });

  it("counts a book finished twice once, and lets its re-read fill the re-read square", () => {
    const twice = [
      entry("again", { pageCount: 900 }, { day: "2026-02-01" }),
      entry("again", { pageCount: 900 }, { day: "2026-08-01", reread: true }),
    ];
    const longOnly = fillCard(card, twice, 2026);
    expect(longOnly.filled).toBe(2);
    const withReread = fillCard(["reread", ...card.filter((k) => k !== "reread")].slice(0, BINGO_PICKS), twice, 2026);
    expect(withReread.filled).toBe(2);
    expect(withReread.squares.filter((s) => s.entry?.book.id === "again")).toHaveLength(1);
  });

  it("is an empty card without books, and words it", () => {
    const filled = fillCard(card, [], 2026);
    expect(filled.filled).toBe(1);
    expect(bingoSummary(filled)).toBe("1 of 25 squares · no bingo yet");
    const cells = bingoCells(filled, (d) => d);
    expect(cells[FREE_INDEX]).toBeNull();
    expect(cells[0]).toMatchObject({ key: "long", label: "Over 500 pages", book: null });
  });
});
