import { describe, expect, it } from "vitest";
import type { ReadingStatus } from "@/lib/enums";
import {
  buildSeriesList,
  parseSeriesShow,
  placeFacts,
  seriesAnchor,
  seriesState,
  showSeries,
  type SeriesBook,
  type SeriesSlot,
} from "@/lib/series-list";

let n = 0;
function book(
  seriesName: string | null,
  seriesNumber: number | null,
  status: ReadingStatus = "WANT_TO_READ",
  over: Partial<SeriesBook> = {},
): SeriesBook {
  n++;
  return {
    id: `b${n}`,
    title: `Book ${n}`,
    authors: ["A. Writer"],
    coverUrl: null,
    seriesName,
    seriesNumber,
    status,
    timesRead: 0,
    dateFinished: status === "READ" ? new Date("2026-01-01T00:00:00Z") : null,
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    ...over,
  };
}

const slotLabel = (slot: SeriesSlot<SeriesBook>) =>
  slot.kind === "book"
    ? slot.book.seriesNumber
    : slot.from === slot.to
      ? `gap ${slot.from}`
      : `gap ${slot.from}-${slot.to}`;

describe("buildSeriesList", () => {
  it("groups by series name however it's spelled, in series order", () => {
    const list = buildSeriesList([
      book("The Expanse", 2, "READ"),
      book("the expanse ", 1, "READ"),
      book("The Expanse", null),
      book("The Expanse", 4),
      book(null, null),
      book("  ", 3),
    ]);
    expect(list).toHaveLength(1);
    const [s] = list;
    expect(s.name).toBe("The Expanse");
    expect(s.books.map((b) => b.seriesNumber)).toEqual([1, 2, 4, null]);
    expect(s.progress).toMatchObject({ total: 4, read: 2, missing: [3] });
    expect(s.next?.seriesNumber).toBe(4);
    expect(s.state).toBe("underway");
  });

  it("puts each gap in its place among the books", () => {
    const [s] = buildSeriesList([
      book("Discworld", 1),
      book("Discworld", 1.5),
      book("Discworld", 4),
      book("Discworld", 6),
    ]);
    expect(s.slots.map(slotLabel)).toEqual([1, 1.5, "gap 2", "gap 3", 4, "gap 5", 6]);
    expect(s.slots.filter((slot) => slot.kind === "book" && slot.next)).toHaveLength(1);
  });

  it("makes a long run of missing numbers one place", () => {
    const [byYear] = buildSeriesList([book("Annual", 2019, "READ"), book("Annual", 2021)]);
    expect(byYear.slots.map(slotLabel)).toEqual(["gap 1-2018", 2019, "gap 2020", 2021]);
    const [kept] = buildSeriesList([
      book("Pockets", 1),
      book("Pockets", 4),
      book("Pockets", 9),
    ]);
    expect(kept.slots.map(slotLabel)).toEqual([1, "gap 2", "gap 3", 4, "gap 5-8", 9]);
  });

  it("is finished when every number is read in some copy", () => {
    // Two editions of #1, one read: nothing is next, so nothing is left.
    const [s] = buildSeriesList([
      book("Editions", 1, "WANT_TO_READ", { title: "A" }),
      book("Editions", 1, "READ", { title: "B" }),
      book("Editions", 2, "READ"),
    ]);
    expect(s.next).toBeNull();
    expect(s.state).toBe("finished");
    // The read copy comes first.
    expect(s.books.map((b) => b.title)).toEqual(["B", "A", s.books[2].title]);
  });

  it("marks no next book while one is being read", () => {
    const [s] = buildSeriesList([
      book("Wolf Hall", 1, "READ"),
      book("Wolf Hall", 2),
      book("Wolf Hall", 3, "READING"),
    ]);
    expect(s.next?.seriesNumber).toBe(2);
    expect(s.slots.some((slot) => slot.kind === "book" && slot.next)).toBe(false);
  });

  it("names a series after most of its books, and lists first authors by count", () => {
    const [s] = buildSeriesList([
      book("Mistborn", 1, "READ", { authors: ["Brandon Sanderson"] }),
      book("mistborn", 2, "READ", { authors: ["Brandon Sanderson", "Isaac Stewart"] }),
      book("mistborn", 3, "WANT_TO_READ", { authors: ["Someone Else"] }),
    ]);
    expect(s.name).toBe("mistborn");
    expect(s.authors).toEqual(["Brandon Sanderson", "Someone Else"]);
  });
});

