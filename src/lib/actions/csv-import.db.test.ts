import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { BookOwnership, ReadingStatus } from "@/lib/enums";
import { readExport } from "@/lib/csv-import";

/**
 * Import from Goodreads and StoryGraph against a real database: books land
 * with their readings, shelves and notes, books already here are left as
 * they are, only the signed-in reader's library is touched, Undo takes
 * the books and the shelves the import made away again, and the
 * catalogues fill in only what's missing, and only for the right book.
 */

let currentUserId: string | null = null;
vi.mock("@/auth", () => ({
  auth: async () => (currentUserId ? { user: { id: currentUserId } } : null),
  signOut: async () => {},
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: () => {} }));
// The cover download runs after the response; nothing to fetch here.
vi.mock("@/lib/cover-localize", () => ({ localizeCoverAfterResponse: () => {} }));
const searchBooks = vi.fn();
const getBookDetails = vi.fn();
vi.mock("@/lib/metadata", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/metadata")>()),
  searchBooks: (...args: unknown[]) => searchBooks(...args),
  getBookDetails: (...args: unknown[]) => getBookDetails(...args),
}));

const { csvImportLibrary, importCsvBooks, undoCsvImport, fillFromCatalogues } = await import(
  "@/lib/actions/csv-import"
);
const { CataloguesUnreachableError } = await import("@/lib/metadata");

const GOODREADS = [
  "Book Id,Title,Author,Author l-f,Additional Authors,ISBN,ISBN13,My Rating,Average Rating,Publisher,Binding,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Bookshelves with positions,Exclusive Shelf,My Review,Spoiler,Private Notes,Read Count,Owned Copies",
  `1,"The Way of Kings (The Stormlight Archive, #1)",Brandon Sanderson,,,"=""0765326353""","=""9780765326355""",5,4.6,Tor,Hardcover,1007,2010,2010,2021/03/14,2021/01/02,"favorites, epic-fantasy",,read,Loved it.<br/>Truly.,,Lent to Anna,2,1`,
  `2,The Martian,Andy Weir,,,"=""""","=""""",4,4.4,Crown,Kindle Edition,387,2014,2011,2022/08/30,2022/08/01,favorites,,read,,,,1,0`,
  `3,Dune,Frank Herbert,,,"=""0441172717""","=""9780441172719""",0,4.3,Ace,Paperback,604,1990,1965,,2020/01/01,,,to-read,,,,0,0`,
].join("\n");

const OPTIONS = { statuses: {}, shelvesAs: "shelves", unowned: BookOwnership.WISHLIST };

let userId: string;
let otherUserId: string;

beforeEach(async () => {
  const stamp = `${Date.now()}-${Math.random()}`;
  const [a, b] = await Promise.all([
    prisma.user.create({ data: { username: `csva-${stamp}`, passwordHash: "x" } }),
    prisma.user.create({ data: { username: `csvb-${stamp}`, passwordHash: "x" } }),
  ]);
  userId = a.id;
  otherUserId = b.id;
  currentUserId = userId;
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [userId, otherUserId] } } });
});

