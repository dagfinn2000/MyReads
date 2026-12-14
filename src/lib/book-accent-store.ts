import { prisma } from "@/lib/prisma";
import { ReadingStatus } from "@/lib/enums";
import { coverArt } from "@/lib/cover-art";
import { cachedCoverFile } from "@/lib/rainbow";
import { knownCoverColour } from "@/lib/cover-colour-store";
import { bookAccent, hslHex, type BookAccent } from "@/lib/book-accent";

/**
 * The accent for the book this reader is reading (the accent "The book
 * you're reading"): of the books on Reading, the one logged most recently,
 * or else started most recently. Its cached cover's main colour, or the
 * colour its cover is drawn in. Null when nothing is being read, the
 * cover is grey or hasn't been read yet, or it's a remote picture: the
 * season's accent stands in (globals.css).
 */
export async function readingBookAccent(userId: string): Promise<BookAccent | null> {
  const reading = await prisma.book.findMany({
    where: { userId, status: ReadingStatus.READING },
    select: {
      title: true,
      coverUrl: true,
      dateStarted: true,
      updatedAt: true,
      progress: { orderBy: { date: "desc" }, take: 1, select: { date: true } },
    },
  });
  const when = (b: (typeof reading)[number]) =>
    Math.max(b.progress[0]?.date.getTime() ?? 0, b.dateStarted?.getTime() ?? 0);
  const book = reading.sort((a, b) => when(b) - when(a) || b.updatedAt.getTime() - a.updatedAt.getTime())[0];
  if (!book) return null;
  if (!book.coverUrl) {
    const art = coverArt(book.title);
    return bookAccent(hslHex(art.hue, art.saturation, art.lightness));
  }
  const file = cachedCoverFile(book.coverUrl);
  const colour = file ? await knownCoverColour(file) : null;
  return colour ? bookAccent(colour) : null;
}
