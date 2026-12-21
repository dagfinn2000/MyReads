import { afterEach, describe, expect, it } from "vitest";
import { DAY_MS } from "@/lib/dates";
import { cachedLookup, forgetOldLookups } from "@/lib/metadata/cache";
import { prisma } from "@/lib/prisma";

/**
 * Forgetting old catalogue answers, against a real database: nothing else
 * takes a row out of the table while the server runs, so without this it
 * only grows, and holds every search made since it started.
 */

const source = `test-${Date.now()}`;

afterEach(async () => {
  await prisma.metadataCache.deleteMany({ where: { source } });
});

describe("forgetOldLookups", () => {
  it("deletes answers a month old, and keeps the ones a lookup can still fall back on", async () => {
    for (const q of ["fresh", "a week old", "a month old"]) await cachedLookup(source, q, async () => [q]);
    const fetched = (q: string, daysAgo: number) =>
      prisma.metadataCache.update({
        where: { source_query: { source, query: q } },
        data: { expiresAt: new Date(Date.now() + (7 - daysAgo) * DAY_MS) },
      });
    await fetched("a week old", 8);
    await fetched("a month old", 30);

    await forgetOldLookups(new Date());

    const left = await prisma.metadataCache.findMany({ where: { source }, select: { query: true } });
    expect(left.map((r) => r.query).sort()).toEqual(["a week old", "fresh"]);
    // Its catalogue down, last week's answer still does.
    expect(await cachedLookup(source, "a week old", async () => null)).toEqual(["a week old"]);
  });
});
