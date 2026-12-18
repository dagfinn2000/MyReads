import { ReadingStatus } from "@/lib/enums";
import { prisma } from "@/lib/prisma";
import { calendarDay } from "@/lib/dates";
import { readerPrefs } from "@/lib/reading-log-write";
import { apiBook, apiBookSelect, apiJson, withApiKey } from "@/lib/api-v1";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/reading — the books being read now, the one read most
 * recently first, as Now reading orders them. Each has `lastRead`, the
 * day its newest log entry is on (or null with none).
 */
export async function GET(req: Request) {
  return withApiKey(req, {}, async ({ userId }) => {
    const [prefs, books] = await Promise.all([
      readerPrefs(userId),
      prisma.book.findMany({
        where: { userId, status: ReadingStatus.READING },
        select: {
          ...apiBookSelect,
          progress: { orderBy: [{ date: "desc" }, { page: "desc" }], take: 1, select: { date: true } },
        },
      }),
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
