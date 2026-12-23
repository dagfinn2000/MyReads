import { describe, expect, it } from "vitest";
import { BookFormat, BookOwnership, ReadingStatus } from "@/lib/enums";
import {
  csvField,
  EXCLUSIVE_SHELVES,
  goodreadsCsvHeader,
  goodreadsCsvLine,
  goodreadsRow,
  GOODREADS_COLUMNS,
  isbnPair,
  lastFirst,
  privateNotes,
  reviewHtml,
  safeCell,
  shelfSlug,
  titleWithSeries,
  wholeStars,
  type ExportBook,
  type ExportPrefs,
} from "@/lib/csv-export";
import {
  csvBookToBackup,
  defaultStatusFor,
  parseCsv,
  readExport,
  sameBookKeys,
  type CsvImportOptions,
} from "@/lib/csv-import";
import type { CustomStatus } from "@/lib/statuses";

/** The whole file, as /api/export/goodreads writes it line by line. */
const goodreadsCsv = (books: readonly ExportBook[], prefs: ExportPrefs) =>
  goodreadsCsvHeader() + books.map((b) => goodreadsCsvLine(b, prefs)).join("");

/** A Goodreads export's header line, as its export writes it today. */
const GR_HEADER =
  "Book Id,Title,Author,Author l-f,Additional Authors,ISBN,ISBN13,My Rating,Average Rating,Publisher,Binding,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Bookshelves with positions,Exclusive Shelf,My Review,Spoiler,Private Notes,Read Count,Owned Copies";

const PAUSED: CustomStatus = { key: "p1", name: "Paused", base: ReadingStatus.READING, color: "amber" };
const PREFS: ExportPrefs = { customStatuses: [PAUSED], timeZone: "Europe/Oslo" };

function book(over: Partial<ExportBook> = {}): ExportBook {
  return {
    title: "The Way of Kings",
    authors: ["Brandon Sanderson"],
    isbn: "9780765326355",
    pageCount: 1007,
    publishedDate: "2010-08-31",
    format: BookFormat.PHYSICAL,
    ownership: BookOwnership.OWNED,
    seriesName: "The Stormlight Archive",
    seriesNumber: 1,
    status: ReadingStatus.READ,
    statusKey: null,
    rating: 10,
    review: "Loved it.\n\nThe <i>Bridge Four</i> chapters & Kaladin's arc.",
    dateFinished: new Date("2021-03-14T00:00:00.000Z"),
    timesRead: 2,
    createdAt: new Date("2021-01-02T10:00:00.000Z"),
    tags: ["epic fantasy"],
    shelves: [{ name: "Favourites" }],
    notes: [{ text: "Szeth's prologue", page: 1, chapter: "Prelude" }],
    reads: [{ dateFinished: new Date("2015-05-01T00:00:00.000Z") }],
    ...over,
  };
}

const OPTIONS: CsvImportOptions = { statuses: {}, shelvesAs: "shelves", unowned: BookOwnership.WISHLIST };
const ACCOUNT = { customStatuses: [PAUSED], customMoods: [], newBookFormat: BookFormat.EBOOK };

/** The file read back the way MyReads' import reads a Goodreads export. */
function reimport(books: ExportBook[], options = OPTIONS) {
  const read = readExport(goodreadsCsv(books, PREFS));
  return { ...read, backups: read.books.map((b) => csvBookToBackup(b, options, ACCOUNT)) };
}

