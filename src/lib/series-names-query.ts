import { prisma } from "@/lib/prisma";

/** Every series name in the reader's library, A to Z, for the book form's
 *  suggestions. */
export async function knownSeries(userId: string): Promise<string[]> {
  const rows = await prisma.book.groupBy({
    by: ["seriesName"],
    where: { userId, seriesName: { not: null } },
    orderBy: { seriesName: "asc" },
  });
  return rows.flatMap((r) => r.seriesName || []);
}
