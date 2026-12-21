import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";

/**
 * GET /api/words/flashcards: one book's saved words, or every book's, as a
 * flashcard file. Only the signed-in reader's own, never another's.
 */

let currentUserId: string | null = null;
vi.mock("@/auth", () => ({
  auth: async () => (currentUserId ? { user: { id: currentUserId } } : null),
}));

const { GET } = await import("@/app/api/words/flashcards/route");

let userId: string;
let otherId: string;

const get = (query = "") => GET(new NextRequest(`http://localhost/api/words/flashcards${query}`));

const book = (title: string, owner: string, words: { word: string; meaning?: string; page?: number }[]) =>
  prisma.book.create({
    data: { userId: owner, title, searchText: title.toLowerCase(), words: { create: words } },
  });

beforeEach(async () => {
  const stamp = `${Date.now()}-${Math.random()}`;
  const [a, b] = await Promise.all([
    prisma.user.create({ data: { username: `fc-${stamp}`, passwordHash: "x" } }),
    prisma.user.create({ data: { username: `fc-other-${stamp}`, passwordHash: "x" } }),
  ]);
  userId = a.id;
  otherId = b.id;
  currentUserId = userId;
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [userId, otherId] } } });
});

describe("GET /api/words/flashcards", () => {
  it("downloads one book's words A to Z, without its title on each card", async () => {
    const b = await book("Middlemarch", userId, [
      { word: "lugubrious", meaning: "looking sad", page: 12 },
      { word: "ardent" },
    ]);
    const res = await get(`?book=${b.id}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(res.headers.get("content-disposition")).toContain('filename="Middlemarch - words.txt"');
    expect(await res.text()).toBe("ardent\t\nlugubrious\tlooking sad (p. 12)\n");
  });

  it("downloads every book's words with where each is from, and none of anyone else's", async () => {
    await book("Middlemarch", userId, [{ word: "ardent", meaning: "eager" }]);
    await book("Emma", userId, [{ word: "amiable" }]);
    await book("Secret", otherId, [{ word: "private" }]);
    const res = await get();
    expect(res.headers.get("content-disposition")).toContain('filename="MyReads words.txt"');
    expect(await res.text()).toBe("amiable\t(Emma)\nardent\teager (Middlemarch)\n");
  });

  it("answers 404 for another reader's book, and refuses without a session", async () => {
    const theirs = await book("Secret", otherId, [{ word: "private" }]);
    expect((await get(`?book=${theirs.id}`)).status).toBe(404);
    currentUserId = null;
    expect((await get()).status).toBe(401);
  });
});