describe("the Goodreads file", () => {
  it("has a Goodreads export's header, column for column", () => {
    expect(goodreadsCsv([], PREFS)).toBe(GR_HEADER + "\n");
    expect(GOODREADS_COLUMNS.join(",")).toBe(GR_HEADER);
  });

  it("writes a book as Goodreads does", () => {
    const [header, line] = parseCsv(goodreadsCsv([book()], PREFS));
    const row = Object.fromEntries(header.map((h, i) => [h, line[i]]));
    expect(row).toEqual({
      "Book Id": "",
      Title: "The Way of Kings (The Stormlight Archive, #1)",
      Author: "Brandon Sanderson",
      "Author l-f": "Sanderson, Brandon",
      "Additional Authors": "",
      ISBN: '="0765326353"',
      ISBN13: '="9780765326355"',
      "My Rating": "5",
      "Average Rating": "",
      Publisher: "",
      Binding: "Print",
      "Number of Pages": "1007",
      "Year Published": "2010",
      "Original Publication Year": "",
      "Date Read": "2021/03/14",
      "Date Added": "2021/01/02",
      Bookshelves: "favourites, epic-fantasy",
      "Bookshelves with positions": "",
      "Exclusive Shelf": "read",
      "My Review": "Loved it.<br/><br/>The &lt;i&gt;Bridge Four&lt;/i&gt; chapters &amp; Kaladin's arc.",
      Spoiler: "",
      "Private Notes": "Prelude, p. 1: Szeth's prologue",
      "Read Count": "2",
      "Owned Copies": "1",
    });
  });

  it("quotes a field only when it has to", () => {
    const text = goodreadsCsv([book({ title: 'Say "hi", world', review: "one\ntwo", tags: [], shelves: [] })], PREFS);
    expect(text).toContain(`"Say ""hi"", world (The Stormlight Archive, #1)"`);
    expect(text).toContain(`,"=""0765326353""",`);
    expect(text.split("\n")).toHaveLength(3); // header, one book, the last newline
  });

  it("fills in what StoryGraph needs in every row", () => {
    const bare = book({
      title: "Untitled notes",
      authors: [],
      isbn: null,
      rating: null,
      status: ReadingStatus.WANT_TO_READ,
      timesRead: 0,
      dateFinished: null,
      reads: [],
      review: null,
      notes: [],
      tags: [],
      shelves: [],
      seriesName: null,
      seriesNumber: null,
      pageCount: null,
      publishedDate: null,
    });
    const [header, line] = parseCsv(goodreadsCsv([bare], PREFS));
    const row = Object.fromEntries(header.map((h, i) => [h, line[i]]));
    for (const column of ["Title", "Author", "My Rating", "Date Added", "Exclusive Shelf", "Read Count"]) {
      expect(row[column], column).not.toBe("");
    }
    expect(row).toMatchObject({ Author: "Unknown", "My Rating": "0", "Read Count": "0", ISBN: '=""' });
  });
});

describe("goodreadsRow", () => {
  it("puts each status on the shelf both apps know", () => {
    for (const status of Object.values(ReadingStatus)) {
      const row = goodreadsRow(book({ status }), PREFS);
      expect(row["Exclusive Shelf"]).toBe(EXCLUSIVE_SHELVES[status]);
      expect(defaultStatusFor(row["Exclusive Shelf"])).toBe(status);
    }
    expect(EXCLUSIVE_SHELVES.DNF).toBe("did-not-finish");
  });

  it("keeps the reader's own status as a shelf", () => {
    const row = goodreadsRow(book({ status: ReadingStatus.READING, statusKey: "p1" }), PREFS);
    expect(row["Exclusive Shelf"]).toBe("currently-reading");
    expect(row.Bookshelves).toBe("paused, favourites, epic-fantasy");
    // A key that names no status, or one on another base, adds nothing.
    expect(goodreadsRow(book({ statusKey: "p1" }), PREFS).Bookshelves).toBe("favourites, epic-fantasy");
  });

  it("lists each shelf and tag once, and never a status shelf", () => {
    const row = goodreadsRow(
      book({ shelves: [{ name: "To-Read" }, { name: "Book Club" }], tags: ["book club", "read", "sci-fi"] }),
      PREFS,
    );
    expect(row.Bookshelves).toBe("book-club, sci-fi");
  });

  it("gives the day it was last read", () => {
    const reads = [
      { dateFinished: new Date("2019-06-01T00:00:00.000Z") },
      { dateFinished: null },
      { dateFinished: new Date("2023-02-10T00:00:00.000Z") },
    ];
    // Read now: its own finish day, whatever came before.
    expect(goodreadsRow(book({ reads }), PREFS)["Date Read"]).toBe("2021/03/14");
    // Read now with no day: none, rather than an older read's.
    expect(goodreadsRow(book({ reads, dateFinished: null }), PREFS)["Date Read"]).toBe("");
    // Being read again: the latest finished read.
    const again = goodreadsRow(book({ reads, status: ReadingStatus.READING, dateFinished: null }), PREFS);
    expect(again["Date Read"]).toBe("2023/02/10");
  });

  it("gives days as the reader's calendar has them", () => {
    // 23:30 UTC on New Year's Eve is already New Year's Day in Oslo.
    const late = book({ createdAt: new Date("2025-12-31T23:30:00.000Z"), dateFinished: new Date("2026-01-01T22:30:00.000Z") });
    expect(goodreadsRow(late, PREFS)["Date Added"]).toBe("2026/01/01");
    expect(goodreadsRow(late, PREFS)["Date Read"]).toBe("2026/01/01");
    expect(goodreadsRow(late, { customStatuses: [], timeZone: "America/New_York" })["Date Added"]).toBe("2025/12/31");
    // A typed day is that day everywhere.
    const typed = book({ dateFinished: new Date("2026-01-01T00:00:00.000Z") });
    expect(goodreadsRow(typed, { customStatuses: [], timeZone: "America/New_York" })["Date Read"]).toBe("2026/01/01");
  });

  it("counts a read book as read at least once", () => {
    expect(goodreadsRow(book({ timesRead: 0 }), PREFS)["Read Count"]).toBe("1");
    expect(goodreadsRow(book({ timesRead: 0, status: ReadingStatus.DNF }), PREFS)["Read Count"]).toBe("0");
    expect(goodreadsRow(book({ timesRead: 3, status: ReadingStatus.READING }), PREFS)["Read Count"]).toBe("3");
  });

  it("owns only the books that are owned", () => {
    for (const ownership of Object.values(BookOwnership)) {
      expect(goodreadsRow(book({ ownership }), PREFS)["Owned Copies"]).toBe(ownership === "OWNED" ? "1" : "0");
    }
  });

  it("names each format as Goodreads' bindings do", () => {
    expect(goodreadsRow(book({ format: BookFormat.EBOOK }), PREFS).Binding).toBe("ebook");
    expect(goodreadsRow(book({ format: BookFormat.AUDIOBOOK }), PREFS).Binding).toBe("Audiobook");
  });

  it("keeps a spreadsheet from running anything", () => {
    const row = goodreadsRow(
      book({ title: "=HYPERLINK(1)", authors: ["@me", "+x"], review: "-1+1", tags: ["=cmd"] }),
      PREFS,
    );
    expect(row.Title).toBe("'=HYPERLINK(1) (The Stormlight Archive, #1)");
    expect(row.Author).toBe("'@me");
    expect(row["Additional Authors"]).toBe("'+x");
    expect(row["My Review"]).toBe("'-1+1");
    expect(row.Bookshelves).toBe("favourites, =cmd");
    expect(goodreadsRow(book({ shelves: [], tags: ["=cmd"] }), PREFS).Bookshelves).toBe("'=cmd");
  });
});

