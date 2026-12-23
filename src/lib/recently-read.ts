import { ReadingStatus } from "@/lib/enums";
import { prisma } from "@/lib/prisma";

/**
 * The ids of up to `limit` books being read, the one read most recently
 * first: its newest log entry, or when it was started, as Now reading
 * orders them. Asked of the database so a library with thousands of books
 * being read costs no more than one with a few. `total` is how many there
 * are in all.
 */
export async function recentlyReadIds(userId: string, limit: number): Promise<{ ids: string[]; total: number }> {
  const [rows, total] = await Promise.all([
    prisma.$queryRaw<{ id: string }[]>`
      SELECT b."id"
      FROM "Book" b
      LEFT JOIN LATERAL (
        SELECT MAX(pe."date") AS last FROM "ProgressEntry" pe WHERE pe."bookId" = b."id"
      ) p ON true
      WHERE b."userId" = ${userId} AND b."status" = ${ReadingStatus.READING}::"ReadingStatus"
      ORDER BY COALESCE(p.last, b."dateStarted") DESC NULLS LAST, b."title" ASC, b."id" ASC
      LIMIT ${limit}
    `,
    prisma.book.count({ where: { userId, status: ReadingStatus.READING } }),
  ]);
  return { ids: rows.map((r) => r.id), total };
}
