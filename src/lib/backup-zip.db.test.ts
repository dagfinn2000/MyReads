import JSZip from "jszip";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { ReadingStatus } from "@/lib/enums";
import { buildBackupZip } from "@/lib/backup-zip";
import { importLibrary } from "@/lib/import";

/**
 * The backup writes library.json a page of books at a time. The file must
 * read exactly as one JSON.stringify of the whole library did, books in the
 * order they were added, however many pages they take.
 */

let users: string[] = [];

async function account() {
  const user = await prisma.user.create({
    data: { username: `bz-${Date.now()}-${Math.random()}`, passwordHash: "x" },
  });
  users.push(user.id);
  return user.id;
}

async function libraryJson(userId: string): Promise<string> {
  const { stream } = await buildBackupZip(userId);
  const chunks: Uint8Array[] = [];
  await new Promise<void>((resolve, reject) => {
    stream.on("data", (c: Uint8Array) => chunks.push(c)).on("end", () => resolve()).on("error", reject);
    stream.resume();
  });
  const zip = await JSZip.loadAsync(Buffer.concat(chunks));
  return zip.file("library.json")!.async("string");
}

beforeEach(() => {
  users = [];
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { id: { in: users } } });
});

describe("library.json", () => {
  it("writes every book, page after page, as one JSON.stringify would", async () => {
    const userId = await account();
    const shelf = await prisma.shelf.create({ data: { userId, name: "Favourites" } });
    const start = Date.UTC(2020, 0, 1);
    await prisma.book.createMany({
      data: Array.from({ length: 450 }, (_, i) => ({
        userId,
        title: `Book ${i}`,
        authors: ["Someone"],
        status: ReadingStatus.READ,
        // Two books added in the same instant, to cross a page boundary.
        createdAt: new Date(start + Math.floor(i / 2) * 60_000),
      })),
    });
    const first = await prisma.book.findFirstOrThrow({ where: { userId, title: "Book 0" } });
    await prisma.book.update({
      where: { id: first.id },
      data: {
        shelves: { connect: { id: shelf.id } },
        quotes: { create: [{ text: "A line, with \"quotes\"\nand a new line." }] },
        progress: { create: [{ page: 12, date: new Date(start) }] },
      },
    });

    const text = await libraryJson(userId);
    const parsed = JSON.parse(text);
    expect(text).toBe(JSON.stringify(parsed, null, 2));
    expect(parsed.counts.books).toBe(450);
    expect(parsed.books).toHaveLength(450);
    expect(new Set(parsed.books.map((b: { title: string }) => b.title)).size).toBe(450);
    const added = parsed.books.map((b: { createdAt: string }) => b.createdAt);
    expect([...added].sort()).toEqual(added);
    expect(parsed.books[0]).toMatchObject({
      title: "Book 0",
      shelves: ["Favourites"],
      quotes: [{ text: "A line, with \"quotes\"\nand a new line." }],
      progress: [{ page: 12 }],
    });
    expect(parsed.books[0]).not.toHaveProperty("userId");
    expect(parsed.books[0]).not.toHaveProperty("searchText");

    // And it comes back whole.
    const elsewhere = await account();
    expect(await importLibrary(elsewhere, parsed)).toMatchObject({ booksCreated: 450, quotesRestored: 1 });
  });

  it("writes an empty library as an empty list", async () => {
    const text = await libraryJson(await account());
    const parsed = JSON.parse(text);
    expect(parsed.books).toEqual([]);
    expect(text).toBe(JSON.stringify(parsed, null, 2));
  });
});
