import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { BookFormat, BookOwnership, ReadingStatus } from "@/lib/enums";
import { readExport } from "@/lib/csv-import";

/**
 * GET /api/export/goodreads: the signed-in reader's library as a Goodreads
 * CSV. Only their own books, every one of them with its shelves, notes and
 * past reads, days in the reader's time zone; and it isn't a backup, so the
 * Backup card's date stays put.
 */

let currentUserId: string | null = null;
vi.mock("@/auth", () => ({
  auth: async () => (currentUserId ? { user: { id: currentUserId } } : null),
}));

const { GET } = await import("@/app/api/export/goodreads/route");

let userId: string;
let otherId: string;

beforeEach(async () => {
  const stamp = `${Date.now()}-${Math.random()}`;
  const [a, b] = await Promise.all([
    prisma.user.create({
      data: {
        username: `gr-${stamp}`,
        passwordHash: "x",
        preferences: {
          timeZone: "Europe/Oslo",
          customStatuses: [{ key: "p1", name: "Paused", base: "READING", color: "amber" }],
        },
      },
    }),
    prisma.user.create({ data: { username: `gr-other-${stamp}`, passwordHash: "x" } }),
  ]);
  userId = a.id;
  otherId = b.id;
  currentUserId = userId;
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [userId, otherId] } } });
});

describe("GET /api/export/goodreads", () => {
  it("needs a session", async () => {
    currentUserId = null;
    expect((await GET(new Request("http://localhost/api/export/goodreads"))).status).toBe(401);
  });

  // A page naming this address in an <img> would build the file on every look.
  it("isn't served as a picture, a script or a stylesheet", async () => {
    for (const dest of ["image", "script", "style"]) {
      const res = await GET(new Request("http://localhost/api/export/goodreads", { headers: { "sec-fetch-dest": dest } }));
      expect(res.status, dest).toBe(403);
    }
    // The Backup card's link, opened or downloaded.
    const link = await GET(new Request("http://localhost/api/export/goodreads", { headers: { "sec-fetch-dest": "document" } }));
    expect(link.status).toBe(200);
    expect(link.headers.get("content-type")).toContain("text/csv");
  });

  it("gives the reader's books as a Goodreads CSV, and only theirs", async () => {
    const shelf = await prisma.shelf.create({ data: { userId, name: "Book Club" } });
    await prisma.book.create({
      data: {
        userId,
        title: "Dune",
        authors: ["Frank Herbert"],
        isbn: "9780441172719",
        searchText: "dune frank herbert",
        status: ReadingStatus.READ,
        rating: 9,
        review: "Spice.\nSand.",
        dateFinished: new Date("2024-02-03T00:00:00.000Z"),
        timesRead: 2,
        seriesName: "Dune",
        seriesNumber: 1,
        format: BookFormat.EBOOK,
        ownership: BookOwnership.OWNED,
        tags: ["classic"],
        createdAt: new Date("2023-12-31T23:30:00.000Z"),
        shelves: { connect: { id: shelf.id } },
        notes: { create: [{ text: "Litany", page: 8 }] },
        reads: { create: [{ dateFinished: new Date("2010-01-01T00:00:00.000Z") }] },
      },
    });
    await prisma.book.create({
      data: {
        userId,
        title: "Babel",
        authors: ["R.F. Kuang"],
        searchText: "babel",
        status: ReadingStatus.READING,
        statusKey: "p1",
        createdAt: new Date("2024-05-01T12:00:00.000Z"),
      },
    });
    await prisma.book.create({
      data: { userId: otherId, title: "Not mine", authors: ["Someone"], searchText: "not mine" },
    });

    const res = await GET(new Request("http://localhost/api/export/goodreads"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("content-disposition")).toMatch(
      /^attachment; filename="myreads-for-goodreads-\d{4}-\d{2}-\d{2}\.csv"$/,
    );

    const text = await res.text();
    expect(text).not.toContain("Not mine");
    const { source, books } = readExport(text);
    expect(source).toBe("goodreads");
    expect(books.map((b) => b.title)).toEqual(["Dune", "Babel"]);
    expect(books[0]).toMatchObject({
      authors: ["Frank Herbert"],
      isbn: "9780441172719",
      shelf: "read",
      rating: 10,
      review: "Spice.\nSand.",
      notes: "p. 8: Litany",
      readCount: 2,
      // Added at 23:30 UTC, which was already New Year's Day in Oslo.
      added: "2024-01-01",
      passes: [{ start: null, finish: "2024-02-03" }],
      seriesName: "Dune",
      seriesNumber: 1,
      format: BookFormat.EBOOK,
      owned: true,
    });
    expect([...books[0].shelves].sort()).toEqual(["book-club", "classic"]);
    expect(books[1]).toMatchObject({ shelf: "currently-reading", shelves: ["paused"], readCount: 0 });

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { lastBackupAt: true } });
    expect(user?.lastBackupAt).toBeNull();
  });

  it("gives just the header for an empty library", async () => {
    const text = await (await GET(new Request("http://localhost/api/export/goodreads"))).text();
    expect(text.trim().split("\n")).toHaveLength(1);
    expect(text.startsWith("Book Id,Title,Author,")).toBe(true);
  });

  it("writes every book, a page at a time, oldest added first", async () => {
    const start = Date.UTC(2020, 0, 1);
    await prisma.book.createMany({
      data: Array.from({ length: 450 }, (_, i) => ({
        userId,
        title: `Book ${String(i).padStart(3, "0")}`,
        authors: ["Someone"],
        status: ReadingStatus.READ,
        createdAt: new Date(start + Math.floor(i / 2) * 60_000),
      })),
    });
    const text = await (await GET(new Request("http://localhost/api/export/goodreads"))).text();
    const { books } = readExport(text);
    expect(books).toHaveLength(450);
    expect(books.map((b) => b.title)).toEqual(Array.from({ length: 450 }, (_, i) => `Book ${String(i).padStart(3, "0")}`));
  });

  it("makes one file at a time for a reader", async () => {
    await prisma.book.create({ data: { userId, title: "One", authors: [] } });
    const first = await GET(new Request("http://localhost/api/export/goodreads"));
    expect(first.status).toBe(200);
    // While the first is still being read, a second is refused.
    const second = await GET(new Request("http://localhost/api/export/goodreads"));
    expect(second.status).toBe(429);
    // Another reader's isn't held up.
    currentUserId = otherId;
    const theirs = await GET(new Request("http://localhost/api/export/goodreads"));
    expect(theirs.status).toBe(200);
    await theirs.text();
    currentUserId = userId;
    expect(await first.text()).toContain("One");
    const third = await GET(new Request("http://localhost/api/export/goodreads"));
    expect(third.status).toBe(200);
    await third.body?.cancel();
    // A download given up part-way gives the turn back too.
    const fourth = await GET(new Request("http://localhost/api/export/goodreads"));
    expect(fourth.status).toBe(200);
    await fourth.text();
  });
});
