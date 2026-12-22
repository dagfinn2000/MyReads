import { prisma } from "@/lib/prisma";
import { tidyRecommender } from "@/lib/recommended";
import { friendsOf } from "@/lib/friends";

/**
 * Everyone the reader's books name as recommending them, A to Z: what the
 * form suggests, what More filters offers and what a newly typed name is
 * matched against, so it's spelt the way the reader already spells it.
 */
export async function knownRecommenders(userId: string): Promise<string[]> {
  // Grouped, not `distinct`, which brings every book's name over to drop
  // the repeats here.
  const rows = await prisma.book.groupBy({
    by: ["recommendedBy"],
    where: { userId, recommendedBy: { not: null } },
  });
  return rows.flatMap((r) => r.recommendedBy ?? []).sort((a, b) => a.localeCompare(b, "en"));
}

/** The column to write for a form's Recommended by box: undefined where it
 *  wasn't sent, so it stays as it was. */
export async function recommenderColumn(
  userId: string,
  typed: string | null | undefined,
): Promise<{ recommendedBy?: string | null }> {
  if (typed === undefined) return {};
  if (!typed) return { recommendedBy: null };
  return { recommendedBy: tidyRecommender(typed, await knownRecommenders(userId)) };
}

/** What the form's Recommended by box suggests: the names the reader has
 *  used, and their friends, A to Z, each name once. */
export async function recommenderSuggestions(userId: string): Promise<string[]> {
  const [known, friends] = await Promise.all([knownRecommenders(userId), friendsOf(userId)]);
  const seen = new Set(known.map((k) => k.toLocaleLowerCase("en")));
  const more = friends.map((f) => f.username).filter((u) => !seen.has(u.toLocaleLowerCase("en")));
  return [...known, ...more].sort((a, b) => a.localeCompare(b, "en"));
}
