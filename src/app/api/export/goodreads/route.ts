import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { noSessionResponse } from "@/lib/database-health";
import { goodreadsCsv } from "@/lib/csv-export";
import { dayKey } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { parsePreferences } from "@/lib/preferences";
import { loadedAsSubresource, refusedResponse } from "@/lib/request-site";

/**
 * GET /api/export/goodreads — the signed-in reader's library as a CSV file
 * in Goodreads' export layout (lib/csv-export.ts), which Goodreads,
 * StoryGraph and MyReads' own import all read. Every book, oldest added
 * first. It isn't a backup, so it doesn't move the Backup card's date.
 *
 * Not as a picture or the like (lib/request-site.ts), as /api/export: a
 * page that names this address in an <img> would have the reader's
 * browser build the whole file on every look.
 */
export async function GET(req: Request) {
  if (loadedAsSubresource(req.headers)) return refusedResponse(req);

  const session = await auth();
  if (!session?.user?.id) return noSessionResponse();
  const userId = session.user.id;

  const [user, books] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { preferences: true } }),
    prisma.book.findMany({
      where: { userId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        title: true,
        authors: true,
        isbn: true,
        pageCount: true,
        publishedDate: true,
        format: true,
        ownership: true,
        seriesName: true,
        seriesNumber: true,
        status: true,
        statusKey: true,
        rating: true,
        review: true,
        dateFinished: true,
        timesRead: true,
        createdAt: true,
        tags: true,
        shelves: { select: { name: true }, orderBy: { name: "asc" } },
        notes: { select: { text: true, page: true, chapter: true }, orderBy: { createdAt: "asc" } },
        reads: { select: { dateFinished: true } },
      },
    }),
  ]);
  const prefs = parsePreferences(user?.preferences);
  const timeZone = prefs.timeZone || undefined;

  const csv = goodreadsCsv(books, { customStatuses: prefs.customStatuses, timeZone });
  const fileName = `myreads-for-goodreads-${dayKey(new Date(), timeZone)}.csv`;
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
