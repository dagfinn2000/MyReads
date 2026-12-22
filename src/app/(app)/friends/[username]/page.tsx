import Link from "next/link";
import { notFound } from "next/navigation";
import { READING_SHOWN } from "@/lib/page-limits";
import { CalendarDays, ChevronRight, LibraryBig, Search, Sparkles } from "lucide-react";
import { ShelfMark } from "@/components/shelf-mark";
import { prisma } from "@/lib/prisma";
import { getPreferences, signedInUser } from "@/lib/current-user";
import { formatDate, formatNumber } from "@/lib/display";
import { ReadingStatus } from "@/lib/enums";
import { friendByName } from "@/lib/friends";
import { FINISHED_SHOWN, ownerPrefs, sharedShelves, sharesAnything } from "@/lib/shelf-sharing";
import { calendarDay } from "@/lib/dates";
import { BookCover } from "@/components/book-card";
import { FriendAvatar } from "@/components/friend-avatar";
import { FriendBookGrid, FriendBookTile } from "@/components/friend-books";
import { FriendCrumb, friendHref } from "@/components/friend-header";
import { RemoveFriendButton } from "@/components/friends-controls";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export const dynamic = "force-dynamic";

/** How many covers a shared shelf shows on the friend's page. */
const SHELF_PEEK = 5;

const BOOK_SELECT = {
  id: true,
  title: true,
  authors: true,
  coverUrl: true,
  pageCount: true,
  currentPage: true,
} as const;

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  return { title: `${decodeURIComponent(username)} · Friends · MyReads` };
}

/**
 * One friend's page: what they share and nothing else (lib/sharing.ts,
 * lib/shelf-sharing.ts). Anyone who isn't the reader's friend, or no reader
 * at all, is "not found", so the address says nothing about who uses this
 * server.
 */