describe("values", () => {
  it("rounds half stars up to whole ones", () => {
    expect([null, 0, 1, 2, 3, 6, 7, 9, 10].map(wholeStars)).toEqual([0, 0, 1, 1, 2, 3, 4, 5, 5]);
  });

  it("gives an ISBN in the forms it has", () => {
    expect(isbnPair("978-0-7653-2635-5")).toEqual({ isbn10: "0765326353", isbn13: "9780765326355" });
    expect(isbnPair("0765326353")).toEqual({ isbn10: "0765326353", isbn13: "9780765326355" });
    expect(isbnPair("9791032305690")).toEqual({ isbn10: "", isbn13: "9791032305690" });
    expect(isbnPair("B00ABC1234")).toEqual({ isbn10: "", isbn13: "" });
    expect(isbnPair(null)).toEqual({ isbn10: "", isbn13: "" });
  });

  it("puts a numbered series in the title", () => {
    expect(titleWithSeries({ title: "Dune", seriesName: "Dune", seriesNumber: 1 })).toBe("Dune (Dune, #1)");
    expect(titleWithSeries({ title: "Edgedancer", seriesName: "Stormlight", seriesNumber: 2.5 })).toBe(
      "Edgedancer (Stormlight, #2.5)",
    );
    expect(titleWithSeries({ title: "Mort", seriesName: "Discworld", seriesNumber: null })).toBe("Mort");
    expect(titleWithSeries({ title: "X", seriesName: "A (B)", seriesNumber: 1 })).toBe("X");
  });

  it("names shelves as Goodreads does", () => {
    expect(shelfSlug("Book Club")).toBe("book-club");
    expect(shelfSlug(" sci-fi ")).toBe("sci-fi");
    expect(shelfSlug("Read, then lent")).toBe("read-then-lent");
  });

  it("writes reviews as HTML and notes as text", () => {
    expect(reviewHtml("a < b && c\r\nnext")).toBe("a &lt; b &amp;&amp; c<br/>next");
    expect(
      privateNotes([
        { text: "First", page: null, chapter: null },
        { text: "Second", page: 12, chapter: null },
        { text: "  ", page: 3, chapter: "One" },
      ]),
    ).toBe("First\n\np. 12: Second");
  });

  it("guards and quotes cells", () => {
    expect(["=1", "+1", "-1", "@a", "\tx", "plain", "", "'quoted"].map(safeCell)).toEqual([
      "'=1",
      "'+1",
      "'-1",
      "'@a",
      "'\tx",
      "plain",
      "",
      "'quoted",
    ]);
    expect(csvField("a,b")).toBe('"a,b"');
    expect(csvField(' lead')).toBe('" lead"');
    expect(csvField("plain")).toBe("plain");
  });

  it("turns a name around", () => {
    expect(lastFirst("Brandon Sanderson")).toBe("Sanderson, Brandon");
    expect(lastFirst("Plato")).toBe("Plato");
    expect(lastFirst("Tolkien, J.R.R.")).toBe("Tolkien, J.R.R.");
  });
});

