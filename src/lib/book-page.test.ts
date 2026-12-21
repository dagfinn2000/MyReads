import { describe, expect, it } from "vitest";
import { arrangeBookCards, descriptionMayOverflow, dropCap, takesDropCap } from "@/lib/book-page";
import { DEFAULT_PREFERENCES, type BookPageCard } from "@/lib/preferences";

const prefs = (
  bookPageCards: BookPageCard[] = DEFAULT_PREFERENCES.bookPageCards,
  hiddenBookPageCards: BookPageCard[] = [],
) => ({ bookPageCards, hiddenBookPageCards });

describe("arrangeBookCards", () => {
  it("shows every card in today's order by default", () => {
    expect(arrangeBookCards(prefs(), {})).toEqual([
      { key: "shelves", forced: false },
      { key: "reading", forced: false },
      { key: "history", forced: false },
      { key: "lending", forced: false },
      { key: "quotes", forced: false },
      { key: "characters", forced: false },
      { key: "words", forced: false },
      { key: "similar", forced: false },
    ]);
  });

  it("follows the reader's order", () => {
    const order: BookPageCard[] = ["reading", "similar", "words", "characters", "quotes", "shelves", "lending", "history"];
    expect(arrangeBookCards(prefs(order), {}).map((c) => c.key)).toEqual(order);
  });

  it("places a card the stored order leaves out, after the listed ones", () => {
    expect(arrangeBookCards(prefs(["quotes", "reading"]), {}).map((c) => c.key)).toEqual([
      "quotes",
      "reading",
      "shelves",
      "history",
      "lending",
      "characters",
      "words",
      "similar",
    ]);
  });

  it("leaves out hidden cards with nothing in them", () => {
    const arranged = arrangeBookCards(prefs(undefined, ["lending", "quotes"]), {
      lending: false,
    });
    expect(arranged.map((c) => c.key)).toEqual(["shelves", "reading", "history", "characters", "words", "similar"]);
  });

  it("keeps a hidden Lending card with an open loan, in its place", () => {
    const order: BookPageCard[] = ["reading", "lending", "shelves", "history", "quotes"];
    const arranged = arrangeBookCards(prefs(order, ["lending"]), { lending: true });
    expect(arranged).toEqual([
      { key: "reading", forced: false },
      { key: "lending", forced: true },
      { key: "shelves", forced: false },
      { key: "history", forced: false },
      { key: "quotes", forced: false },
      { key: "characters", forced: false },
      { key: "words", forced: false },
      { key: "similar", forced: false },
    ]);
  });

  it("keeps hidden Quotes, Read history and My reading that have content", () => {
    const arranged = arrangeBookCards(
      prefs(undefined, ["reading", "history", "quotes", "lending", "shelves", "characters", "words", "similar"]),
      { reading: true, history: true, quotes: true, lending: false, characters: true, words: true },
    );
    expect(arranged).toEqual([
      { key: "reading", forced: true },
      { key: "history", forced: true },
      { key: "quotes", forced: true },
      { key: "characters", forced: true },
      { key: "words", forced: true },
    ]);
  });

  it("never forces the Shelves card, or More like this", () => {
    const arranged = arrangeBookCards(prefs(undefined, ["shelves", "similar"]), {
      shelves: true,
      similar: true,
    });
    expect(arranged.map((c) => c.key)).not.toContain("shelves");
    expect(arranged.map((c) => c.key)).not.toContain("similar");
  });

  it("can leave the page with no cards at all", () => {
    expect(arrangeBookCards(prefs(undefined, [...DEFAULT_PREFERENCES.bookPageCards]), {})).toEqual(
      [],
    );
  });
});

describe("descriptionMayOverflow", () => {
  it("is false for a short description", () => {
    expect(descriptionMayOverflow("A short book about a long walk.")).toBe(false);
    expect(descriptionMayOverflow("x".repeat(300))).toBe(false);
  });

  it("is true past 300 characters", () => {
    expect(descriptionMayOverflow("x".repeat(301))).toBe(true);
  });

  it("is true for more than four lines", () => {
    expect(descriptionMayOverflow("a\nb\nc\nd")).toBe(false);
    expect(descriptionMayOverflow("a\nb\nc\nd\ne")).toBe(true);
  });
});

describe("takesDropCap", () => {
  const long =
    "Piranesi lives in the House, a world of endless halls lined with marble statues, " +
    "where the tides sweep up the staircases and the clouds drift through the upper rooms, " +
    "and he writes down everything he finds.";

  it("takes one when the first paragraph is long and starts with a letter", () => {
    expect(takesDropCap(long)).toBe(true);
    expect(takesDropCap(`  ${long}\n\nMore.`)).toBe(true);
    expect(takesDropCap(`Ærø ${long}`)).toBe(true);
  });

  it("skips a short first paragraph, even with more after it", () => {
    expect(takesDropCap("A young wizard learns a true name.")).toBe(false);
    expect(takesDropCap(`A short opening.\n\n${long}`)).toBe(false);
  });

  it("skips one that starts with a quote mark or a number", () => {
    expect(takesDropCap(`"${long}"`)).toBe(false);
    expect(takesDropCap(`“${long}”`)).toBe(false);
    expect(takesDropCap(`1984 ${long}`)).toBe(false);
  });
});

describe("dropCap", () => {
  const long = (start: string) => start + " " + "word ".repeat(60);

  it("has no pigment for a description without a drop cap", () => {
    expect(dropCap("Short.")).toBeUndefined();
    expect(dropCap(long("“Quoted"))).toBeUndefined();
  });

  it("paints each letter in one of the three colours, the same every time", () => {
    const seen = new Set<string>();
    for (const letter of "ABCDEFGHIJKLMNOPQRSTUVWXYZÆØÅ") {
      const pigment = dropCap(long(letter + "nd so"));
      expect(["blue", "red", "green"]).toContain(pigment);
      expect(dropCap(long(letter + "lso"))).toBe(pigment);
      seen.add(pigment!);
    }
    expect(seen.size).toBe(3);
    // An accented letter takes its plain letter's colour.
    expect(dropCap(long("Émile"))).toBe(dropCap(long("Emile")));
  });
});
