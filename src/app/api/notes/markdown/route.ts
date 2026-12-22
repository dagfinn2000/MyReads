import { Readable } from "node:stream";
import JSZip from "jszip";
import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/auth";
import { noSessionResponse } from "@/lib/database-health";
import { prisma } from "@/lib/prisma";
import { parsePreferences, type Preferences } from "@/lib/preferences";
import { loadedAsSubresource, refusedResponse } from "@/lib/request-site";
import { pulledZip } from "@/lib/zip-download";
import { downloadBusyResponse, endsWith, startDownload } from "@/lib/one-download";
import { bookStatusName } from "@/lib/statuses";
import {
  bookNotesMarkdown,
  markdownFileName,
  uniqueNames,
  type MarkdownEntry,
} from "@/lib/notes-markdown";

/**
 * GET /api/notes/markdown?book=<id>: one book's notes and quotes as a
 * Markdown file (lib/notes-markdown.ts). Without `book`: a zip with a file
 * for every book that has any, ready to drop into an Obsidian vault.
 */

const bookFields = {
  id: true,
  title: true,
  authors: true,
  isbn: true,
  seriesName: true,
  seriesNumber: true,
  publishedDate: true,
  pageCount: true,
  status: true,
  statusKey: true,
  rating: true,
  dateStarted: true,
  dateFinished: true,
  tags: true,
  review: true,
} as const;

const entriesSelect = {
  notes: { select: { id: true, text: true, page: true, chapter: true, createdAt: true } },
  quotes: { select: { id: true, text: true, page: true, chapter: true, note: true, createdAt: true } },
} as const;

/** Books whose notes are read from the database at once while the zip is
 *  written. */
const BOOKS_PER_PAGE = 100;

type Entries = { notes: Omit<MarkdownEntry, "kind">[]; quotes: Omit<MarkdownEntry, "kind">[] };

function entriesOf(b: Entries): MarkdownEntry[] {
  return [
    ...b.notes.map((n) => ({ ...n, kind: "note" as const })),
    ...b.quotes.map((q) => ({ ...q, kind: "quote" as const })),
  ];
}

/** `attachment` with the name as typed (RFC 5987) and a plain fallback. */
function disposition(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "'");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/** Not as a picture or the like (lib/request-site.ts), as /api/export: a
 *  page that names this address in an <img> would have the reader's
 *  browser zip every note on every look. */
export async function GET(req: NextRequest) {
  if (loadedAsSubresource(req.headers)) return refusedResponse(req);

  const session = await auth();
  if (!session?.user?.id) return noSessionResponse();
  const userId = session.user.id;

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { preferences: true } });
  const prefs = parsePreferences(user?.preferences);
  const opts = { ratingStyle: prefs.ratingStyle, timeZone: prefs.timeZone || undefined };

  const bookId = req.nextUrl.searchParams.get("book");
  if (bookId) {
    const book = await prisma.book.findFirst({
      where: { id: bookId.slice(0, 64), userId },
      select: { ...bookFields, ...entriesSelect },
    });
    if (!book) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const body = bookNotesMarkdown({ ...book, statusName: bookStatusName(book, prefs) }, entriesOf(book), opts);
    return new NextResponse(body, {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": disposition(markdownFileName(book)),
        "Cache-Control": "no-store",
      },
    });
  }

  // One notes zip at a time for a reader (lib/one-download.ts).
  const done = startDownload(userId, "notes");
  if (!done) return downloadBusyResponse();
  try {
    return await notesZip(userId, prefs, opts, done);
  } catch (err) {
    done();
    throw err;
  }
}

async function notesZip(
  userId: string,
  prefs: Preferences,
  opts: { ratingStyle: Preferences["ratingStyle"]; timeZone: string | undefined },
  done: () => void,
): Promise<NextResponse> {
  // Every book with notes or quotes gets a file, written as the zip
  // reaches it: the books' notes are read a page at a time then, and the
  // zip is sent as it's made. Made whole, it was held in memory at once,
  // over 130 MB a download for a big library.
  const books = await prisma.book.findMany({
    where: { userId, OR: [{ notes: { some: {} } }, { quotes: { some: {} } }] },
    select: bookFields,
    orderBy: [{ title: "asc" }, { id: "asc" }],
  });
  const loaded = new Map<string, Entries>();
  const entriesFor = async (index: number): Promise<Entries> => {
    const id = books[index].id;
    if (!loaded.has(id)) {
      loaded.clear();
      const page = books.slice(index, index + BOOKS_PER_PAGE).map((b) => b.id);
      const rows = await prisma.book.findMany({ where: { id: { in: page }, userId }, select: { id: true, ...entriesSelect } });
      for (const row of rows) loaded.set(row.id, row);
    }
    return loaded.get(id) ?? { notes: [], quotes: [] };
  };
  const zip = new JSZip();
  const names = uniqueNames(books.map((b) => markdownFileName(b)));
  books.forEach((b, i) => {
    const file = async function* () {
      const body = bookNotesMarkdown({ ...b, statusName: bookStatusName(b, prefs) }, entriesOf(await entriesFor(i)), opts);
      yield Buffer.from(body);
    };
    zip.file(`MyReads notes/${names[i]}`, Readable.from(file()));
  });
  const body = endsWith(pulledZip(zip.generateInternalStream({ type: "uint8array", compression: "DEFLATE" })), done);
  const date = new Date().toISOString().slice(0, 10);
  return new NextResponse(body, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": disposition(`myreads-notes-${date}.zip`),
      "Cache-Control": "no-store",
    },
  });
}
