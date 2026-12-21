import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";

/**
 * Who's who: the actions only touch the signed-in reader's own books, check
 * what they're given, and keep to a book's length and its number of people.
 */

let currentUserId: string | null = null;
vi.mock("@/auth", () => ({
  auth: async () => (currentUserId ? { user: { id: currentUserId } } : null),
  signOut: async () => {},
}));

const revalidated: string[] = [];
vi.mock("next/cache", () => ({ revalidatePath: (p: string) => revalidated.push(p) }));

const { addCharacter, updateCharacter, deleteCharacter } = await import("@/lib/actions/characters");
const { CHARACTERS_PER_BOOK } = await import("@/lib/whos-who");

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
    prisma.user.create({ data: { username: `wa-${stamp}`, passwordHash: "x" } }),
    prisma.user.create({ data: { username: `wb-${stamp}`, passwordHash: "x" } }),
  ]);
  userId = a.id;
  otherUserId = b.id;
  currentUserId = userId;
  revalidated.length = 0;
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [userId, otherUserId] } } });
});

describe("who's who actions", () => {
  it("adds someone with who they are and their page", async () => {
    const book = await makeBook(userId);
    const res = await addCharacter({}, form({ bookId: book.id, name: "  Abenthy ", note: " Kvothe's first teacher ", page: "42" }));
    expect(res).toEqual({ success: true });
    const [c] = await prisma.bookCharacter.findMany({ where: { bookId: book.id } });
    expect(c).toMatchObject({ name: "Abenthy", note: "Kvothe's first teacher", page: 42 });
    expect(revalidated).toContain(`/books/${book.id}`);
  });

  it("takes a name alone, and refuses no name or a page past the end", async () => {
    const book = await makeBook(userId, 200);
    expect(await addCharacter({}, form({ bookId: book.id, name: "Bast", note: "", page: "" }))).toEqual({ success: true });
    expect(await prisma.bookCharacter.findFirst({ where: { bookId: book.id } })).toMatchObject({ note: null, page: null });
    expect((await addCharacter({}, form({ bookId: book.id, name: "  " }))).error).toMatch(/name/);
    expect((await addCharacter({}, form({ bookId: book.id, name: "Late", page: "201" }))).error).toMatch(/past the end/);
  });

  it("never adds to someone else's book", async () => {
    const theirs = await makeBook(otherUserId);
    expect(await addCharacter({}, form({ bookId: theirs.id, name: "Spy" }))).toEqual({ error: "Book not found" });
    expect(await prisma.bookCharacter.count({ where: { bookId: theirs.id } })).toBe(0);
  });

  it("stops at the most a book holds", async () => {
    const book = await makeBook(userId);
    await prisma.bookCharacter.createMany({
      data: Array.from({ length: CHARACTERS_PER_BOOK }, (_, i) => ({ bookId: book.id, name: `P${i}` })),
    });
    expect((await addCharacter({}, form({ bookId: book.id, name: "One more" }))).error).toMatch(/up to/);
  });

  it("changes and removes only the reader's own", async () => {
    const book = await makeBook(userId);
    const mine = await prisma.bookCharacter.create({ data: { bookId: book.id, name: "Denna", page: 150 } });
    expect(await updateCharacter(mine.id, {}, form({ name: "Denna", note: "a mystery", page: "" }))).toEqual({ success: true });
    expect(await prisma.bookCharacter.findUnique({ where: { id: mine.id } })).toMatchObject({ note: "a mystery", page: null });

    currentUserId = otherUserId;
    expect(await updateCharacter(mine.id, {}, form({ name: "Hacked" }))).toEqual({ error: "Not found" });
    await deleteCharacter(mine.id);
    expect(await prisma.bookCharacter.count({ where: { id: mine.id } })).toBe(1);

    currentUserId = userId;
    await deleteCharacter(mine.id);
    expect(await prisma.bookCharacter.count({ where: { id: mine.id } })).toBe(0);
  });
});