describe("importCsvBooks", () => {
  it("adds the file's books with their readings, shelves, notes and dates", async () => {
    const { books } = readExport(GOODREADS);
    const res = await importCsvBooks({ books, options: OPTIONS });
    if ("error" in res) throw new Error(res.error);
    expect(res.ids).toHaveLength(3);
    expect(res.skipped).toBe(0);

    const kings = await prisma.book.findFirstOrThrow({
      where: { userId, title: "The Way of Kings" },
      include: { reads: true, notes: true, shelves: true },
    });
    expect(kings).toMatchObject({
      seriesName: "The Stormlight Archive",
      seriesNumber: 1,
      isbn: "9780765326355",
      status: ReadingStatus.READ,
      rating: 10,
      review: "Loved it.\nTruly.",
      ownership: BookOwnership.OWNED,
      timesRead: 2,
      pageCount: 1007,
      publishedDate: "2010",
    });
    expect(kings.dateFinished?.toISOString()).toBe("2021-03-14T00:00:00.000Z");
    expect(kings.createdAt.toISOString()).toBe("2021-01-02T00:00:00.000Z");
    expect(kings.reads).toHaveLength(1);
    expect(kings.notes.map((n) => n.text)).toEqual(["Lent to Anna"]);
    expect(kings.shelves.map((s) => s.name).sort()).toEqual(["Epic fantasy", "Favorites"]);
    expect(kings.searchText).toContain("stormlight");

    const martian = await prisma.book.findFirstOrThrow({ where: { userId, title: "The Martian" } });
    expect(martian).toMatchObject({ ownership: BookOwnership.WISHLIST, format: "EBOOK", isbn: null });
    const dune = await prisma.book.findFirstOrThrow({ where: { userId, title: "Dune" } });
    expect(dune).toMatchObject({ status: ReadingStatus.WANT_TO_READ, timesRead: 0, dateFinished: null });

    // Only one Favorites shelf, holding both books.
    const shelves = await prisma.shelf.findMany({ where: { userId }, include: { _count: { select: { books: true } } } });
    expect(shelves.find((s) => s.name === "Favorites")?._count.books).toBe(2);
    expect(await prisma.book.count({ where: { userId: otherUserId } })).toBe(0);
  });

  it("leaves books already here as they are, by ISBN in either form or by title and author", async () => {
    await prisma.book.create({
      data: { userId, title: "Dune", authors: ["Frank Herbert"], isbn: "0441172717", rating: 6, searchText: "dune" },
    });
    await prisma.book.create({
      data: { userId, title: "The Martian", authors: ["Andy Weir"], searchText: "the martian" },
    });
    const library = await csvImportLibrary();
    expect(library.keys).toContain("i:9780441172719");

    const res = await importCsvBooks({ books: readExport(GOODREADS).books, options: OPTIONS });
    if ("error" in res) throw new Error(res.error);
    expect(res.ids).toHaveLength(1);
    expect(res.skipped).toBe(2);
    expect((await prisma.book.findFirstOrThrow({ where: { userId, title: "Dune" } })).rating).toBe(6);

    // The same file again adds nothing.
    const again = await importCsvBooks({ books: readExport(GOODREADS).books, options: OPTIONS });
    expect(again).toMatchObject({ ids: [], skipped: 3 });
  });

  it("refuses what isn't a batch of books", async () => {
    expect(await importCsvBooks({ books: [{ title: "" }], options: OPTIONS })).toEqual({
      error: "Those books couldn’t be read.",
    });
    expect(await importCsvBooks({ books: readExport(GOODREADS).books, options: { ...OPTIONS, unowned: "MINE" } })).toEqual({
      error: "Those books couldn’t be read.",
    });
  });
});

describe("undoCsvImport", () => {
  it("moves the import's books to Recently deleted and takes away the shelves it made", async () => {
    const kept = await prisma.shelf.create({ data: { userId, name: "Favorites" } });
    const res = await importCsvBooks({ books: readExport(GOODREADS).books, options: OPTIONS });
    if ("error" in res) throw new Error(res.error);
    // Another reader's book can't be undone from here.
    const theirs = await prisma.book.create({ data: { userId: otherUserId, title: "Theirs", searchText: "theirs" } });

    const undone = await undoCsvImport({ ids: [...res.ids, theirs.id], shelves: ["Epic fantasy"] });
    expect(undone).toEqual({ count: 3 });
    expect(await prisma.book.count({ where: { userId } })).toBe(0);
    expect(await prisma.deletedBook.count({ where: { userId } })).toBe(3);
    expect(await prisma.book.count({ where: { id: theirs.id } })).toBe(1);
    // The shelf the reader had stays; the one the import made goes.
    expect((await prisma.shelf.findMany({ where: { userId } })).map((s) => s.id)).toEqual([kept.id]);
  });
});

