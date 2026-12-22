import type { Prisma } from "@prisma/client";
import { challengeQuery } from "@/lib/challenges";
import { tagList } from "@/lib/library-filters";
import { canonicalViewQueryFromString } from "@/lib/saved-views";
import { smartRulesQuery } from "@/lib/smart-shelves";

/**
 * What names a tag in its filters, so renaming the tag can take them
 * along: smart shelves' rules, saved views and challenges. Left behind,
 * one that asks for the tag goes empty, and one that leaves the tag out
 * takes in the very books it was keeping off, on a shelf friends may see.
 */

/**
 * A library query with the tag `from` called `to`, among the tags it asks
 * for and the ones it leaves out, or null when it names no such tag.
 *
 * Merging two tags can leave a query asking for and leaving out the same
 * one. The library reads that as only leaving it out, which would let in
 * nearly everything, so the tag asked for keeps its old name, which no
 * book has now.
 */
export function withTagRenamed(query: string, from: string, to: string): string | null {
  const params = new URLSearchParams(query);
  const asked = tagList(params.get("tag") ?? "");
  const leftOut = tagList(params.get("notTag") ?? "");
  if (!asked.includes(from) && !leftOut.includes(from)) return null;

  const renamed = (tags: string[]) => [...new Set(tags.map((t) => (t === from ? to : t)))];
  const newLeftOut = renamed(leftOut);
  const newAsked = renamed(asked).map((t) => (t === to && newLeftOut.includes(to) ? from : t));
  if (newAsked.length > 0) params.set("tag", newAsked.join(","));
  if (newLeftOut.length > 0) params.set("notTag", newLeftOut.join(","));
  return params.toString();
}

/** Every smart shelf, saved view and challenge of the reader's that names
 *  `from`, changed to name `to`. */
export async function renameTagInFilters(
  tx: Prisma.TransactionClient,
  userId: string,
  from: string,
  to: string,
): Promise<void> {
  // "tag=" is in "notTag=" too, but for its capital.
  const naming = { contains: "tag=", mode: "insensitive" } as const;

  const shelves = await tx.smartShelf.findMany({
    where: { userId, rules: naming },
    select: { id: true, rules: true },
  });
  for (const { id, rules } of shelves) {
    const next = withTagRenamed(rules, from, to);
    if (next !== null) await tx.smartShelf.update({ where: { id }, data: { rules: smartRulesQuery(next) } });
  }

  const views = await tx.savedView.findMany({
    where: { userId, query: naming },
    select: { id: true, query: true },
  });
  for (const { id, query } of views) {
    const next = withTagRenamed(query, from, to);
    if (next !== null) await tx.savedView.update({ where: { id }, data: { query: canonicalViewQueryFromString(next) } });
  }

  const challenges = await tx.challenge.findMany({
    where: { userId, query: naming },
    select: { id: true, query: true },
  });
  for (const { id, query } of challenges) {
    const next = withTagRenamed(query, from, to);
    if (next !== null) await tx.challenge.update({ where: { id }, data: { query: challengeQuery(next) } });
  }
}
