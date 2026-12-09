import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getPreferences, signedInUser } from "@/lib/current-user";
import { formatDate } from "@/lib/display";
import { ReadingStatus } from "@/lib/enums";
import { friendByName } from "@/lib/friends";
import { FriendAvatar } from "@/components/friend-avatar";
import { FriendBookGrid, FriendBookTile } from "@/components/friend-books";
import { RemoveFriendButton } from "@/components/friends-controls";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

/** How many of the books a friend finished last their page shows. */
const FINISHED_SHOWN = 6;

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
 * One friend's page: what they share and nothing else (lib/sharing.ts).
 * Anyone who isn't the reader's friend, or no reader at all, is "not
 * found", so the address says nothing about who uses this server.
 */
export default async function FriendPage({ params }: { params: Promise<{ username: string }> }) {
  const { id: userId } = await signedInUser();
  const friend = await friendByName(userId, decodeURIComponent((await params).username));
  if (!friend) notFound();
  const prefs = await getPreferences();

  const [reading, finished] = friend.sharing.reading
    ? await Promise.all([
        prisma.book.findMany({
          where: { userId: friend.id, status: ReadingStatus.READING },
          select: BOOK_SELECT,
          orderBy: [{ dateStarted: { sort: "desc", nulls: "last" } }, { updatedAt: "desc" }],
        }),
        prisma.book.findMany({
          where: { userId: friend.id, status: ReadingStatus.READ, dateFinished: { not: null } },
          select: { ...BOOK_SELECT, dateFinished: true },
          orderBy: { dateFinished: "desc" },
          take: FINISHED_SHOWN,
        }),
      ])
    : [[], []];
  const sharesNothing = !friend.sharing.reading;

  return (
    <div className="mx-auto grid max-w-4xl gap-6">
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2">
          <Link href="/friends">
            <ArrowLeft data-slot="icon" />
            Friends
          </Link>
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <FriendAvatar username={friend.username} className="size-14 text-xl" />
        <div className="grid min-w-0 flex-1 gap-0.5">
          <h1 className="truncate text-2xl font-semibold tracking-tight">{friend.username}</h1>
          <p className="text-sm text-muted-foreground">Friends since {formatDate(friend.since, prefs)}</p>
        </div>
        <RemoveFriendButton friendId={friend.id} username={friend.username} />
      </div>

      {sharesNothing && (
        <p className="text-sm text-muted-foreground">
          {friend.username} isn’t sharing any of their reading with friends just now.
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
                    <FriendBookTile book={book} reading />
                  </li>
                ))}
              </FriendBookGrid>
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
                  <FriendBookTile book={book} note={`Finished ${formatDate(book.dateFinished, prefs)}`} />
                </li>
              ))}
            </FriendBookGrid>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
