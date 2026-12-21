import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/auth";
import { noSessionResponse } from "@/lib/database-health";
import { prisma } from "@/lib/prisma";
import { loadedAsSubresource, refusedResponse } from "@/lib/request-site";
import { byWord, flashcardsText } from "@/lib/words";

/**
 * GET /api/words/flashcards?book=<id>: one book's saved words as a
 * flashcard file (lib/words.ts), word and meaning a tab apart, as Anki and
 * Quizlet import. Without `book`: every saved word in the library.
 */

/** `attachment` with the name as typed (RFC 5987) and a plain fallback. */
function disposition(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "'");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/** Not as a picture or the like (lib/request-site.ts), as the other
 *  downloads. */
export async function GET(req: NextRequest) {
  if (loadedAsSubresource(req.headers)) return refusedResponse(req);

  const session = await auth();
  if (!session?.user?.id) return noSessionResponse();
  const userId = session.user.id;

  const bookId = req.nextUrl.searchParams.get("book")?.slice(0, 64) ?? null;
  const book = bookId ? await prisma.book.findFirst({ where: { id: bookId, userId }, select: { title: true } }) : null;
  if (bookId && !book) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const words = await prisma.bookWord.findMany({
    where: bookId ? { bookId } : { book: { userId } },
    select: { id: true, word: true, meaning: true, page: true, book: { select: { id: true, title: true } } },
  });
  // A book's own file needn't name the book on every card.
  const cards = flashcardsText(byWord(bookId ? words.map(({ book: _book, ...w }) => w) : words));
  const name = book ? `${book.title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "Book"} - words.txt` : "MyReads words.txt";

  return new NextResponse(cards, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": disposition(name),
      "Cache-Control": "no-store",
    },
  });
}