describe("fillFromCatalogues", () => {
  const row = (over: Record<string, unknown> = {}) => ({
    title: "The Martian",
    authors: ["Andy Weir"],
    isbn: "9780553418026",
    coverUrl: "https://covers.openlibrary.org/b/id/1-L.jpg",
    description: null,
    pageCount: 369,
    publishedDate: "2011",
    tags: [],
    openLibraryId: "OL17091839W",
    source: "openlibrary" as const,
    ...over,
  });

  beforeEach(() => {
    searchBooks.mockReset().mockResolvedValue([]);
    getBookDetails.mockReset().mockResolvedValue({
      description: "Stranded on Mars.",
      pageCount: 384,
      tags: ["science fiction"],
      coverUrl: null,
      openLibraryId: "OL17091839W",
    });
  });

  it("fills in a book found by its ISBN, only where it's empty", async () => {
    const book = await prisma.book.create({
      data: { userId, title: "The Martian", authors: ["Andy Weir"], isbn: "0553418025", pageCount: 400, searchText: "x" },
    });
    searchBooks.mockResolvedValue([row({ isbn: "9780000000002" }), row()]);
    expect(await fillFromCatalogues(book.id)).toEqual({ kind: "filled", cover: true });
    expect(searchBooks).toHaveBeenCalledWith("0553418025", expect.anything());
    const after = await prisma.book.findUniqueOrThrow({ where: { id: book.id } });
    expect(after).toMatchObject({
      coverUrl: "https://covers.openlibrary.org/b/id/1-L.jpg",
      pageCount: 400,
      description: "Stranded on Mars.",
      publishedDate: "2011",
      openLibraryId: "OL17091839W",
      isbn: "0553418025",
      tags: ["science fiction"],
    });
    // Nothing left to find: no lookup at all.
    searchBooks.mockClear();
    expect(await fillFromCatalogues(book.id)).toEqual({ kind: "nothing" });
    expect(searchBooks).not.toHaveBeenCalled();
  });

  it("finds a book without an ISBN by title and author, and never takes another book's", async () => {
    const book = await prisma.book.create({
      data: { userId, title: "The Martian", authors: ["Andy Weir"], searchText: "x" },
    });
    searchBooks.mockResolvedValue([row({ title: "The Martian Chronicles", authors: ["Ray Bradbury"] })]);
    expect(await fillFromCatalogues(book.id)).toEqual({ kind: "nothing" });
    expect(getBookDetails).not.toHaveBeenCalled();

    searchBooks.mockResolvedValue([row({ title: "The Martian Chronicles", authors: ["Ray Bradbury"] }), row()]);
    expect(await fillFromCatalogues(book.id)).toEqual({ kind: "filled", cover: true });
    expect(searchBooks).toHaveBeenLastCalledWith("The Martian Andy Weir", expect.anything());
    const after = await prisma.book.findUniqueOrThrow({ where: { id: book.id } });
    // The row's ISBN may be any edition's: it isn't taken.
    expect(after).toMatchObject({ isbn: null, pageCount: 384, coverUrl: "https://covers.openlibrary.org/b/id/1-L.jpg" });
  });

  it("leaves another reader's book alone", async () => {
    const theirs = await prisma.book.create({
      data: { userId: otherUserId, title: "The Martian", authors: ["Andy Weir"], isbn: "9780553418026", searchText: "x" },
    });
    searchBooks.mockResolvedValue([row()]);
    expect(await fillFromCatalogues(theirs.id)).toEqual({ kind: "nothing" });
    expect((await prisma.book.findUniqueOrThrow({ where: { id: theirs.id } })).coverUrl).toBeNull();
    expect(await fillFromCatalogues({ not: "" })).toEqual({ kind: "error", message: "Book not found" });
  });

  it("says when the catalogues can't be reached, and pauses when the budget is spent", async () => {
    const book = await prisma.book.create({
      data: { userId, title: "The Martian", authors: ["Andy Weir"], isbn: "9780553418026", searchText: "x" },
    });
    searchBooks.mockRejectedValue(new CataloguesUnreachableError());
    expect(await fillFromCatalogues(book.id)).toEqual({ kind: "error", message: "Couldn’t reach the book catalogues." });

    searchBooks.mockResolvedValue([]);
    getBookDetails.mockResolvedValue({ description: null, pageCount: null, tags: [], coverUrl: null });
    let last;
    for (let i = 0; i < 40; i++) {
      last = await fillFromCatalogues(book.id);
      if (last.kind === "paused") break;
    }
    expect(last).toMatchObject({ kind: "paused" });
  });
});
