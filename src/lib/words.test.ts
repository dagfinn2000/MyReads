import { describe, expect, it } from "vitest";
import { byWord, findWords, flashcardsText, shuffled, wordLetter, type LibraryWord } from "@/lib/words";

const word = (w: string, meaning: string | null = null, page: number | null = null, title = "Middlemarch"): LibraryWord => ({
  id: w,
  word: w,
  meaning,
  page,
  book: { id: "b1", title },
});

describe("words", () => {
  it("sorts like a dictionary and files each under its letter", () => {
    expect(byWord([word("zeal"), word("Ébauche"), word("apple"), word("Bather")]).map((w) => w.word)).toEqual([
      "apple",
      "Bather",
      "Ébauche",
      "zeal",
    ]);
    expect(wordLetter("ébauche")).toBe("E");
    expect(wordLetter("  quixotic")).toBe("Q");
    expect(wordLetter("'tis")).toBe("#");
    expect(wordLetter("1984")).toBe("#");
  });

  it("finds words by the word, its meaning or the book", () => {
    const words = [word("lugubrious", "looking sad"), word("ennui", "boredom", null, "Madame Bovary")];
    expect(findWords(words, "LUG").map((w) => w.word)).toEqual(["lugubrious"]);
    expect(findWords(words, "sad").map((w) => w.word)).toEqual(["lugubrious"]);
    expect(findWords(words, "bovary").map((w) => w.word)).toEqual(["ennui"]);
    expect(findWords(words, " ")).toHaveLength(2);
  });

  it("writes flashcards a tab apart, one a line, with where each came from", () => {
    expect(
      flashcardsText([
        word("lugubrious", "looking sad\tand dismal", 12),
        word("ennui", null, null, "Madame Bovary"),
        { id: "x", word: "lacuna\n", meaning: "a gap", page: 3 },
      ]),
    ).toBe("lugubrious\tlooking sad and dismal (Middlemarch, p. 12)\nennui\t(Madame Bovary)\nlacuna\ta gap (p. 3)\n");
  });

  it("shuffles every card once", () => {
    const deck = [1, 2, 3, 4, 5];
    let seed = 0.3;
    const random = () => (seed = (seed * 9301 + 0.49297) % 1);
    const out = shuffled(deck, random);
    expect([...out].sort()).toEqual(deck);
    expect(deck).toEqual([1, 2, 3, 4, 5]);
  });
});
