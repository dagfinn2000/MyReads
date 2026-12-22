import type { Prisma } from "@prisma/client";

/**
 * Holds one reader's capped list (saved views, invites, API keys and the
 * like) until the transaction ends, so counting it and adding to it can't
 * be split: requests sent all at once each counted room under the cap
 * before any of them added, and 10 invites became 70. The second one waits
 * here, then counts what the first one added. Each list and each reader has
 * its own lock, so nobody else is held up.
 *
 * Call it first in the transaction, then count. A unique-name clash inside
 * the transaction ends it, so catch P2002 around the transaction, not in it.
 */
export async function lockList(tx: Prisma.TransactionClient, list: string, ownerId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${list}:${ownerId}`}))`;
}
