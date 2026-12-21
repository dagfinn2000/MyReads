import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";

/**
 * Postgres refuses the NUL character, and half an emoji in a list or JSON
 * (lib/storable-text.ts), so either used to fail the whole save. The shared
 * client takes them out of every write: plain ones, nested ones, arrays,
 * JSON, and those made inside a transaction.
 */

let userId: string;

beforeEach(async () => {
  const user = await prisma.user.create({
    data: { username: `nul-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, passwordHash: "x" },
  });
  userId = user.id;
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { id: userId } });
});

describe("writes with a NUL in them", () => {
  it("save, without the NUL, in text, arrays, JSON and nested writes", async () => {
    const book = await prisma.book.create({
      data: {
        userId,
        title: "Du\u0000ne",
        authors: ["Frank\u0000 Herbert"],
        fields: { edition: "first\u0000" },
        notes: { create: { text: "pasted\u0000 from a PDF" } },
      },
      select: { id: true, title: true, authors: true, fields: true, notes: { select: { text: true } } },
    });
    expect(book).toMatchObject({
      title: "Dune",
      authors: ["Frank Herbert"],
      fields: { edition: "first" },
      notes: [{ text: "pasted from a PDF" }],
    });

    await prisma.book.updateMany({ where: { id: book.id, userId }, data: { review: "good\u0000" } });
    await prisma.$transaction(async (tx) => {
      await tx.bookWord.create({ data: { bookId: book.id, word: "sesqui\u0000pedalian" } });
      await tx.shelf.upsert({
        where: { id: "nul-shelf-none" },
        create: { userId, name: "Shelf\u0000" },
        update: {},
      });
    });
    const saved = await prisma.book.findUniqueOrThrow({
      where: { id: book.id },
      select: { review: true, words: { select: { word: true } } },
    });
    expect(saved).toEqual({ review: "good", words: [{ word: "sesquipedalian" }] });
    expect(await prisma.shelf.findFirst({ where: { userId }, select: { name: true } })).toEqual({ name: "Shelf" });
  });

  it("save, without the half, when an emoji was cut in two", async () => {
    const half = "🌊".slice(0, 1);
    const book = await prisma.book.create({
      data: { userId, title: `Sea ${half}`, tags: [`beach${half}`, "🌊"], fields: { mood: `calm${half}` } },
      select: { title: true, tags: true, fields: true },
    });
    expect(book).toEqual({ title: "Sea ", tags: ["beach", "🌊"], fields: { mood: "calm" } });
  });

  it("still find nothing when the NUL is in what's looked up", async () => {
    await prisma.book.create({ data: { userId, title: "Dune" } });
    await expect(prisma.book.findFirst({ where: { userId, title: "Dune\u0000" } })).rejects.toThrow();
  });
});
