import { describe, expect, it } from "vitest";
import { BookFormat, BookOwnership, ReadingStatus } from "@/lib/enums";
import {
  CsvImportError,
  csvBookToBackup,
  decodeExport,
  defaultStatusFor,
  htmlToText,
  initialStatusChoice,
  mainTitle,
  parseCsv,
  prettyName,
  readDay,
  readExport,
  readIsbn,
  readPasses,
  readRating,
  reviewKeys,
  sameBookKeys,
  sameWork,
  splitSeries,
  type CsvBook,
  type CsvImportOptions,
} from "@/lib/csv-import";
import type { CustomStatus } from "@/lib/statuses";

const GR_HEADER =
  "Book Id,Title,Author,Author l-f,Additional Authors,ISBN,ISBN13,My Rating,Average Rating,Publisher,Binding,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Bookshelves with positions,Exclusive Shelf,My Review,Spoiler,Private Notes,Read Count,Owned Copies";

/** Goodreads rows as its export writes them. */
const GOODREADS = [
  GR_HEADER,
  `7235533,"The Way of Kings (The Stormlight Archive, #1)",Brandon Sanderson,"Sanderson, Brandon",,"=""0765326353""","=""9780765326355""",5,4.65,Tor Books,Hardcover,1007,2010,2010,2021/03/14,2021/01/02,"favorites, epic-fantasy","favorites (#3), epic-fantasy (#1)",read,"Loved it.<br/><br/>The <i>Bridge Four</i> chapters &amp; Kaladin's arc.",,Lent to Anna,2,1`,
  `18144590,The Martian,Andy Weir,"Weir, Andy",,"=""""","=""""",4,4.41,Crown,Kindle Edition,387,2014,2011,2022/08/30,2022/08/01,"sci-fi, book-club","sci-fi (#2), book-club (#1)",read,,,,1,0`,
  `13496,"A Game of Thrones (A Song of Ice and Fire, #1)",George R.R. Martin,"Martin, George R.R.",,"=""0553588486""","=""9780553588484""",0,4.44,Bantam,Mass Market Paperback,835,2005,1996,,2023/02/14,"to-read, dnf","to-read (#12), dnf (#1)",dnf,,,,0,1`,
  `2767052,"The Hunger Games (The Hunger Games, #1)",Suzanne Collins,"Collins, Suzanne",,"=""0439023483""","=""9780439023481""",0,4.34,Scholastic,Audible Audio,374,2008,2008,,2025/01/05,"to-read, book-club","to-read (#45), book-club (#2)",to-read,,,,0,0`,
  `124,"Good Omens",Terry Pratchett,"Pratchett, Terry",Neil Gaiman,"=""0060853980""","=""9780060853983""",5,4.25,William Morrow,Paperback,491,2006,1990,2018/10/31,2018/10/01,favorites,favorites (#1),read,,,,3,1`,
].join("\n");

const SG_HEADER =
  "Title,Authors,Contributors,ISBN/UID,Format,Read Status,Date Added,Last Date Read,Dates Read,Read Count,Moods,Pace,Character- or Plot-Driven?,Strong Character Development?,Loveable Characters?,Diverse Characters?,Flawed Characters?,Star Rating,Review,Content Warnings,Content Warning Description,Tags,Owned?";

const STORYGRAPH = [
  SG_HEADER,
  `Piranesi,Susanna Clarke,,9781635575637,hardcover,read,2021/02/01,2021/02/20,2021/02/10-2021/02/20,1,"mysterious, reflective, adventurous",medium,Plot,Yes,Yes,No,Yes,4.75,"A strange, lovely book.",,,"favourites, fantasy",Yes`,
  `The Left Hand of Darkness,Ursula K. Le Guin,,9780441478125,paperback,read,2019/01/01,2023/07/09,"2023/06/25-2023/07/09, 2019/03/01-2019/03/20",2,"reflective, challenging",slow,Character,Yes,Yes,Yes,Yes,4.25,,,,sci-fi,No`,
  `Babel,R.F. Kuang,,9780063021426,digital,currently-reading,2024/10/01,,2024/10/05-,0,"dark, emotional",medium,,,,,,,,,,,No`,
  `Infinite Jest,David Foster Wallace,,b8f0c2d1-uid,paperback,did-not-finish,2022/01/10,,2022/01/12-2022/02/03,0,challenging,slow,,,,,,,Too long for now.,,,,Yes`,
  `Klara and the Sun,Kazuo Ishiguro,,9780593318171,,paused,2023/05/05,,2023/05/06-,0,,,,,,,,,,,,,No`,
].join("\r\n");

