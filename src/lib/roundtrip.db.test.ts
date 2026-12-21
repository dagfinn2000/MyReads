import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { prisma } from "@/lib/prisma";
import { BookOwnership, ReadingStatus } from "@/lib/enums";

/**
 * Export a library, restore it into an empty account, and check that what
 * comes out the far end is the library that went in.
 *
 * This is the test the project most needed. Backup and restore are the only
 * features whose failure loses data you cannot get back, and the two halves
 * are written independently — an export field the import doesn't read, or a
 * shape change on one side, would go unnoticed until someone actually needed
 * their backup.
 */

let sourceUserId: string;
let targetUserId: string;

vi.mock("@/auth", () => ({
  auth: async () => ({ user: { id: process.env.__ROUNDTRIP_USER, name: "src" } }),
  signOut: async () => {},
}));

const { GET: exportRoute } = await import("@/app/api/export/route");
const { importLibrary } = await import("@/lib/import");

beforeEach(async () => {
  const stamp = `${Date.now()}-${Math.random()}`;
  const [a, b] = await Promise.all([
    prisma.user.create({ data: { username: `src-${stamp}`, passwordHash: "x" } }),
    prisma.user.create({ data: { username: `dst-${stamp}`, passwordHash: "x" } }),
  ]);
  sourceUserId = a.id;
  targetUserId = b.id;
  process.env.__ROUNDTRIP_USER = sourceUserId;
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [sourceUserId, targetUserId] } } });
  delete process.env.__ROUNDTRIP_USER;
});

/** Runs the real export route and returns the parsed library.json. */
async function exportLibrary() {
  const res = await exportRoute(new Request("http://localhost/api/export"));
  expect(res.status).toBe(200);
  const zip = await JSZip.loadAsync(new Uint8Array(await res.arrayBuffer()));
  const file = zip.file("library.json");
  expect(file).not.toBeNull();
  return JSON.parse(await file!.async("text"));
}

