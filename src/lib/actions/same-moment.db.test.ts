import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dayKey } from "@/lib/dates";
import { friendPair } from "@/lib/friends-rules";
import { prisma } from "@/lib/prisma";

/**
 * The same thing done several times at the same moment: pressed in two
 * tabs, on the phone and the computer, or sent again by a script. Each
 * action checks first and writes after, so without holding the book
 * (lib/book-lock.ts) every one of them passed the check: one book was out
 * on a dozen loans, a dozen copies of it landed in a friend's library, and
 * Read again kept a dozen past reads. Once is what was meant.
 */

let currentUserId: string | null = null;
vi.mock("@/auth", () => ({
  auth: async () => (currentUserId ? { user: { id: currentUserId } } : null),
  signOut: async () => {},
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ set: () => {} }) }));

const { lendBook } = await import("@/lib/actions/loans");
const { lendToAsker } = await import("@/lib/actions/borrowing");
const { readAgain } = await import("@/lib/actions/reads");
const { logPage, moveFromReading, deleteProgressEntry } = await import("@/lib/actions/progress");
const { createShelf } = await import("@/lib/actions/shelves");
const { binBooks, restoreBooks } = await import("@/lib/recently-deleted");

const TIMES = 8;
const atOnce = <T>(run: (i: number) => Promise<T>) => Promise.all(Array.from({ length: TIMES }, (_, i) => run(i)));

let ann: { id: string; username: string };
let bob: { id: string; username: string };

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
const book = (data: Record<string, unknown> = {}) =>
  prisma.book.create({
    data: { userId: ann.id, title: "Emma", authors: ["Jane Austen"], searchText: "emma jane austen", ...data },
  });
const reading = (data: Record<string, unknown> = {}) =>
  book({ status: "READING", pageCount: 300, dateStarted: new Date(Date.now() - 3 * 86_400_000), ...data });

beforeEach(async () => {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  [ann, bob] = await Promise.all(
    ["ann", "bob"].map((n) =>
      prisma.user.create({
        data: { username: `sm${n}-${stamp}`, passwordHash: "x", preferences: { timeZone: "UTC" } },
        select: { id: true, username: true },
      }),
    ),
  );
  await prisma.friendship.create({
    data: { ...friendPair(ann.id, bob.id), requestedById: ann.id, acceptedAt: new Date() },
  });
  currentUserId = ann.id;
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [ann.id, bob.id] } } });
});

describe("lending one book", () => {
  it("makes one loan, and tells the rest who has it", async () => {
    const { id } = await book();
    const results = await atOnce((i) => lendBook(id, {}, form({ borrower: `Person ${i}` })));
    expect(results.filter((r) => r.success)).toHaveLength(1);
    expect(results.filter((r) => r.error?.startsWith("Already lent to Person"))).toHaveLength(TIMES - 1);
    expect(await prisma.loan.count({ where: { bookId: id } })).toBe(1);
  });

  it("puts one copy in a friend's library, whether it's lent or asked for", async () => {
    const { id } = await book();
    const ask = await prisma.borrowRequest.create({ data: { bookId: id, requesterId: bob.id } });
    await atOnce<unknown>((i) => (i % 2 ? lendToAsker(ask.id) : lendBook(id, {}, form({ friendId: bob.id }))));
    expect(await prisma.loan.count({ where: { bookId: id } })).toBe(1);
    expect(await prisma.book.count({ where: { userId: bob.id } })).toBe(1);
  });
});

describe("the reading log", () => {
  it("Read again keeps the one read that ended", async () => {
    const { id } = await book({ status: "READ", timesRead: 1, dateFinished: new Date("2026-05-01") });
    await atOnce(() => readAgain(id));
    expect(await prisma.read.count({ where: { bookId: id } })).toBe(1);
    expect(await prisma.progressEntry.count({ where: { bookId: id, page: 0 } })).toBe(1);
  });

  it("logs a page once, with one start of the read", async () => {
    const { id } = await reading();
    await atOnce(() => logPage(id, { page: 42, day: dayKey(new Date(), "UTC") }));
    const entries = await prisma.progressEntry.findMany({ where: { bookId: id }, orderBy: { page: "asc" } });
    expect(entries.map((e) => e.page)).toEqual([0, 42]);
  });

  it("Finished ends the read once, and counts the timer's minutes once", async () => {
    const { id } = await reading();
    await logPage(id, { page: 42, day: dayKey(new Date(), "UTC") });
    const results = await atOnce(() => moveFromReading(id, "READ", 25));
    expect(results.filter((r) => "ok" in r)).toHaveLength(1);
    const closing = await prisma.progressEntry.findMany({ where: { bookId: id, page: 300 } });
    expect(closing.map((e) => e.minutes)).toEqual([25]);
    expect(await prisma.book.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: "READ", timesRead: 1 });
  });

  it("deletes an entry without an error for the ones that came second", async () => {
    const { id } = await reading();
    await logPage(id, { page: 42, day: dayKey(new Date(), "UTC") });
    const entry = await prisma.progressEntry.findFirstOrThrow({ where: { bookId: id, page: 42 } });
    for (const result of await atOnce(() => deleteProgressEntry(entry.id))) {
      expect([{}, { error: "Entry not found" }]).toContainEqual(result);
    }
    expect(await prisma.progressEntry.count({ where: { id: entry.id } })).toBe(0);
  });
});

describe("shelves and Recently deleted", () => {
  it("makes one shelf, and tells the rest it's there", async () => {
    const results = await atOnce(() => createShelf({}, form({ name: "Summer" })));
    expect(results.filter((r) => r.success)).toHaveLength(1);
    expect(results.filter((r) => r.error === 'You already have a shelf called "Summer"')).toHaveLength(TIMES - 1);
  });

  it("puts a deleted book back once", async () => {
    const { id } = await book();
    await binBooks(ann.id, [id]);
    const results = await atOnce(() => restoreBooks(ann.id, [id]));
    expect(results.filter((r) => r.restored === 1)).toHaveLength(1);
    expect(await prisma.book.count({ where: { userId: ann.id } })).toBe(1);
    expect(await prisma.deletedBook.count({ where: { userId: ann.id } })).toBe(0);
  });
});
