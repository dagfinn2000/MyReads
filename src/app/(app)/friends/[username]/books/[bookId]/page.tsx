import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getPreferences, signedInUser } from "@/lib/current-user";
import { FORMAT_LABELS, formatDate, formatNumber } from "@/lib/display";
import { BookFormat, ReadingStatus } from "@/lib/enums";
import { friendByName } from "@/lib/friends";
import { findBookByIsbn, findBookByTitle } from "@/lib/library-match";
import { canSeeFriendBook } from "@/lib/shelf-sharing";
import { fineText } from "@/lib/fine-type";
import { BookCover } from "@/components/book-card";
import { BookDescription } from "@/components/book-description";
import { FriendCrumb, friendHref } from "@/components/friend-header";
import { AddFriendBook } from "@/components/friends-controls";
import { AskToBorrow } from "@/components/borrow-controls";
import { friendBookLending } from "@/lib/friend-loans";
import { Stars } from "@/components/stars";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return { title: "A friend’s book · MyReads" };
}

/**
 * One of a friend's books, when they share it (lib/shelf-sharing.ts
 * canSeeFriendBook): its catalogue details, where the friend is with it,
 * their rating and review if they share those, a way to put it in the
 * reader's own library, and for a copy the friend owns, a way to ask to
 * borrow it (lib/friend-loans.ts).
 */
export default async function FriendBookPage({
  params,
}: {
  params: Promise<{ username: string; bookId: string }>;
}) {
  const { id: userId } = await signedInUser();
  const { username, bookId } = await params;
  const friend = await friendByName(userId, decodeURIComponent(username));
  const id = decodeURIComponent(bookId);
  if (!friend || !(await canSeeFriendBook(userId, friend, id))) notFound();

  const [prefs, lending, book] = await Promise.all([
    getPreferences(),
    friendBookLending(userId, id),
    prisma.book.findUniqueOrThrow({
      where: { id },
      select: {
        id: true,
        title: true,
        authors: true,
        isbn: true,
        description: true,
        coverUrl: true,
        pageCount: true,
        publishedDate: true,
        seriesName: true,
        seriesNumber: true,
        format: true,
        status: true,
        currentPage: true,
        dateFinished: true,
        rating: true,
        review: true,
      },
    }),
  ]);
  const mine =
    (book.isbn ? await findBookByIsbn(userId, book.isbn) : null) ??
    (await findBookByTitle(userId, book.title, book.authors[0]));

  // Where they are in it is what "What I'm reading" shares: with that off,
  // a book on a shared shelf or in a shared library says nothing about it.
  const where = friend.sharing.reading ? whereTheyAre(friend.username, book, prefs) : null;
  const facts = [
    book.seriesName && `${book.seriesName}${book.seriesNumber != null ? ` #${book.seriesNumber}` : ""}`,
    book.pageCount && `${formatNumber(book.pageCount, prefs)} pages`,
    book.publishedDate && `Published ${book.publishedDate}`,
    book.format !== BookFormat.PHYSICAL && FORMAT_LABELS[book.format],
  ].filter(Boolean);

  return (
    <div className="mx-auto grid max-w-4xl gap-6">
      <FriendCrumb href={friendHref.page(friend.username)} label={friend.username} />
      <div className="grid gap-6 sm:grid-cols-[11rem_1fr]">
        <BookCover book={book} loading="eager" className="cover-shadow aspect-[2/3] w-40 sm:w-full" />
        <div className="grid content-start gap-3">
          <div className="grid gap-1">
            <h1 className="font-heading text-2xl font-semibold tracking-tight">{fineText(book.title)}</h1>
            {book.authors.length > 0 && <p className="text-muted-foreground">{book.authors.join(", ")}</p>}
            {facts.length > 0 && <p className="text-sm text-muted-foreground">{facts.join(" · ")}</p>}
          </div>
          {where && <p className="text-sm">{where}</p>}
          {friend.sharing.ratings && book.rating ? (
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">{friend.username}’s rating</span>
              <Stars value={book.rating} />
            </div>
          ) : null}
          <div className="flex flex-wrap items-start gap-2">
            {mine ? (
              <Button asChild variant="outline">
                <Link href={`/books/${mine.id}`}>In your library</Link>
              </Button>
            ) : (
              <AddFriendBook friend={friend.username} bookId={book.id} />
            )}
            {lending.lendable && !lending.out?.toMe && (
              <AskToBorrow friend={friend.username} bookId={book.id} asked={lending.asked} />
            )}
          </div>
          {lending.out?.toMe ? (
            <p className="text-sm">
              {friend.username} lent it to you on {formatDate(lending.out.lentAt, prefs)}
              {lending.out.dueAt ? `, to have back by ${formatDate(lending.out.dueAt, prefs)}.` : "."}
            </p>
          ) : (
            lending.lendable &&
            lending.out && <p className="text-sm text-muted-foreground">It’s lent out at the moment.</p>
          )}
        </div>
      </div>

      {friend.sharing.reviews && book.review && (
        <Card>
          <CardContent className="grid gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              {friend.username}’s review
            </h2>
            <p className="own-words whitespace-pre-wrap break-words">{book.review}</p>
          </CardContent>
        </Card>
      )}

      {book.description && (
        <Card>
          <CardContent>
            <BookDescription text={book.description} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/** "anna is reading it: page 120 of 300", "anna read it in May", ... */
function whereTheyAre(
  name: string,
  book: { status: ReadingStatus; currentPage: number | null; pageCount: number | null; dateFinished: Date | null },
  prefs: Parameters<typeof formatDate>[1],
): string {
  switch (book.status) {
    case ReadingStatus.READING:
      return book.currentPage != null && book.pageCount
        ? `${name} is reading it: page ${formatNumber(book.currentPage, prefs)} of ${formatNumber(book.pageCount, prefs)}.`
        : `${name} is reading it.`;
    case ReadingStatus.READ:
      return book.dateFinished ? `${name} finished it on ${formatDate(book.dateFinished, prefs)}.` : `${name} has read it.`;
    case ReadingStatus.DNF:
      return `${name} put it down.`;
    default:
      return `${name} wants to read it.`;
  }
}
