import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";

/**
 * Saved words: the actions only touch the signed-in reader's own books,
 * check what they're given, and keep to a book's length and its number of
 * words.
 */

let currentUserId: string | null = null;
vi.mock("@/auth", () => ({
  auth: async () => (currentUserId ? { user: { id: currentUserId } } : null),
  signOut: async () => {},
}));

const revalidated: string[] = [];
vi.mock("next/cache", () => ({ revalidatePath: (p: string) => revalidated.push(p) }));

const { addWord, updateWord, deleteWord } = await import("@/lib/actions/words");
const { WORDS_PER_BOOK } = await import("@/lib/words");

let userId: string;
let otherUserId: string;

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

const makeBook = (owner: string, pageCount: number | null = 300) =>
  prisma.book.create({ data: { userId: owner, title: "Book", searchText: "book", pageCount } });

beforeEach(async () => {
  const stamp = `${Date.now()}-${Math.random()}`;
  const [a, b] = await Promise.all([
    prisma.user.create({ data: { username: `wo-${stamp}`, passwordHash: "x" } }),
    prisma.user.create({ data: { username: `wp-${stamp}`, passwordHash: "x" } }),
  ]);
  userId = a.id;
  otherUserId = b.id;
  currentUserId = userId;
  revalidated.length = 0;
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [userId, otherUserId] } } });
});

describe("word actions", () => {
  it("saves a word with its meaning and page", async () => {
    const book = await makeBook(userId);
    const res = await addWord({}, form({ bookId: book.id, word: "  lugubrious ", meaning: " looking sad ", page: "42" }));
    expect(res).toEqual({ success: true });
    const [w] = await prisma.bookWord.findMany({ where: { bookId: book.id } });
    expect(w).toMatchObject({ word: "lugubrious", meaning: "looking sad", page: 42 });
    expect(revalidated).toEqual(expect.arrayContaining([`/books/${book.id}`, "/quotes/words"]));
  });

  it("takes a word alone, and refuses no word or a page past the end", async () => {
    const book = await makeBook(userId, 200);
    expect(await addWord({}, form({ bookId: book.id, word: "ennui", meaning: "", page: "" }))).toEqual({ success: true });
    expect(await prisma.bookWord.findFirst({ where: { bookId: book.id } })).toMatchObject({ meaning: null, page: null });
    expect((await addWord({}, form({ bookId: book.id, word: "  " }))).error).toMatch(/word/);
    expect((await addWord({}, form({ bookId: book.id, word: "late", page: "201" }))).error).toMatch(/past the end/);
  });

  it("never adds to someone else's book", async () => {
    const theirs = await makeBook(otherUserId);
    expect(await addWord({}, form({ bookId: theirs.id, word: "spy" }))).toEqual({ error: "Book not found" });
    expect(await prisma.bookWord.count({ where: { bookId: theirs.id } })).toBe(0);
  });

  it("stops at the most a book holds", async () => {
    const book = await makeBook(userId);
    await prisma.bookWord.createMany({
      data: Array.from({ length: WORDS_PER_BOOK }, (_, i) => ({ bookId: book.id, word: `w${i}` })),
    });
    expect((await addWord({}, form({ bookId: book.id, word: "one more" }))).error).toMatch(/up to/);
  });

  it("changes and removes only the reader's own", async () => {
    const book = await makeBook(userId);
    const mine = await prisma.bookWord.create({ data: { bookId: book.id, word: "lacuna", page: 150 } });
    expect(await updateWord(mine.id, {}, form({ word: "lacuna", meaning: "a gap", page: "" }))).toEqual({ success: true });
    expect(await prisma.bookWord.findUnique({ where: { id: mine.id } })).toMatchObject({ meaning: "a gap", page: null });

    currentUserId = otherUserId;
    expect(await updateWord(mine.id, {}, form({ word: "hacked" }))).toEqual({ error: "Not found" });
    await deleteWord(mine.id);
    expect(await prisma.bookWord.count({ where: { id: mine.id } })).toBe(1);

    currentUserId = userId;
    await deleteWord(mine.id);
    expect(await prisma.bookWord.count({ where: { id: mine.id } })).toBe(0);
  });
});