export default async function FriendPage({ params }: { params: Promise<{ username: string }> }) {
  const { id: userId } = await signedInUser();
  const friend = await friendByName(userId, decodeURIComponent((await params).username));
  if (!friend) notFound();
  const [prefs, shelves] = await Promise.all([getPreferences(), sharedShelves(userId, friend)]);
  const href = (id: string) => friendHref.book(friend.username, id);

  const [reading, readingCount, finished, libraryCount, peeks, years] = await Promise.all([
    // The newest READING_SHOWN of them (lib/page-limits.ts).
    friend.sharing.reading
      ? prisma.book.findMany({
          where: { userId: friend.id, status: ReadingStatus.READING },
          select: BOOK_SELECT,
          orderBy: [{ dateStarted: { sort: "desc", nulls: "last" } }, { updatedAt: "desc" }, { id: "asc" }],
          take: READING_SHOWN,
        })
      : [],
    friend.sharing.reading ? prisma.book.count({ where: { userId: friend.id, status: ReadingStatus.READING } }) : 0,
    friend.sharing.reading
      ? prisma.book.findMany({
          where: { userId: friend.id, status: ReadingStatus.READ, dateFinished: { not: null } },
          select: { ...BOOK_SELECT, dateFinished: true },
          orderBy: { dateFinished: "desc" },
          take: FINISHED_SHOWN,
        })
      : [],
    friend.sharing.library ? prisma.book.count({ where: { userId: friend.id } }) : 0,
    Promise.all(
      shelves.map(async (shelf) => {
        const [count, books] = await Promise.all([
          prisma.book.count({ where: shelf.where }),
          prisma.book.findMany({
            where: shelf.where,
            select: { id: true, title: true, coverUrl: true, authors: true },
            orderBy: { updatedAt: "desc" },
            take: SHELF_PEEK,
          }),
        ]);
        return { ...shelf, count, books };
      }),
    ),
    friend.sharing.year ? finishYears(friend.id) : [],
  ]);

  return (
    <div className="mx-auto grid max-w-4xl gap-6">
      <FriendCrumb href="/friends" label="Friends" />
      <div className="flex flex-wrap items-center gap-4">
        <FriendAvatar username={friend.username} className="size-14 text-xl" />
        <div className="grid min-w-0 flex-1 gap-0.5">
          <h1 className="truncate text-2xl font-semibold tracking-tight">{friend.username}</h1>
          <p className="text-sm text-muted-foreground">Friends since {formatDate(friend.since, prefs)}</p>
        </div>
        <RemoveFriendButton friendId={friend.id} username={friend.username} />
      </div>

      {!sharesAnything(friend, shelves) && (
        <p className="text-sm text-muted-foreground">
          {friend.username} isn’t sharing any of their reading with you just now.
        </p>
      )}

      {friend.sharing.reading && (
        <Card>
          <CardHeader>
            <CardTitle>Reading now</CardTitle>
          </CardHeader>
          <CardContent>
            {reading.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing at the moment.</p>
            ) : (
              <FriendBookGrid label={`${friend.username} is reading`}>
                {reading.map((book) => (
                  <li key={book.id}>
                    <FriendBookTile book={book} reading href={href(book.id)} />
                  </li>
                ))}
              </FriendBookGrid>
            )}
            {readingCount > reading.length && (
              <p className="mt-3 text-sm text-muted-foreground">
                And {formatNumber(readingCount - reading.length, prefs)} more.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {friend.sharing.reading && finished.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Finished lately</CardTitle>
          </CardHeader>
          <CardContent>
            <FriendBookGrid label={`${friend.username} finished lately`}>
              {finished.map((book) => (
                <li key={book.id}>
                  <FriendBookTile
                    book={book}
                    href={href(book.id)}
                    note={`Finished ${formatDate(book.dateFinished, prefs)}`}
                  />
                </li>
              ))}
            </FriendBookGrid>
          </CardContent>
        </Card>
      )}

      {peeks.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Shelves {friend.username} shares</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-1 sm:grid-cols-2">
              {peeks.map((shelf) => (
                <li key={shelf.id}>
                  <Link
                    href={friendHref.shelf(friend.username, shelf.id)}
                    prefetch={false}
                    className="friend-link flex items-center gap-3 rounded-lg p-2 hover:bg-accent/60 focus-visible:bg-accent/60"
                  >
                    <span className="flex h-14 w-24 shrink-0 items-end" aria-hidden>
                      {shelf.books.map((book, i) => (
                        // A little row of covers, each tucked under the one before.
                        <span
                          key={book.id}
                          className="relative w-9 shrink-0"
                          style={{ marginLeft: i === 0 ? 0 : "-1.45rem", zIndex: SHELF_PEEK - i }}
                        >
                          <BookCover book={book} className="cover-shadow aspect-[2/3] w-full rounded-[3px]" />
                        </span>
                      ))}
                    </span>
                    <span className="grid min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 truncate font-medium">
                        {shelf.emoji || shelf.colour ? (
                          <ShelfMark look={shelf} />
                        ) : (
                          shelf.smart && <Sparkles aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                        )}
                        <span className="truncate">{shelf.name}</span>
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {formatNumber(shelf.count, prefs)} book{shelf.count === 1 ? "" : "s"}
                      </span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {years.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{friend.username}’s years in books</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            <p className="text-sm text-muted-foreground">
              Each year’s books, numbers and reading calendar, and the year played back as a story.
            </p>
            <ul className="flex flex-wrap gap-2" aria-label={`${friend.username}’s years in books`}>
              {years.map((year, i) => (
                <li key={year}>
                  <Button asChild size="sm" variant={i === 0 ? "default" : "outline"}>
                    <Link href={friendHref.year(friend.username, year)} prefetch={false}>
                      {i === 0 && <CalendarDays data-slot="icon" />}
                      {year}
                    </Link>
                  </Button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {friend.sharing.library && (
        <Card>
          <CardHeader>
            <CardTitle>{friend.username}’s library</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            <form action={friendHref.library(friend.username)} className="flex flex-wrap gap-2" role="search">
              <Input
                name="q"
                type="search"
                aria-label={`Search ${friend.username}’s library`}
                placeholder="Title or author"
                className="max-w-64"
              />
              <Button type="submit" variant="outline">
                <Search data-slot="icon" />
                Search
              </Button>
              <Button asChild variant="ghost">
                <Link href={friendHref.library(friend.username)}>
                  <LibraryBig data-slot="icon" />
                  All {formatNumber(libraryCount, prefs)} book{libraryCount === 1 ? "" : "s"}
                </Link>
              </Button>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/** The years a friend finished books in (on a known day, in their own time
 *  zone), newest first: the years their year in review has something for. */
async function finishYears(ownerId: string): Promise<number[]> {
  const [{ timeZone }, books, reads] = await Promise.all([
    ownerPrefs(ownerId),
    prisma.book.findMany({
      where: { userId: ownerId, status: ReadingStatus.READ, dateFinished: { not: null } },
      select: { dateFinished: true },
    }),
    prisma.read.findMany({
      where: { book: { userId: ownerId }, dateFinished: { not: null } },
      select: { dateFinished: true },
    }),
  ]);
  const years = new Set<number>();
  for (const { dateFinished } of [...books, ...reads]) years.add(Number(calendarDay(dateFinished!, timeZone).slice(0, 4)));
  return [...years].sort((a, b) => b - a);
}
