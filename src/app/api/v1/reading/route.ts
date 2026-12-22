import { recentlyReadIds } from "@/lib/recently-read";
import { prisma } from "@/lib/prisma";
import { calendarDay } from "@/lib/dates";
import { readerPrefs } from "@/lib/reading-log-write";
import { apiBook, apiBookSelect, apiJson, withApiKey } from "@/lib/api-v1";

export const dynamic = "force-dynamic";

/** The most books one answer lists: past it, /api/v1/books?status=reading
 *  pages through them all. */
const API_READING_MAX = 100;

/**
 * GET /api/v1/reading — the books being read now, the one read most
 * recently first, as Now reading orders them, up to API_READING_MAX. Each has `lastRead`, the
 * day its newest log entry is on (or null with none).
 */
export async function GET(req: Request) {
  return withApiKey(req, {}, async ({ userId }) => {
    const [prefs, books] = await Promise.all([
      readerPrefs(userId),
      // The ones read most recently, at most API_READING_MAX.
      recentlyReadIds(userId, API_READING_MAX).then(({ ids }) =>
        prisma.book.findMany({
        where: { userId, id: { in: ids } },
        select: {
          ...apiBookSelect,
          progress: { orderBy: [{ date: "desc" }, { page: "desc" }], take: 1, select: { date: true } },
        },
      }),
      ),
    ]);
    const last = (b: (typeof books)[number]) => (b.progress[0]?.date ?? b.dateStarted)?.getTime() ?? 0;
    books.sort((a, b) => last(b) - last(a) || a.title.localeCompare(b.title));
    return apiJson({
      books: books.map((b) => ({
        ...apiBook(b, prefs),
        lastRead: b.progress[0] ? calendarDay(b.progress[0].date, prefs.timeZone) : null,
      })),
    });
  });
}