describe("export -> import round trip", () => {
  it("restores a full library into an empty account unchanged", async () => {
    const shelf = await prisma.shelf.create({
      data: { userId: sourceUserId, name: "Sanderson" },
    });
    await prisma.readingGoal.create({
      data: { userId: sourceUserId, year: 2026, target: 24 },
    });

    await prisma.book.create({
      data: {
        userId: sourceUserId,
        title: "The Final Empire",
        authors: ["Brandon Sanderson"],
        isbn: "9780765311788",
        description: "Ash falls from the sky.",
        pageCount: 541,
        lengthMinutes: 1475,
        publishedDate: "2006",
        tags: ["fantasy", "epic"],
        format: "PHYSICAL",
        ownership: BookOwnership.OWNED,
        seriesName: "Mistborn",
        seriesNumber: 1,
        status: ReadingStatus.READ,
        rating: 9,
        plotRating: 10,
        charactersRating: 7,
        review: "Superb.",
        dateStarted: new Date("2026-01-01T00:00:00.000Z"),
        dateFinished: new Date("2026-01-20T00:00:00.000Z"),
        timesRead: 2,
        searchText: "the final empire brandon sanderson mistborn",
        shelves: { connect: { id: shelf.id } },
        quotes: {
          create: [{ text: "There's always another secret.", page: 500, chapter: "38", note: "!" }],
        },
        notes: {
          create: [
            {
              text: "Kelsier knows more than he says.",
              page: 120,
              chapter: "Chapter 9",
              createdAt: new Date("2026-01-05T20:00:00.000Z"),
              updatedAt: new Date("2026-01-06T08:00:00.000Z"),
            },
            { text: "Reread the epigraphs.", createdAt: new Date("2026-01-20T21:00:00.000Z") },
          ],
        },
        characters: {
          create: [
            { name: "Vin", note: "street urchin", page: 1, createdAt: new Date("2026-01-02T00:00:00.000Z") },
            { name: "Kelsier", createdAt: new Date("2026-01-03T00:00:00.000Z") },
          ],
        },
        words: { create: [{ word: "allomancy", meaning: "burning metals", page: 40 }] },
        reads: {
          create: [
            { dateFinished: new Date("2019-06-01T00:00:00.000Z"), rating: 8, note: "Read aloud" },
          ],
        },
        progress: {
          create: [
            { page: 0, date: new Date("2026-01-01T09:00:00.000Z") },
            { page: 250, date: new Date("2026-01-10T09:00:00.000Z"), minutes: 95 },
          ],
        },
        loans: {
          create: [
            {
              borrower: "Kari",
              lentAt: new Date("2026-02-01T00:00:00.000Z"),
              returnedAt: new Date("2026-02-20T00:00:00.000Z"),
            },
            {
              borrower: "Ola",
              lentAt: new Date("2026-03-01T00:00:00.000Z"),
              dueAt: new Date("2026-04-01T00:00:00.000Z"),
            },
          ],
        },
      },
    });

    const payload = await exportLibrary();
    expect(payload.format).toBe("myreads-export");
    expect(payload.books).toHaveLength(1);

    const summary = await importLibrary(targetUserId, payload);
    expect(summary).toMatchObject({
      booksCreated: 1,
      booksSkipped: 0,
      booksInvalid: 0,
      shelvesCreated: 1,
      quotesRestored: 1,
      notesRestored: 2,
      readsRestored: 1,
      progressRestored: 2,
      loansRestored: 2,
      goalsRestored: 1,
    });

    const restored = await prisma.book.findFirstOrThrow({
      where: { userId: targetUserId },
      include: {
        shelves: true,
        quotes: true,
        notes: { orderBy: { createdAt: "asc" } },
        characters: { orderBy: { createdAt: "asc" } },
        words: true,
        reads: true,
        progress: true,
        loans: true,
      },
    });

    // Bibliographic data
    expect(restored.title).toBe("The Final Empire");
    expect(restored.authors).toEqual(["Brandon Sanderson"]);
    expect(restored.isbn).toBe("9780765311788");
    expect(restored.description).toBe("Ash falls from the sky.");
    expect(restored.pageCount).toBe(541);
    expect(restored.lengthMinutes).toBe(1475);
    expect(restored.publishedDate).toBe("2006");
    expect([...restored.tags].sort()).toEqual(["epic", "fantasy"]);
    expect(restored.seriesName).toBe("Mistborn");
    expect(restored.seriesNumber).toBe(1);
    expect(restored.ownership).toBe(BookOwnership.OWNED);

    // Personal reading data
    expect(restored.status).toBe(ReadingStatus.READ);
    expect(restored.rating).toBe(9);
    expect([restored.plotRating, restored.charactersRating, restored.writingRating]).toEqual([
      10,
      7,
      null,
    ]);
    expect(restored.review).toBe("Superb.");
    // Rebuilt, so review search finds a restored review.
    expect(restored.reviewSearchText).toBe("superb.");
    expect(restored.dateFinished?.toISOString()).toBe("2026-01-20T00:00:00.000Z");
    expect(restored.timesRead).toBe(2);

    // Relations
    expect(restored.shelves.map((s) => s.name)).toEqual(["Sanderson"]);
    expect(restored.quotes[0].text).toBe("There's always another secret.");
    expect(restored.quotes[0].page).toBe(500);
    expect(restored.quotes[0].chapter).toBe("38");
    // Who's who, in the order noted.
    expect(restored.characters.map((c) => [c.name, c.note, c.page])).toEqual([
      ["Vin", "street urchin", 1],
      ["Kelsier", null, null],
    ]);
    expect(restored.words.map((w) => [w.word, w.meaning, w.page])).toEqual([["allomancy", "burning metals", 40]]);
    // Notes, with where they are in the book and when they were written.
    expect(
      restored.notes.map((n) => [n.text, n.page, n.chapter, n.createdAt.toISOString(), n.updatedAt.toISOString()]),
    ).toEqual([
      [
        "Kelsier knows more than he says.",
        120,
        "Chapter 9",
        "2026-01-05T20:00:00.000Z",
        "2026-01-06T08:00:00.000Z",
      ],
      ["Reread the epigraphs.", null, null, "2026-01-20T21:00:00.000Z", expect.any(String)],
    ]);
    expect(restored.reads).toHaveLength(1);
    expect(restored.reads[0].rating).toBe(8);
    expect(restored.reads[0].note).toBe("Read aloud");
    expect(restored.progress.map((p) => p.page).sort((a, b) => a - b)).toEqual([0, 250]);
    // The reading timer's time comes back with its entry.
    expect(restored.progress.find((p) => p.page === 250)?.minutes).toBe(95);
    expect(restored.progress.find((p) => p.page === 0)?.minutes).toBeNull();

    // Lending survives, including which loan is still open.
    expect(restored.loans).toHaveLength(2);
    const stillOut = restored.loans.filter((l) => l.returnedAt === null);
    expect(stillOut.map((l) => l.borrower)).toEqual(["Ola"]);
    // And when it's due back.
    expect(stillOut[0].dueAt?.toISOString()).toBe("2026-04-01T00:00:00.000Z");

    const goal = await prisma.readingGoal.findFirstOrThrow({
      where: { userId: targetUserId, year: 2026 },
    });
    expect(goal.target).toBe(24);
  });

  it("keeps the Up next list, for Want to Read books only", async () => {
    await prisma.book.createMany({
      data: [
        { userId: sourceUserId, title: "Picked", status: ReadingStatus.WANT_TO_READ, upNextRank: 3 },
        { userId: sourceUserId, title: "Not picked", status: ReadingStatus.WANT_TO_READ },
        // A stray place on a book already being read means nothing.
        { userId: sourceUserId, title: "Started", status: ReadingStatus.READING, upNextRank: 1 },
      ],
    });
    await importLibrary(targetUserId, await exportLibrary());
    const restored = await prisma.book.findMany({
      where: { userId: targetUserId },
      select: { title: true, upNextRank: true },
      orderBy: { title: "asc" },
    });
    expect(restored).toEqual([
      { title: "Not picked", upNextRank: null },
      { title: "Picked", upNextRank: 3 },
      { title: "Started", upNextRank: null },
    ]);
  });

  it("keeps a finish-by day (for books to read or being read) and who a copy is from", async () => {
    await prisma.book.createMany({
      data: [
        {
          userId: sourceUserId,
          title: "Library book",
          status: ReadingStatus.READING,
          ownership: BookOwnership.BORROWED,
          borrowedFrom: "Deichman",
          finishBy: new Date("2026-12-03T00:00:00Z"),
        },
        // A day left on a finished book means nothing.
        {
          userId: sourceUserId,
          title: "Read one",
          status: ReadingStatus.READ,
          finishBy: new Date("2026-01-01T00:00:00Z"),
        },
      ],
    });
    await importLibrary(targetUserId, await exportLibrary());
    const restored = await prisma.book.findMany({
      where: { userId: targetUserId },
      select: { title: true, finishBy: true, borrowedFrom: true },
      orderBy: { title: "asc" },
    });
    expect(restored).toEqual([
      {
        title: "Library book",
        finishBy: new Date("2026-12-03T00:00:00Z"),
        borrowedFrom: "Deichman",
      },
      { title: "Read one", finishBy: null, borrowedFrom: null },
    ]);
  });

  it("keeps who recommended a book", async () => {
    await prisma.book.createMany({
      data: [
        { userId: sourceUserId, title: "Anna's pick", recommendedBy: "Anna" },
        { userId: sourceUserId, title: "Found it myself" },
      ],
    });
    const backup = await exportLibrary();
    // A hand-edited backup's spacing is tidied as the form tidies it.
    backup.books.push({ ...backup.books[0], title: "Podcast pick", recommendedBy: "  Backlisted   podcast " });
    await importLibrary(targetUserId, backup);
    const restored = await prisma.book.findMany({
      where: { userId: targetUserId },
      select: { title: true, recommendedBy: true },
      orderBy: { title: "asc" },
    });
    expect(restored).toEqual([
      { title: "Anna's pick", recommendedBy: "Anna" },
      { title: "Found it myself", recommendedBy: null },
      { title: "Podcast pick", recommendedBy: "Backlisted podcast" },
    ]);
  });

  it("writes backup format 2: ownership alone, no `owned`", async () => {
    await prisma.book.create({
      data: {
        userId: sourceUserId,
        title: "Borrowed one",
        searchText: "borrowed one",
        ownership: BookOwnership.BORROWED,
      },
    });

    const payload = await exportLibrary();
    expect(payload).toMatchObject({ format: "myreads-export", version: 2 });
    expect(payload.books[0].ownership).toBe("BORROWED");
    expect(payload.books[0]).not.toHaveProperty("owned");
  });

  it("still restores a version-1 backup from MyReads 2.x", async () => {
    const summary = await importLibrary(targetUserId, {
      format: "myreads-export",
      version: 1,
      shelves: [],
      readingGoals: [{ year: 2026, target: 24 }],
      pageGoals: [{ year: 2026, target: 9000, countRereads: false }],
      moreGoals: [{ year: 2026, target: 20, unit: "DAYS", span: "MONTH", countRereads: true }],
      settings: { theme: null, defaultViewName: null, preferences: { importTags: false } },
      books: [
        // Written before ownership had four states: owned only.
        { title: "Wanted", authors: [], owned: false },
        { title: "Kept", authors: [], owned: true },
        { title: "Given away", authors: [], owned: false, ownership: "GIVEN_AWAY" },
      ],
    });
    expect(summary).toMatchObject({ booksCreated: 3, goalsRestored: 2, settingsRestored: true });

    const books = await prisma.book.findMany({
      where: { userId: targetUserId },
      orderBy: { title: "asc" },
      select: { title: true, ownership: true },
    });
    expect(books).toEqual([
      { title: "Given away", ownership: "GIVEN_AWAY" },
      { title: "Kept", ownership: "OWNED" },
      { title: "Wanted", ownership: "WISHLIST" },
    ]);
    // A year has one goal for the year, so of the books and pages goals
    // for 2026 the later list wins, as it did in 2.x.
    const goals = await prisma.readingGoal.findMany({
      where: { userId: targetUserId },
      orderBy: { span: "asc" },
      select: { span: true, unit: true, target: true, countRereads: true },
    });
    expect(goals).toEqual([
      { span: "YEAR", unit: "PAGES", target: 9000, countRereads: false },
      { span: "MONTH", unit: "DAYS", target: 20, countRereads: true },
    ]);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: targetUserId } });
    expect(user.preferences).toMatchObject({ importTagsMode: "off" });
    expect(user.preferences).not.toHaveProperty("importTags");
  });

  it("refuses a backup from a newer MyReads, saying so", async () => {
    expect(await importLibrary(targetUserId, { format: "myreads-export", version: 3, books: [] })).toEqual({
      error: "This backup was made by a newer MyReads (backup format 3). Update this server to restore it.",
    });
  });

  it("does not leak the internal columns into the backup", async () => {
    await prisma.book.create({
      data: {
        userId: sourceUserId,
        title: "Elantris",
        searchText: "elantris",
        review: "Good",
        reviewSearchText: "good",
      },
    });

    const payload = await exportLibrary();
    // userId would tie a backup to an account it may be restored away from;
    // searchText and reviewSearchText are derived and rebuilt on import.
    expect(payload.books[0]).not.toHaveProperty("userId");
    expect(payload.books[0]).not.toHaveProperty("searchText");
    expect(payload.books[0]).not.toHaveProperty("reviewSearchText");
    expect(payload.books[0].review).toBe("Good");
  });

  it("survives a library with nothing in it", async () => {
    const payload = await exportLibrary();
    expect(payload.books).toEqual([]);

    const summary = await importLibrary(targetUserId, payload);
    expect(summary).toMatchObject({ booksCreated: 0, booksInvalid: 0 });
  });

  it("is idempotent: restoring the same backup twice changes nothing", async () => {
    await prisma.book.create({
      data: {
        userId: sourceUserId,
        title: "Warbreaker",
        authors: ["Brandon Sanderson"],
        isbn: "9780765320308",
        searchText: "warbreaker brandon sanderson",
      },
    });

    const payload = await exportLibrary();
    await importLibrary(targetUserId, payload);
    const second = await importLibrary(targetUserId, payload);

    expect(second).toMatchObject({ booksCreated: 0, booksSkipped: 1 });
    expect(await prisma.book.count({ where: { userId: targetUserId } })).toBe(1);
  });

  it("carries settings, saved views and goal options across", async () => {
    const view = await prisma.savedView.create({
      data: {
        userId: sourceUserId,
        name: "Next up",
        query: "shelf=WANT_TO_READ&group=none&sort=createdAt&dir=desc",
      },
    });
    await prisma.savedView.create({
      data: {
        userId: sourceUserId,
        name: "Fantasy",
        query: "tag=fantasy&group=none&sort=title&dir=asc",
      },
    });
    await prisma.user.update({
      where: { id: sourceUserId },
      data: {
        theme: "auto:sage:terminal",
        libraryView: { layout: "list", sort: "title", dir: "asc" },
        preferences: {
          dateFormat: "iso",
          ratingStyle: "ten",
          timeZone: "America/New_York",
          defaultViewId: view.id,
        },
      },
    });
    await prisma.readingGoal.create({
      data: {
        userId: sourceUserId,
        year: 2026,
        target: 9000,
        unit: "PAGES",
        countRereads: false,
      },
    });
    // The new account has already been visited once, which saved its zone.
    await prisma.user.update({
      where: { id: targetUserId },
      data: { preferences: { timeZone: "Europe/Oslo" } },
    });

    const payload = await exportLibrary();
    expect(payload.goals).toEqual([
      { year: 2026, span: "YEAR", unit: "PAGES", target: 9000, countRereads: false },
    ]);

    const summary = await importLibrary(targetUserId, payload);
    expect(summary).toMatchObject({
      goalsRestored: 1,
      savedViewsRestored: 2,
      settingsRestored: true,
    });

    const target = await prisma.user.findUniqueOrThrow({
      where: { id: targetUserId },
      include: { savedViews: true },
    });
    expect(target.theme).toBe("auto:sage:terminal");
    expect(target.libraryView).toMatchObject({ layout: "list", sort: "title", dir: "asc" });
    const nextUp = target.savedViews.find((v) => v.name === "Next up");
    expect(target.savedViews.map((v) => v.name).sort()).toEqual(["Fantasy", "Next up"]);
    expect(target.preferences).toEqual({
      // What the account already had stays; the rest comes from the backup.
      timeZone: "Europe/Oslo",
      dateFormat: "iso",
      ratingStyle: "ten",
      // The default view points at the restored copy, not the old id.
      defaultViewId: nextUp?.id,
    });

    const goal = await prisma.readingGoal.findFirstOrThrow({ where: { userId: targetUserId } });
    expect(goal).toMatchObject({ target: 9000, unit: "PAGES", countRereads: false });
  });

  it("keeps the shelf and saved-view order by name", async () => {
    const [a, b, hidden] = await Promise.all(
      ["Alpha", "Beta", "Hidden"].map((name) =>
        prisma.shelf.create({ data: { userId: sourceUserId, name } }),
      ),
    );
    const [v1, v2] = await Promise.all(
      ["One", "Two"].map((name) =>
        prisma.savedView.create({
          data: { userId: sourceUserId, name, query: "group=none&sort=title&dir=asc" },
        }),
      ),
    );
    await prisma.user.update({
      where: { id: sourceUserId },
      data: {
        preferences: {
          shelfOrder: [b.id, a.id, "gone-shelf"],
          hiddenShelves: [hidden.id],
          savedViewOrder: [v2.id, v1.id],
        },
      },
    });

    const payload = await exportLibrary();
    expect(payload.shelves.every((s: object) => !("id" in s))).toBe(true);
    expect(payload.settings).toMatchObject({
      shelfOrderNames: ["Beta", "Alpha"],
      hiddenShelfNames: ["Hidden"],
      savedViewOrderNames: ["Two", "One"],
    });

    await importLibrary(targetUserId, payload);
    const target = await prisma.user.findUniqueOrThrow({
      where: { id: targetUserId },
      include: { shelves: true, savedViews: true },
    });
    const shelfId = (name: string) => target.shelves.find((s) => s.name === name)?.id;
    const viewId = (name: string) => target.savedViews.find((v) => v.name === name)?.id;
    expect(target.preferences).toMatchObject({
      shelfOrder: [shelfId("Beta"), shelfId("Alpha")],
      hiddenShelves: [shelfId("Hidden")],
      savedViewOrder: [viewId("Two"), viewId("One")],
    });
  });

  it("brings shelf views back, a shelf's pointed at the restored shelf", async () => {
    const [club, smart] = await Promise.all([
      prisma.shelf.create({ data: { userId: sourceUserId, name: "Club" } }),
      prisma.smartShelf.create({ data: { userId: sourceUserId, name: "Short", rules: "pages=..200" } }),
    ]);
    await prisma.user.update({
      where: { id: sourceUserId },
      data: {
        shelfViews: {
          "status:READ": { view: { layout: "list", sort: "title" }, theme: "terminal" },
          [`shelf:${club.id}`]: { theme: "sage" },
          [`shelf:${smart.id}`]: { view: { cardSize: "small" } },
          "shelf:gone-shelf": { theme: "sage" },
        },
      },
    });

    const payload = await exportLibrary();
    expect(payload.settings.shelfViews).toEqual(
      expect.arrayContaining([
        { scope: "status:READ", view: { layout: "list", sort: "title" }, theme: "terminal" },
        { shelfName: "Club", theme: "sage" },
        { shelfName: "Short", view: { cardSize: "small" } },
      ]),
    );
    expect(payload.settings.shelfViews).toHaveLength(3);

    // The account already has a view of its own for Read: that one stays.
    await prisma.user.update({
      where: { id: targetUserId },
      data: { shelfViews: { "status:READ": { view: { layout: "grid" } } } },
    });
    await importLibrary(targetUserId, payload);
    const target = await prisma.user.findUniqueOrThrow({
      where: { id: targetUserId },
      include: { shelves: true, smartShelves: true },
    });
    const clubId = target.shelves.find((s) => s.name === "Club")?.id;
    const smartId = target.smartShelves.find((s) => s.name === "Short")?.id;
    expect(target.shelfViews).toEqual({
      "status:READ": { view: { layout: "grid" } },
      [`shelf:${clubId}`]: { theme: "sage" },
      [`shelf:${smartId}`]: { view: { cardSize: "small" } },
    });
  });

  it("points a saved view kept to one shelf at the restored shelf", async () => {
    const shelf = await prisma.shelf.create({ data: { userId: sourceUserId, name: "Cosy" } });
    await prisma.savedView.create({
      data: {
        userId: sourceUserId,
        name: "Cosy reads",
        query: `shelfId=${shelf.id}&group=none&sort=title&dir=asc`,
      },
    });

    const payload = await exportLibrary();
    expect(payload.savedViews).toEqual([
      { name: "Cosy reads", query: expect.any(String), shelfName: "Cosy" },
    ]);

    await importLibrary(targetUserId, payload);
    const [restoredShelf, view] = await Promise.all([
      prisma.shelf.findFirstOrThrow({ where: { userId: targetUserId, name: "Cosy" } }),
      prisma.savedView.findFirstOrThrow({ where: { userId: targetUserId } }),
    ]);
    expect(restoredShelf.id).not.toBe(shelf.id);
    expect(new URLSearchParams(view.query).get("shelfId")).toBe(restoredShelf.id);
  });

  it("restores goals of every kind and challenges, pointed at the restored shelf", async () => {
    const shelf = await prisma.shelf.create({ data: { userId: sourceUserId, name: "Bedside" } });
    await prisma.readingGoal.createMany({
      data: [
        { userId: sourceUserId, year: 2026, target: 24 },
        { userId: sourceUserId, year: 2026, span: "MONTH", target: 2 },
        { userId: sourceUserId, year: 2025, target: 200, unit: "DAYS" },
        { userId: sourceUserId, year: 2025, span: "MONTH", target: 3000, unit: "PAGES" },
      ],
    });
    await prisma.challenge.createMany({
      data: [
        { userId: sourceUserId, name: "Classics", year: 2026, target: 6, query: "tag=classics" },
        {
          userId: sourceUserId,
          name: "Clear the bedside",
          year: 2026,
          target: 4,
          query: `shelfId=${shelf.id}`,
        },
      ],
    });

    const payload = await exportLibrary();
    // Every goal in one list, in year order, the year's goal first.
    expect(payload.goals.map((g: { year: number; span: string; unit: string }) => [g.year, g.span, g.unit])).toEqual([
      [2025, "YEAR", "DAYS"],
      [2025, "MONTH", "PAGES"],
      [2026, "YEAR", "BOOKS"],
      [2026, "MONTH", "BOOKS"],
    ]);
    expect(payload.challenges).toEqual([
      { name: "Classics", year: 2026, target: 6, query: "tag=classics" },
      {
        name: "Clear the bedside",
        year: 2026,
        target: 4,
        query: expect.any(String),
        shelfName: "Bedside",
      },
    ]);

    const summary = await importLibrary(targetUserId, payload);
    expect(summary).toMatchObject({ goalsRestored: 4, challengesRestored: 2 });

    const goals = await prisma.readingGoal.findMany({
      where: { userId: targetUserId },
      orderBy: [{ year: "asc" }, { span: "asc" }],
      select: { year: true, span: true, target: true, unit: true },
    });
    expect(goals).toEqual([
      { year: 2025, span: "YEAR", target: 200, unit: "DAYS" },
      { year: 2025, span: "MONTH", target: 3000, unit: "PAGES" },
      { year: 2026, span: "YEAR", target: 24, unit: "BOOKS" },
      { year: 2026, span: "MONTH", target: 2, unit: "BOOKS" },
    ]);

    const [restoredShelf, challenges] = await Promise.all([
      prisma.shelf.findFirstOrThrow({ where: { userId: targetUserId, name: "Bedside" } }),
      prisma.challenge.findMany({ where: { userId: targetUserId }, orderBy: { name: "asc" } }),
    ]);
    expect(challenges.map((c) => [c.name, c.target, c.query])).toEqual([
      ["Classics", 6, "tag=classics"],
      ["Clear the bedside", 4, `shelfId=${restoredShelf.id}`],
    ]);

    // Restoring the same backup again adds no second copy.
    expect(await importLibrary(targetUserId, payload)).toMatchObject({ challengesRestored: 0 });
    expect(await prisma.challenge.count({ where: { userId: targetUserId } })).toBe(2);
  });

  it("drops a bad goal or challenge without losing the rest", async () => {
    const summary = await importLibrary(targetUserId, {
      format: "myreads-export",
      version: 2,
      shelves: [],
      goals: [
        { year: 2026, target: 20, unit: "DAYS", span: "MONTH" },
        // A month can't have 40 reading days.
        { year: 2027, target: 40, unit: "DAYS", span: "MONTH" },
        { year: 2027, target: 2, unit: "WEEKS", span: "MONTH" },
      ],
      challenges: [
        { name: "Classics", year: 2026, target: 6, query: "tag=classics&sort=title&limit=9" },
        // Same name, other books: a challenge of its own.
        { name: "Classics", year: 2026, target: 2, query: "tag=classics&format=EBOOK" },
        { name: "", year: 2026, target: 6, query: "" },
        { name: "Too many", year: 2026, target: 5000, query: "" },
        // Its shelf isn't in the backup, and without it every book would count.
        { name: "Bedside", year: 2026, target: 3, query: "shelfId=gone", shelfName: "Gone" },
        { name: "Nightstand", year: 2026, target: 3, query: "shelfId=gone" },
      ],
      books: [],
    });
    expect(summary).toMatchObject({ goalsRestored: 1, challengesRestored: 2 });
    const challenges = await prisma.challenge.findMany({
      where: { userId: targetUserId },
      orderBy: { target: "asc" },
    });
    // Only filters that pick books survive.
    expect(challenges.map((c) => [c.name, c.query])).toEqual([
      ["Classics", "tag=classics&format=EBOOK"],
      ["Classics", "tag=classics"],
    ]);
    const goal = await prisma.readingGoal.findFirstOrThrow({ where: { userId: targetUserId } });
    expect(goal).toMatchObject({ year: 2026, span: "MONTH", target: 20, unit: "DAYS" });
  });

  it("leaves a theme the account already chose alone", async () => {
    await prisma.user.update({ where: { id: sourceUserId }, data: { theme: "dracula" } });
    await prisma.user.update({ where: { id: targetUserId }, data: { theme: "sage" } });

    await importLibrary(targetUserId, await exportLibrary());
    const target = await prisma.user.findUniqueOrThrow({ where: { id: targetUserId } });
    expect(target.theme).toBe("sage");
  });
});
