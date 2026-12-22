import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { noSessionResponse } from "@/lib/database-health";
import { goodreadsCsvHeader, goodreadsCsvLine } from "@/lib/csv-export";
import { dayKey } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { parsePreferences } from "@/lib/preferences";
import { downloadBusyResponse, endsWith, startDownload } from "@/lib/one-download";
import { loadedAsSubresource, refusedResponse } from "@/lib/request-site";

/** Books read from the database at once while the file is written. */
const BOOKS_PER_PAGE = 200;

const encoder = new TextEncoder();

const exportSelect = {
  id: true,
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
} satisfies Prisma.BookSelect;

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

  // One at a time for a reader (lib/one-download.ts).
  const release = startDownload(userId, "goodreads");
  if (!release) return downloadBusyResponse();
  try {
    return await goodreadsFile(userId, release);
  } catch (err) {
    release();
    throw err;
  }
}

async function goodreadsFile(userId: string, release: () => void): Promise<NextResponse> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { preferences: true } });
  const prefs = parsePreferences(user?.preferences);
  const timeZone = prefs.timeZone || undefined;
  const opts = { customStatuses: prefs.customStatuses, timeZone };

  // Written a page of books at a time as the client reads it: made whole,
  // the library and its text were held in memory at once.
  let after: string | undefined;
  let done = false;
  const csv = new ReadableStream<Uint8Array>(
    {
      start(controller) {
        controller.enqueue(encoder.encode(goodreadsCsvHeader()));
      },
      async pull(controller) {
        if (done) return;
        const page = await prisma.book.findMany({
          where: { userId },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: exportSelect,
          take: BOOKS_PER_PAGE,
          ...(after && { cursor: { id: after }, skip: 1 }),
        });
        if (page.length > 0) {
          controller.enqueue(encoder.encode(page.map((b) => goodreadsCsvLine(b, opts)).join("")));
          after = page[page.length - 1].id;
        }
        if (page.length < BOOKS_PER_PAGE) {
          done = true;
          controller.close();
        }
      },
    },
    { highWaterMark: 0 },
  );
  const fileName = `myreads-for-goodreads-${dayKey(new Date(), timeZone)}.csv`;
  return new NextResponse(endsWith(csv, release), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
