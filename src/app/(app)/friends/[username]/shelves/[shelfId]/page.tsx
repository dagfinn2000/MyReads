import { notFound } from "next/navigation";
import { Sparkles } from "lucide-react";
import { ShelfMark } from "@/components/shelf-mark";
import { prisma } from "@/lib/prisma";
import { getPreferences, signedInUser } from "@/lib/current-user";
import { formatNumber } from "@/lib/display";
import { friendByName } from "@/lib/friends";
import { sharedShelf } from "@/lib/shelf-sharing";
import { FriendBookGrid, FriendBookTile } from "@/components/friend-books";
import { FriendCrumb, friendHref } from "@/components/friend-header";

export const dynamic = "force-dynamic";
export const metadata = { title: "Shared shelf · MyReads" };

/** The most books a shared shelf shows; a smart shelf can hold a lot. */
const SHOWN = 300;

/** A shelf a friend shares: its books, by title. */
export default async function FriendShelfPage({
  params,
}: {
  params: Promise<{ username: string; shelfId: string }>;
}) {
  const { id: userId } = await signedInUser();
  const { username, shelfId } = await params;
  const friend = await friendByName(userId, decodeURIComponent(username));
  if (!friend) notFound();
  const shelf = await sharedShelf(userId, friend, decodeURIComponent(shelfId));
  if (!shelf) notFound();

  const [prefs, count, books] = await Promise.all([
    getPreferences(),
    prisma.book.count({ where: shelf.where }),
    prisma.book.findMany({
      where: shelf.where,
      select: { id: true, title: true, authors: true, coverUrl: true, pageCount: true, currentPage: true },
      orderBy: [{ title: "asc" }, { id: "asc" }],
      take: SHOWN,
    }),
  ]);

  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <FriendCrumb href={friendHref.page(friend.username)} label={friend.username} />
      <div className="grid gap-1">
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          {shelf.emoji || shelf.colour ? (
            <ShelfMark look={shelf} />
          ) : (
            shelf.smart && <Sparkles aria-hidden className="size-5 text-muted-foreground" />
          )}
          {shelf.name}
        </h1>
        <p className="text-sm text-muted-foreground">
          {shelf.smart ? "A smart shelf of " : "A shelf of "}
          {friend.username}’s · {formatNumber(count, prefs)} book{count === 1 ? "" : "s"}
          {count > SHOWN ? `, the first ${formatNumber(SHOWN, prefs)} by title shown` : ""}
        </p>
      </div>
      {books.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing on it just now.</p>
      ) : (
        <FriendBookGrid label={shelf.name}>
          {books.map((book) => (
            <li key={book.id}>
              <FriendBookTile book={book} href={friendHref.book(friend.username, book.id)} />
            </li>
          ))}
        </FriendBookGrid>
      )}
    </div>
  );
}
