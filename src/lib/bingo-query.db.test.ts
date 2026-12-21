import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReadingStatus } from "@/lib/enums";
import { prisma } from "@/lib/prisma";
import { parsePreferences } from "@/lib/preferences";
import { yearCard } from "@/lib/bingo";

/**
 * Reading bingo's finishes for a year: each finish in the year (re-reads
 * included), what the squares ask about it, and only the reader's own; and
 * the actions that deal, swap and put back a card.
 */

let currentUserId: string | null = null;
vi.mock("@/auth", () => ({
  auth: async () => (currentUserId ? { user: { id: currentUserId } } : null),
  signOut: async () => {},
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

const { bingoEntries, bingoYears } = await import("@/lib/bingo-query");
const { dealBingoCard, resetBingoCard, swapBingoSquare } = await import("@/lib/actions/bingo");

let userId: string;
let otherId: string;

const day = (s: string) => new Date(`${s}T00:00:00Z`);
const book = (owner: string, title: string, extra: Record<string, unknown> = {}) =>
  prisma.book.create({ data: { userId: owner, title, searchText: title.toLowerCase(), ...extra } });

beforeEach(async () => {
  const stamp = `${Date.now()}-${Math.random()}`;
  const [a, b] = await Promise.all([
    prisma.user.create({ data: { username: `bingo-${stamp}`, passwordHash: "x" } }),
    prisma.user.create({ data: { username: `bingo-other-${stamp}`, passwordHash: "x" } }),
  ]);
  userId = a.id;
  otherId = b.id;
  currentUserId = userId;
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [userId, otherId] } } });
});

const cards = async () =>
  parsePreferences((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).preferences).bingoCards;

describe("bingoEntries", () => {
  it("lists each finish in the year with what the squares ask", async () => {
    const dune = await book(userId, "Dune", {
      status: ReadingStatus.READ,
      authors: ["Frank Herbert"],
      language: "English",
      dateStarted: day("2026-03-01"),
      dateFinished: day("2026-03-05"),
      rating: 10,
      timesRead: 2,
      reads: { create: { dateStarted: day("2019-01-01"), dateFinished: day("2019-02-01"), rating: 8 } },
      quotes: { create: { text: "Fear is the mind-killer." } },
    });
    await book(userId, "Children of Dune", {
      status: ReadingStatus.READ,
      authors: ["Frank Herbert"],
      language: "English",
      dateFinished: day("2026-06-01"),
    });
    await book(userId, "Sult", {
      status: ReadingStatus.READ,
      authors: ["Knut Hamsun"],
      language: "Norwegian",
      dateFinished: day("2026-07-01"),
    });
    await book(userId, "Last Year", { status: ReadingStatus.READ, authors: ["Old Friend"], dateFinished: day("2025-12-31") });
    await book(userId, "Reading Now", { status: ReadingStatus.READING, authors: ["New"] });
    await book(otherId, "Not Mine", { status: ReadingStatus.READ, dateFinished: day("2026-05-01") });

    const entries = await bingoEntries(userId, 2026, "UTC");
    const byTitle = Object.fromEntries(entries.map((e) => [e.book.title, e]));
    expect(Object.keys(byTitle).sort()).toEqual(["Children of Dune", "Dune", "Sult"]);
    expect(byTitle["Dune"]).toMatchObject({
      day: "2026-03-05",
      startDay: "2026-03-01",
      reread: true,
      rating: 10,
      quotes: 1,
      newAuthor: false,
      authorTwice: true,
      usualLanguage: "English",
    });
    expect(byTitle["Dune"].book.id).toBe(dune.id);
    expect(byTitle["Children of Dune"]).toMatchObject({ reread: false, newAuthor: false, authorTwice: true });
    expect(byTitle["Sult"]).toMatchObject({ newAuthor: true, authorTwice: false });

    expect(await bingoYears(userId, 2027, "UTC")).toEqual([2027, 2026, 2025, 2019]);
  });

  it("counts a re-read in the year from a past read, while the book is being read again", async () => {
    await book(userId, "Again", {
      status: ReadingStatus.READING,
      authors: ["A"],
      timesRead: 2,
      reads: {
        create: [
          { dateFinished: day("2020-01-01") },
          { dateStarted: day("2026-01-02"), dateFinished: day("2026-01-20") },
        ],
      },
    });
    const [e] = await bingoEntries(userId, 2026, "UTC");
    expect(e).toMatchObject({ day: "2026-01-20", startDay: "2026-01-02", reread: true });
  });
});

describe("the card's actions", () => {
  it("deal a card of the reader's own, swap a square, and put the year's back", async () => {
    await dealBingoCard(2026);
    const dealt = (await cards())["2026"];
    expect(dealt).toHaveLength(24);

    const spare = (await import("@/lib/bingo")).spareSquares(dealt)[0].key;
    await swapBingoSquare(2026, dealt[3], spare);
    expect((await cards())["2026"][3]).toBe(spare);

    // A swap of the year's card makes it the reader's own.
    const year = yearCard(2025);
    const other = (await import("@/lib/bingo")).spareSquares(year)[0].key;
    await swapBingoSquare(2025, year[0], other);
    expect((await cards())["2025"]).toEqual([other, ...year.slice(1)]);

    // Nonsense changes nothing.
    await swapBingoSquare(2026, "nope", spare);
    await swapBingoSquare("x", dealt[0], spare);
    expect((await cards())["2026"][3]).toBe(spare);

    await resetBingoCard(2026);
    expect(Object.keys(await cards())).toEqual(["2025"]);
  });

  it("need a signed-in reader", async () => {
    currentUserId = null;
    await expect(dealBingoCard(2026)).rejects.toThrow();
  });
});
