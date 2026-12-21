import { describe, expect, it } from "vitest";
import { ReadingStatus } from "@/lib/enums";
import {
  carriedOver,
  findPeople,
  inBookOrder,
  nameKey,
  revealedUpTo,
  splitAtPage,
  type Character,
  type EarlierBook,
} from "@/lib/whos-who";

const person = (name: string, page: number | null = null, note: string | null = null): Character => ({
  id: name,
  name,
  note,
  page,
});

describe("revealedUpTo", () => {
  it("hides nobody in a book read before", () => {
    expect(revealedUpTo({ status: ReadingStatus.READ, currentPage: null, timesRead: 1 })).toBeNull();
    // Read again: they know who comes.
    expect(revealedUpTo({ status: ReadingStatus.READING, currentPage: 40, timesRead: 1 })).toBeNull();
  });

  it("shows up to the page on a first read, or a book put down", () => {
    expect(revealedUpTo({ status: ReadingStatus.READING, currentPage: 120, timesRead: 0 })).toBe(120);
    expect(revealedUpTo({ status: ReadingStatus.DNF, currentPage: 80, timesRead: 0 })).toBe(80);
    expect(revealedUpTo({ status: ReadingStatus.READING, currentPage: null, timesRead: 0 })).toBe(0);
  });

  it("shows only people with no page in a book not started", () => {
    expect(revealedUpTo({ status: ReadingStatus.WANT_TO_READ, currentPage: null, timesRead: 0 })).toBe(0);
  });
});

describe("splitAtPage", () => {
  const people = [person("Denna", 150), person("Kvothe"), person("Abenthy", 20), person("Bast", 1), person("auri", 150)];

  it("puts people with no page first, then by page, then A to Z", () => {
    expect(inBookOrder(people).map((c) => c.name)).toEqual(["Kvothe", "Bast", "Abenthy", "auri", "Denna"]);
  });

  it("hides people further on than the reader", () => {
    const { shown, later } = splitAtPage(people, 100);
    expect(shown.map((c) => c.name)).toEqual(["Kvothe", "Bast", "Abenthy"]);
    expect(later.map((c) => c.name)).toEqual(["auri", "Denna"]);
    // On the very page they come in, they show.
    expect(splitAtPage(people, 150).later).toEqual([]);
    expect(splitAtPage(people, null).shown).toHaveLength(5);
  });
});

describe("finding people", () => {
  it("matches names and who they are, case and accents aside", () => {
    const people = [person("Éowyn", 10, "shieldmaiden of Rohan"), person("Faramir", 30, "Boromir’s brother")];
    expect(nameKey("  ÉOWYN ")).toBe("eowyn");
    expect(findPeople(people, "eow").map((c) => c.name)).toEqual(["Éowyn"]);
    expect(findPeople(people, "brother").map((c) => c.name)).toEqual(["Faramir"]);
    expect(findPeople(people, "  ")).toHaveLength(2);
  });
});

describe("carriedOver", () => {
  const book = (n: number, characters: Character[], place: Partial<EarlierBook> = {}): EarlierBook => ({
    id: `b${n}`,
    title: `Book ${n}`,
    seriesNumber: n,
    status: ReadingStatus.READ,
    currentPage: null,
    timesRead: 1,
    characters,
    ...place,
  });

  it("lists earlier books' people, earliest book first, the latest description winning", () => {
    const result = carriedOver(
      [
        book(2, [person("Sam", 5, "gardener, now mayor"), person("Rosie", 9)]),
        book(1, [person("Sam", 3, "gardener"), person("Gandalf", 1), person("Frodo", 1)]),
      ],
      [person("Frodo", 2)],
    );
    expect(result.map((r) => [r.book.title, r.characters.map((c) => c.name)])).toEqual([
      ["Book 1", ["Gandalf"]],
      ["Book 2", ["Sam", "Rosie"]],
    ]);
    expect(result[1].characters[0].note).toBe("gardener, now mayor");
  });

  it("keeps an earlier book's own spoilers hidden", () => {
    const result = carriedOver(
      [book(1, [person("Early", 10), person("Late", 300)], { status: ReadingStatus.DNF, timesRead: 0, currentPage: 50 })],
      [],
    );
    expect(result[0].characters.map((c) => c.name)).toEqual(["Early"]);
    expect(carriedOver([book(1, [person("Late", 300)], { status: ReadingStatus.DNF, timesRead: 0, currentPage: 50 })], [])).toEqual([]);
  });
});