describe("MyReads' own import of the file", () => {
  it("reads it as a Goodreads export and gets the books back", () => {
    const books = [
      book(),
      book({
        title: "Project Hail Mary",
        authors: ["Andy Weir"],
        isbn: "9780593135204",
        status: ReadingStatus.READING,
        statusKey: "p1",
        rating: 7,
        review: null,
        dateFinished: null,
        timesRead: 0,
        reads: [],
        format: BookFormat.AUDIOBOOK,
        ownership: BookOwnership.BORROWED,
        seriesName: null,
        seriesNumber: null,
        tags: [],
        shelves: [],
        notes: [],
        createdAt: new Date("2024-11-20T00:00:00.000Z"),
      }),
      book({
        title: "Infinite Jest",
        authors: ["David Foster Wallace"],
        isbn: null,
        status: ReadingStatus.DNF,
        rating: null,
        review: "Too long, for now.",
        dateFinished: null,
        timesRead: 0,
        reads: [],
        seriesName: null,
        seriesNumber: null,
        tags: [],
        shelves: [{ name: "Doorstoppers" }],
        notes: [],
      }),
      book({
        title: "Good Omens",
        authors: ["Terry Pratchett", "Neil Gaiman"],
        isbn: "0060853980",
        status: ReadingStatus.WANT_TO_READ,
        rating: null,
        review: null,
        dateFinished: null,
        timesRead: 1,
        reads: [{ dateFinished: new Date("2018-10-31T00:00:00.000Z") }],
        format: BookFormat.EBOOK,
        seriesName: null,
        seriesNumber: null,
        notes: [],
      }),
    ];
    const { source, skipped, books: read, backups } = reimport(books);
    expect(source).toBe("goodreads");
    expect(skipped).toBe(0);

    expect(read[0]).toMatchObject({
      title: "The Way of Kings",
      authors: ["Brandon Sanderson"],
      isbn: "9780765326355",
      pageCount: 1007,
      published: "2010",
      format: BookFormat.PHYSICAL,
      owned: true,
      shelf: "read",
      rating: 10,
      review: "Loved it.\n\nThe <i>Bridge Four</i> chapters & Kaladin's arc.",
      notes: "Prelude, p. 1: Szeth's prologue",
      readCount: 2,
      added: "2021-01-02",
      seriesName: "The Stormlight Archive",
      seriesNumber: 1,
    });
    expect(backups[0]).toMatchObject({
      status: ReadingStatus.READ,
      dateFinished: "2021-03-14T00:00:00.000Z",
      timesRead: 2,
      shelves: ["Favourites", "Epic fantasy"],
    });

    // 3.5 stars goes out as 4; the reader's own status comes back as itself.
    expect(read[1]).toMatchObject({ rating: 8, format: BookFormat.AUDIOBOOK, owned: false, shelf: "currently-reading" });
    expect(backups[1]).toMatchObject({ status: ReadingStatus.READING, ownership: BookOwnership.WISHLIST, shelves: ["Paused"] });

    expect(backups[2]).toMatchObject({
      status: ReadingStatus.DNF,
      review: "Too long, for now.",
      isbn: null,
      shelves: ["Doorstoppers"],
    });

    // A book to read again keeps its past read.
    expect(read[3].authors).toEqual(["Terry Pratchett", "Neil Gaiman"]);
    expect(backups[3]).toMatchObject({
      status: ReadingStatus.WANT_TO_READ,
      format: BookFormat.EBOOK,
      reads: [{ dateStarted: null, dateFinished: "2018-10-31T00:00:00.000Z" }],
    });
  });

  it("finds every book already in the library, so importing it back adds none", () => {
    const books = [
      book(),
      book({ title: "Untitled", authors: [], isbn: null, seriesName: null, seriesNumber: null }),
      book({ title: "The Silmarillion", authors: ["Tolkien, J.R.R."], isbn: null, seriesName: null, seriesNumber: null }),
      book({ title: "=1+1", authors: ["-dash"], isbn: null, seriesName: "Odd", seriesNumber: 3 }),
    ];
    const { books: read } = reimport(books);
    read.forEach((r, i) => {
      const keys = new Set(sameBookKeys(books[i]));
      expect(sameBookKeys(r).some((k) => keys.has(k)), books[i].title).toBe(true);
    });
    expect(read[1].authors).toEqual([]);
    expect(read[2].authors).toEqual(["Tolkien, J.R.R."]);
    expect(read[3]).toMatchObject({ title: "=1+1", authors: ["-dash"], seriesName: "Odd", seriesNumber: 3 });
  });

  it("brings back a big library whole", () => {
    const many = Array.from({ length: 2000 }, (_, i) =>
      book({ title: `Book ${i}, "part" ${i}`, isbn: null, review: `Line one\nLine, two ${i}` }),
    );
    const { books: read } = reimport(many);
    expect(read).toHaveLength(2000);
    expect(read[1999]).toMatchObject({
      title: `Book 1999, "part" 1999`,
      review: "Line one\nLine, two 1999",
    });
  });
});