const ACCOUNT = { customStatuses: [] as CustomStatus[], customMoods: [], newBookFormat: BookFormat.PHYSICAL };
const OPTIONS: CsvImportOptions = { statuses: {}, shelvesAs: "shelves", unowned: BookOwnership.WISHLIST };

describe("parseCsv", () => {
  it("reads quoted fields with commas, doubled quotes and line breaks", () => {
    expect(parseCsv('a,b,c\n1,"two, ""2""","three\nlines"\r\n4,,6\n')).toEqual([
      ["a", "b", "c"],
      ["1", 'two, "2"', "three\nlines"],
      ["4", "", "6"],
    ]);
  });

  it("skips a BOM and blank lines, and reads a file without a last line break", () => {
    expect(parseCsv("﻿a,b\n\n1,2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("reads Excel's semicolons when the header has them", () => {
    expect(parseCsv('Title;Author\n"Sult, a novel";Knut Hamsun')).toEqual([
      ["Title", "Author"],
      ["Sult, a novel", "Knut Hamsun"],
    ]);
  });
});

describe("values", () => {
  it("reads Goodreads' ISBNs and drops ones a spreadsheet broke", () => {
    expect(readIsbn('="9780765326355"')).toBe("9780765326355");
    expect(readIsbn("=\"\"")).toBeNull();
    expect(readIsbn("9.78077E+12")).toBeNull();
    expect(readIsbn("080442957X")).toBe("080442957X");
    expect(readIsbn("b8f0c2d1-uid")).toBeNull();
  });

  it("reads days in the apps' and Excel's forms, and refuses ones that aren't", () => {
    expect(readDay("2021/03/14")).toBe("2021-03-14");
    expect(readDay("2021-3-4")).toBe("2021-03-04");
    expect(readDay("14.03.2021")).toBe("2021-03-14");
    expect(readDay("2021/02/30")).toBeNull();
    expect(readDay("")).toBeNull();
    expect(readDay("1850/01/01")).toBeNull();
  });

  it("turns stars into half stars, the nearest one", () => {
    expect(readRating("5")).toBe(10);
    expect(readRating("0")).toBeNull();
    expect(readRating("4.75")).toBe(10);
    expect(readRating("4.25")).toBe(9);
    expect(readRating("3,5")).toBe(7);
    expect(readRating("0.25")).toBe(1);
    expect(readRating("")).toBeNull();
  });

  it("turns a review's HTML into plain text", () => {
    expect(htmlToText("Loved it.<br/><br/>The <i>Bridge Four</i> chapters &amp; more&#8230;")).toBe(
      "Loved it.\n\nThe Bridge Four chapters & more…",
    );
    expect(htmlToText("Plain, with 2 < 3 kept")).toBe("Plain, with 2 < 3 kept");
  });

  it("takes the series out of a Goodreads title", () => {
    expect(splitSeries("The Way of Kings (The Stormlight Archive, #1)")).toEqual({
      title: "The Way of Kings",
      seriesName: "The Stormlight Archive",
      seriesNumber: 1,
    });
    expect(splitSeries("Edgedancer (The Stormlight Archive, #2.5)").seriesNumber).toBe(2.5);
    expect(splitSeries("The Colour of Magic (Discworld #1)")).toMatchObject({ seriesName: "Discworld", seriesNumber: 1 });
    expect(splitSeries("The Complete Trilogy (Foo, #1-3)")).toEqual({
      title: "The Complete Trilogy",
      seriesName: "Foo",
      seriesNumber: null,
    });
    expect(splitSeries("Sapiens (A Brief History)")).toMatchObject({ title: "Sapiens (A Brief History)", seriesName: null });
  });

  it("reads every pair of StoryGraph dates, oldest first", () => {
    expect(readPasses("2023/06/25-2023/07/09, 2019/03/01-2019/03/20")).toEqual([
      { start: "2019-03-01", finish: "2019-03-20" },
      { start: "2023-06-25", finish: "2023-07-09" },
    ]);
    expect(readPasses("2024/10/05-")).toEqual([{ start: "2024-10-05", finish: null }]);
    expect(readPasses("-2024/10/05")).toEqual([{ start: null, finish: "2024-10-05" }]);
    expect(readPasses("")).toEqual([]);
  });

  it("names shelves the way MyReads does", () => {
    expect(prettyName("book-club")).toBe("Book club");
    expect(prettyName("sci-fi")).toBe("Sci-fi");
    expect(prettyName("non-fiction")).toBe("Non-fiction");
    expect(prettyName("favorites")).toBe("Favorites");
    expect(prettyName("owned_books")).toBe("Owned books");
    expect(prettyName("book club")).toBe("Book club");
  });

  it("knows the apps' statuses", () => {
    expect(defaultStatusFor("read")).toBe(ReadingStatus.READ);
    expect(defaultStatusFor("currently-reading")).toBe(ReadingStatus.READING);
    expect(defaultStatusFor("to-read")).toBe(ReadingStatus.WANT_TO_READ);
    expect(defaultStatusFor("did-not-finish")).toBe(ReadingStatus.DNF);
    expect(defaultStatusFor("dnf")).toBe(ReadingStatus.DNF);
    expect(defaultStatusFor("abandoned")).toBe(ReadingStatus.DNF);
    expect(defaultStatusFor("paused")).toBe(ReadingStatus.READING);
    expect(defaultStatusFor("wishlist")).toBe(ReadingStatus.WANT_TO_READ);
  });

  it("reads a file Excel saved in its old Windows encoding", () => {
    const bytes = new Uint8Array([0x53, 0xf8, 0x72]); // "Sør" in Windows-1252
    expect(decodeExport(bytes)).toBe("Sør");
    expect(decodeExport(new TextEncoder().encode("Sør"))).toBe("Sør");
  });
});

describe("readExport", () => {
  it("reads a Goodreads export", () => {
    const { source, books, skipped } = readExport(GOODREADS);
    expect(source).toBe("goodreads");
    expect(skipped).toBe(0);
    expect(books).toHaveLength(5);
    expect(books[0]).toEqual({
      title: "The Way of Kings",
      authors: ["Brandon Sanderson"],
      isbn: "9780765326355",
      pageCount: 1007,
      published: "2010",
      format: BookFormat.PHYSICAL,
      owned: true,
      shelf: "read",
      rating: 10,
      review: "Loved it.\n\nThe Bridge Four chapters & Kaladin's arc.",
      notes: "Lent to Anna",
      passes: [{ start: null, finish: "2021-03-14" }],
      readCount: 2,
      added: "2021-01-02",
      shelves: ["favorites", "epic-fantasy"],
      moods: [],
      recommendedBy: null,
      seriesName: "The Stormlight Archive",
      seriesNumber: 1,
    } satisfies CsvBook);
    expect(books[1]).toMatchObject({ isbn: null, format: BookFormat.EBOOK, owned: false, published: "2011" });
    expect(books[2]).toMatchObject({ shelf: "dnf", shelves: [], rating: null, passes: [] });
    expect(books[3]).toMatchObject({ shelf: "to-read", shelves: ["book-club"], format: BookFormat.AUDIOBOOK });
    expect(books[4]).toMatchObject({ authors: ["Terry Pratchett", "Neil Gaiman"], readCount: 3 });
  });

  it("reads who recommended a book from an older Goodreads export", () => {
    // Before 2020 the export had Recommended For and Recommended By columns
    // (and a few more) after Read Count.
    const header = GR_HEADER.replace(
      "Read Count,Owned Copies",
      "Read Count,Recommended For,Recommended By,Owned Copies,Original Purchase Date",
    );
    const { books } = readExport(
      [
        header,
        `1,Piranesi,Susanna Clarke,"Clarke, Susanna",,"=""""","=""""",5,4.3,,Hardcover,272,2020,2020,,2021/01/02,,,read,,,,1,, Anna  Berg ,1,`,
        `2,Circe,Madeline Miller,"Miller, Madeline",,"=""""","=""""",4,4.3,,Hardcover,393,2018,2018,,2021/01/02,,,read,,,,1,,,1,`,
      ].join("\n"),
    );
    expect(books.map((b) => b.recommendedBy)).toEqual(["Anna Berg", null]);
    expect(books[0].owned).toBe(true);
  });

  it("reads a StoryGraph export", () => {
    const { source, books } = readExport(STORYGRAPH);
    expect(source).toBe("storygraph");
    expect(books.map((b) => b.shelf)).toEqual(["read", "read", "currently-reading", "did-not-finish", "paused"]);
    expect(books[0]).toMatchObject({
      title: "Piranesi",
      isbn: "9781635575637",
      rating: 10,
      owned: true,
      moods: ["mysterious", "reflective", "adventurous"],
      shelves: ["favourites", "fantasy"],
      passes: [{ start: "2021-02-10", finish: "2021-02-20" }],
    });
    expect(books[1]).toMatchObject({ rating: 9, readCount: 2, owned: false });
    expect(books[1].passes).toHaveLength(2);
    expect(books[2]).toMatchObject({ format: BookFormat.EBOOK, passes: [{ start: "2024-10-05", finish: null }], readCount: 0 });
    expect(books[3]).toMatchObject({ isbn: null, review: "Too long for now." });
    expect(books[4].format).toBeNull();
  });

  it("says when a file is neither app's, or holds no books", () => {
    expect(() => readExport("name,email\nA,b@c")).toThrow(CsvImportError);
    expect(() => readExport(GR_HEADER)).toThrow("no books");
  });

  it("leaves out rows without a title", () => {
    const { books, skipped } = readExport(`${SG_HEADER}\n,Someone,,,,read\nDune,Frank Herbert,,,,read`);
    expect(books.map((b) => b.title)).toEqual(["Dune"]);
    expect(skipped).toBe(1);
  });
});

describe("csvBookToBackup", () => {
  const goodreads = readExport(GOODREADS).books;
  const storygraph = readExport(STORYGRAPH).books;

  it("keeps a re-read book's latest reading on the book and the rest as past reads", () => {
    const b = csvBookToBackup(goodreads[0], OPTIONS, ACCOUNT);
    expect(b).toMatchObject({
      title: "The Way of Kings",
      status: ReadingStatus.READ,
      statusKey: null,
      dateFinished: "2021-03-14T00:00:00.000Z",
      dateStarted: null,
      timesRead: 2,
      reads: [{ dateStarted: null, dateFinished: null }],
      ownership: BookOwnership.OWNED,
      shelves: ["Favorites", "Epic fantasy"],
      tags: [],
      notes: [{ text: "Lent to Anna" }],
      createdAt: "2021-01-02T00:00:00.000Z",
      seriesName: "The Stormlight Archive",
    });

    const sg = csvBookToBackup(storygraph[1], { ...OPTIONS, shelvesAs: "tags" }, ACCOUNT);
    expect(sg).toMatchObject({
      dateStarted: "2023-06-25T00:00:00.000Z",
      dateFinished: "2023-07-09T00:00:00.000Z",
      timesRead: 2,
      reads: [{ dateStarted: "2019-03-01T00:00:00.000Z", dateFinished: "2019-03-20T00:00:00.000Z" }],
      tags: ["sci-fi"],
      shelves: [],
      ownership: BookOwnership.WISHLIST,
    });
  });

  it("starts a book being read on its day, and keeps a put-down book's start", () => {
    expect(csvBookToBackup(storygraph[2], OPTIONS, ACCOUNT)).toMatchObject({
      status: ReadingStatus.READING,
      dateStarted: "2024-10-05T00:00:00.000Z",
      dateFinished: null,
      timesRead: 0,
      reads: [],
      format: BookFormat.EBOOK,
    });
    expect(csvBookToBackup(storygraph[3], OPTIONS, ACCOUNT)).toMatchObject({
      status: ReadingStatus.DNF,
      dateStarted: "2022-01-12T00:00:00.000Z",
      dateFinished: null,
      reads: [],
    });
  });

  it("uses the reader's usual format when the file has none", () => {
    expect(csvBookToBackup(storygraph[4], OPTIONS, { ...ACCOUNT, newBookFormat: BookFormat.EBOOK }).format).toBe(
      BookFormat.EBOOK,
    );
  });

  it("puts each shelf of the file on the status the reader chose, own ones too", () => {
    const paused: CustomStatus = { key: "p1", name: "Paused", base: ReadingStatus.READING, color: "amber" };
    const account = { ...ACCOUNT, customStatuses: [paused] };
    expect(initialStatusChoice("storygraph", "paused", account)).toBe("READING:p1");
    expect(initialStatusChoice("goodreads", "dnf", account)).toBe("DNF");
    const b = csvBookToBackup(storygraph[4], { ...OPTIONS, statuses: { paused: "READING:p1" } }, account);
    expect(b).toMatchObject({ status: ReadingStatus.READING, statusKey: "p1" });
    // A status that isn't the reader's falls back to the shelf's own.
    expect(csvBookToBackup(storygraph[4], { ...OPTIONS, statuses: { paused: "READING:zz" } }, account)).toMatchObject({
      status: ReadingStatus.READING,
      statusKey: null,
    });
    expect(csvBookToBackup(goodreads[0], { ...OPTIONS, statuses: { read: "WANT_TO_READ" } }, account)).toMatchObject({
      status: ReadingStatus.WANT_TO_READ,
      dateFinished: null,
      timesRead: 1,
      reads: [{ dateStarted: null, dateFinished: "2021-03-14T00:00:00.000Z" }],
    });
  });

  it("finds StoryGraph's moods among MyReads' own", () => {
    expect(csvBookToBackup(storygraph[0], OPTIONS, ACCOUNT).moods).toEqual(["mysterious", "thoughtful", "adventurous"]);
    const own = { ...ACCOUNT, customMoods: [{ key: "m1", name: "Dark", icon: "moon" as const, color: "indigo" as const }] };
    expect(csvBookToBackup(storygraph[2], OPTIONS, own).moods).toEqual(["dark", "emotional"]);
  });

  it("leaves the shelves out when asked", () => {
    expect(csvBookToBackup(goodreads[0], { ...OPTIONS, shelvesAs: "none" }, ACCOUNT)).toMatchObject({ shelves: [], tags: [] });
  });
});

describe("sameBookKeys", () => {
  it("matches an ISBN in either form, and a title with its first author whatever the punctuation", () => {
    const a = sameBookKeys({ title: "Harry Potter and the Philosopher’s Stone", authors: ["J.K. Rowling"], isbn: "0747532699" });
    const b = sameBookKeys({ title: "Harry Potter and the Philosopher's Stone", authors: ["J. K. Rowling"], isbn: null });
    const c = sameBookKeys({ title: "Something else", authors: [], isbn: "9780747532699" });
    expect(a.some((k) => b.includes(k))).toBe(true);
    expect(a.some((k) => c.includes(k))).toBe(true);
    expect(b.some((k) => c.includes(k))).toBe(false);
  });
});

describe("reviewKeys", () => {
  const same = (file: string, library: string, author = "J.R.R. Tolkien") =>
    reviewKeys({ title: file, authors: [author] }, "file").some((k) =>
      reviewKeys({ title: library, authors: [author] }, "library").includes(k),
    );
  it("takes a title with a subtitle for the library's book without one, either way round", () => {
    expect(same("The Hobbit, or There and Back Again", "The Hobbit")).toBe(true);
    expect(same("The Hobbit", "The Hobbit, or There and Back Again")).toBe(true);
    expect(same("Sapiens: A Brief History of Humankind", "Sapiens", "Yuval Noah Harari")).toBe(true);
    expect(same("Frankenstein; or, The Modern Prometheus", "Frankenstein", "Mary Shelley")).toBe(true);
    expect(same("The Hobbit", "The Hobbit")).toBe(true);
  });
  it("keeps apart two subtitles, another title, or another author", () => {
    expect(same("Mistborn: The Final Empire", "Mistborn: The Hero of Ages", "Brandon Sanderson")).toBe(false);
    expect(same("Dune Messiah", "Dune", "Frank Herbert")).toBe(false);
    expect(
      reviewKeys({ title: "The Hobbit: Illustrated", authors: ["Someone Else"] }, "file").some((k) =>
        reviewKeys({ title: "The Hobbit", authors: ["J.R.R. Tolkien"] }, "library").includes(k),
      ),
    ).toBe(false);
  });
  it("finds the main title before a subtitle", () => {
    expect(mainTitle("Good Omens: The Nice and Accurate Prophecies of Agnes Nutter, Witch")).toBe("Good Omens");
    expect(mainTitle("Catch-22")).toBeNull();
    expect(mainTitle("The Lion, the Witch and the Wardrobe")).toBeNull();
    expect(mainTitle("It: A Novel")).toBeNull();
  });
});

describe("sameWork", () => {
  const martian = { title: "The Martian", authors: ["Andy Weir"] };
  it("takes a row with the same title by the same author", () => {
    expect(sameWork({ title: "The martian", authors: ["Andy  Weir"] }, martian)).toBe(true);
    expect(sameWork({ title: "The Martian: A Novel", authors: ["Weir, Andy"] }, martian)).toBe(true);
    expect(sameWork({ title: "Sult", authors: ["Knut Hamsun"] }, { title: "Sult", authors: [] })).toBe(true);
  });
  it("refuses another book, or the same title by someone else", () => {
    expect(sameWork({ title: "The Martian Chronicles", authors: ["Ray Bradbury"] }, martian)).toBe(false);
    expect(sameWork({ title: "The Martian", authors: ["Someone Else"] }, martian)).toBe(false);
    expect(sameWork({ title: "The Martian", authors: [] }, martian)).toBe(false);
  });
});
