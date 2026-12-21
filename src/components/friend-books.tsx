import Link from "next/link";
import type { Book } from "@prisma/client";
import { BookCover } from "@/components/book-card";
import { fineText } from "@/lib/fine-type";
import { cn } from "@/lib/utils";

/** What a friend's book shows: never more than its catalogue side and
 *  where the friend is in it. */
export type FriendBook = Pick<Book, "id" | "title" | "authors" | "coverUrl" | "pageCount" | "currentPage">;

/**
 * A friend's book as a cover with its title under it, like the library's
 * covers-only view: a progress bar while they read it, and a line of
 * `note` ("Finished 3 May") when there is one. With `href` it opens the
 * book's page among the friend's books.
 */
export function FriendBookTile({
  book,
  note,
  href,
  reading = false,
}: {
  book: FriendBook;
  note?: string | null;
  href?: string;
  /** Being read now: shows how far along they are. */
  reading?: boolean;
}) {
  const progress =
    reading && book.pageCount && book.currentPage != null
      ? Math.min(1, Math.max(0, book.currentPage / book.pageCount))
      : null;
  const body = (
    <>
      <BookCover
        book={book}
        className="cover-shadow aspect-[2/3] w-full"
        // The reader's own choice of ribbon or bar shows where the friend is.
        reading={progress !== null ? { page: book.currentPage!, of: book.pageCount! } : null}
      />
      {progress !== null && (
        <div
          className="cover-bar h-1 rounded-full bg-muted"
          title={`Page ${book.currentPage} of ${book.pageCount}`}
        >
          <div className="h-full rounded-full bg-primary/80" style={{ width: `${progress * 100}%` }} />
        </div>
      )}
      <span className="grid gap-0.5">
        <span
          className={cn(
            "book-title-line line-clamp-2 font-heading text-xs",
            href ? "text-muted-foreground group-hover:text-foreground group-hover:underline" : "text-foreground",
          )}
        >
          {fineText(book.title)}
        </span>
        {book.authors.length > 0 && (
          <span className="line-clamp-1 text-[11px] text-muted-foreground">{book.authors.join(", ")}</span>
        )}
        {note && <span className="text-[11px] text-muted-foreground">{note}</span>}
      </span>
    </>
  );
  return href ? (
    <Link href={href} prefetch={false} className="lift-cover group flex flex-col gap-1.5">
      {body}
    </Link>
  ) : (
    <div className="flex flex-col gap-1.5">{body}</div>
  );
}

/** Covers in rows, as many across as fit. */
export function FriendBookGrid({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <ul aria-label={label} className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-x-4 gap-y-5">
      {children}
    </ul>
  );
}
