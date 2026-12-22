import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { knownRecommenders } from "@/lib/recommended-query";
import { knownSeries } from "@/lib/series-names-query";

/** The names the book form suggests: each spelling once, as the reader
 *  wrote it, whatever the database makes of capitals, spaces and accents. */
const USER = "form-suggestions-user";
const OTHER = "form-suggestions-other";

const NAMES = ["Mum", "mum", "Mum ", "Zoë", "Zoe", "Åse", "Ase", "Bjørn", "Mum", "Zoë"];

beforeAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [USER, OTHER] } } });
  await prisma.user.createMany({
    data: [USER, OTHER].map((id) => ({ id, username: id, passwordHash: "x" })),
  });
  await prisma.book.createMany({
    data: [
      ...NAMES.map((name, i) => ({ userId: USER, title: `Book ${i}`, authors: ["A"], recommendedBy: name, seriesName: name })),
      { userId: USER, title: "Neither", authors: ["A"] },
      { userId: OTHER, title: "Not mine", authors: ["A"], recommendedBy: "Stranger", seriesName: "Strange" },
    ],
  });
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [USER, OTHER] } } });
  await prisma.$disconnect();
});

describe("the book form's suggestions", () => {
  const spellings = [...new Set(NAMES)];

  it("lists every recommender once, A to Z", async () => {
    const names = await knownRecommenders(USER);
    expect(names).toHaveLength(spellings.length);
    expect(new Set(names)).toEqual(new Set(spellings));
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "en")));
  });

  it("lists every series once, in the order the database puts them", async () => {
    const names = await knownSeries(USER);
    expect(new Set(names)).toEqual(new Set(spellings));
    // As the form's list was made before, book by book.
    const rows = await prisma.book.findMany({
      where: { userId: USER, seriesName: { not: null } },
      select: { seriesName: true },
      distinct: ["seriesName"],
      orderBy: { seriesName: "asc" },
    });
    expect(names).toEqual(rows.map((r) => r.seriesName));
  });
});