describe("seriesState", () => {
  it("is finished once every book is read or put down, gaps or not", () => {
    expect(seriesState([book("S", 1, "READ"), book("S", 3, "DNF")])).toBe("finished");
    expect(seriesState([book("S", 1, "READ"), book("S", null)])).toBe("underway");
    // Re-reading a finished series keeps it finished.
    expect(seriesState([book("S", 1, "READING", { timesRead: 1 })])).toBe("finished");
  });

  it("is under way once one is read or being read, else not started", () => {
    expect(seriesState([book("S", 1, "READING"), book("S", 2)])).toBe("underway");
    expect(seriesState([book("S", 1, "READ"), book("S", 2)])).toBe("underway");
    expect(seriesState([book("S", 1), book("S", 2)])).toBe("unstarted");
  });
});

describe("showSeries", () => {
  const list = buildSeriesList([
    book("Zeta", 1, "READ"),
    book("Zeta", 2),
    book("Alpha", 1, "READING", { updatedAt: new Date("2026-05-01T00:00:00Z") }),
    book("Beta", 1),
    book("Gamma", 1, "READ"),
  ]);

  it("shows series under way first, most recently read on top, then by name", () => {
    expect(showSeries(list, "all").map((s) => s.name)).toEqual(["Alpha", "Zeta", "Beta", "Gamma"]);
  });

  it("keeps to one kind on a tab", () => {
    expect(showSeries(list, "underway").map((s) => s.name)).toEqual(["Alpha", "Zeta"]);
    expect(showSeries(list, "unstarted").map((s) => s.name)).toEqual(["Beta"]);
    expect(showSeries(list, "finished").map((s) => s.name)).toEqual(["Gamma"]);
  });
});

describe("parseSeriesShow and seriesAnchor", () => {
  it("reads the tab, falling back to All", () => {
    expect(parseSeriesShow("finished")).toBe("finished");
    expect(parseSeriesShow(["unstarted", "x"])).toBe("unstarted");
    expect(parseSeriesShow("bogus")).toBe("all");
    expect(parseSeriesShow(undefined)).toBe("all");
  });

  it("makes the same anchor for any spelling the library groups together", () => {
    expect(seriesAnchor("The Expanse")).toMatch(/^series-the-expanse-[0-9a-z]+$/);
    expect(seriesAnchor(" the expanse ")).toBe(seriesAnchor("The Expanse"));
    expect(seriesAnchor("Mumin & Co.")).toMatch(/^series-mumin-co-[0-9a-z]+$/);
    expect(seriesAnchor("Ørnenes høst")).toMatch(/^series-ørnenes-høst-[0-9a-z]+$/);
  });

  it("never gives two series the same anchor", () => {
    expect(seriesAnchor("Dune")).not.toBe(seriesAnchor("Dune:"));
    expect(seriesAnchor("Mumin & Co.")).not.toBe(seriesAnchor("Mumin Co"));
    expect(seriesAnchor("★")).not.toBe(seriesAnchor("☆"));
    expect(seriesAnchor("★")).toMatch(/^series-[0-9a-z]+$/);
  });
});

describe("placeFacts", () => {
  const facts = (b: SeriesBook, next = false) => {
    const p = placeFacts({ kind: "book", book: b, next });
    return p.kind === "book" ? [p.state, p.tag] : null;
  };

  it("says how far each book is, and its tag", () => {
    expect(facts(book("S", 1, "READ"))).toEqual(["read", undefined]);
    expect(facts(book("S", 2, "DNF"))).toEqual(["stopped", undefined]);
    expect(facts(book("S", 3, "READING"))).toEqual(["reading", "reading"]);
    // A re-read keeps its tick and gets the tag as well.
    expect(facts(book("S", 3, "READING", { timesRead: 1 }))).toEqual(["read", "reading"]);
    expect(facts(book("S", 4), true)).toEqual(["waiting", "next"]);
    expect(facts(book("S", 5))).toEqual(["waiting", undefined]);
  });

  it("sends only what shows", () => {
    const b = book("S", 1.5, "READ", { authors: ["First", "Second"], coverUrl: "/api/covers/x.jpg" });
    expect(placeFacts({ kind: "book", book: b, next: false })).toEqual({
      kind: "book",
      id: b.id,
      title: b.title,
      author: "First",
      coverUrl: "/api/covers/x.jpg",
      number: 1.5,
      state: "read",
    });
    expect(placeFacts({ kind: "gap", from: 2, to: 5 })).toEqual({ kind: "gap", from: 2, to: 5 });
  });
});
