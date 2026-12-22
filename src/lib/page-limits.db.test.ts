import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { ReadingStatus } from "@/lib/enums";
import { recentlyReadIds } from "@/lib/recently-read";
import { friendsReadingNow } from "@/lib/friends";

/**
 * The questions the big pages ask the database instead of loading every
 * book: the books read most recently, in Now reading's order, and the
 * first few books each friend is reading.
 */

let users: string[] = [];

async function reader() {
  const user = await prisma.user.create({
    data: { username: `pl-${Date.now()}-${Math.random()}`, passwordHash: "x" },
  });
  users.push(user.id);
  return user.id;
}

const day = (d: number) => new Date(Date.UTC(2026, 0, d));

beforeEach(() => {
  users = [];
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { id: { in: users } } });
});

describe("recentlyReadIds", () => {
  it("orders by the newest log entry, or the start, and keeps to the limit", async () => {
    const userId = await reader();
    const book = (title: string, dateStarted: Date | null, logged?: Date) =>
      prisma.book.create({
        data: {
          userId,
          title,
          status: ReadingStatus.READING,
          dateStarted,
          ...(logged && { progress: { create: [{ page: 10, date: logged }] } }),
        },
      });
    const old = await book("Old", day(1));
    const logged = await book("Logged lately", day(2), day(20));
    const started = await book("Started lately", day(15));
    const never = await book("Never started", null);
    await prisma.book.create({ data: { userId, title: "Done", status: ReadingStatus.READ, dateStarted: day(25) } });

    expect(await recentlyReadIds(userId, 10)).toEqual({
      ids: [logged.id, started.id, old.id, never.id],
      total: 4,
    });
    expect(await recentlyReadIds(userId, 2)).toEqual({ ids: [logged.id, started.id], total: 4 });
  });

  it("asks nothing of another reader's books", async () => {
    const [me, other] = [await reader(), await reader()];
    await prisma.book.create({ data: { userId: other, title: "Theirs", status: ReadingStatus.READING } });
    expect(await recentlyReadIds(me, 10)).toEqual({ ids: [], total: 0 });
  });
});

describe("friendsReadingNow", () => {
  it("gives the first few books each friend reads, newest start first, and how many in all", async () => {
    const [a, b] = [await reader(), await reader()];
    for (let i = 1; i <= 8; i++) {
      await prisma.book.create({ data: { userId: a, title: `A${i}`, status: ReadingStatus.READING, dateStarted: day(i) } });
    }
    await prisma.book.create({ data: { userId: b, title: "B1", status: ReadingStatus.READING, dateStarted: day(3) } });
    await prisma.book.create({ data: { userId: b, title: "B read", status: ReadingStatus.READ } });

    const { books, counts } = await friendsReadingNow([a, b], 3);
    expect(books.filter((x) => x.userId === a).map((x) => x.title)).toEqual(["A8", "A7", "A6"]);
    expect(books.filter((x) => x.userId === b).map((x) => x.title)).toEqual(["B1"]);
    expect(counts.get(a)).toBe(8);
    expect(counts.get(b)).toBe(1);
  });

  it("asks nothing without friends", async () => {
    expect(await friendsReadingNow([], 3)).toEqual({ books: [], counts: new Map() });
  });
});
