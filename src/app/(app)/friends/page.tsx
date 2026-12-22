import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getPreferences, signedInUser } from "@/lib/current-user";
import { formatDate } from "@/lib/display";
import { ReadingStatus } from "@/lib/enums";
import { friendRequests, friendsOf, invitesEnabled, usableInvite } from "@/lib/friends";
import { inviteLeft } from "@/lib/friends-rules";
import { parseSharing } from "@/lib/sharing";
import { searchParam } from "@/lib/utils";
import { fineText } from "@/lib/fine-type";
import { lendingWithFriends } from "@/lib/friend-loans";
import { dueText, loanDue } from "@/lib/loans";
import { cn } from "@/lib/utils";
import { FriendAvatar } from "@/components/friend-avatar";
import { BookCover } from "@/components/book-card";
import { AnswerBorrowAsk, CancelBorrowAsk } from "@/components/borrow-controls";
import {
  AddFriendForm,
  AnswerRequest,
  CancelRequest,
  InviteLinks,
  InviteOffer,
  SharingSettings,
  ShelfSharingList,
} from "@/components/friends-controls";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";
export const metadata = { title: "Friends · MyReads" };

/**
 * Friends: the readers on this server this reader shares with, the requests
 * and asks to borrow waiting either way, books lent between them, invite
 * links for someone new, and what friends can see. Each friend opens their
 * own page (friends/[username]).
 */
export default async function FriendsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id: userId } = await signedInUser();
  const token = searchParam((await searchParams).invite);
  const now = new Date();

  const shelfSelect = {
    id: true,
    name: true,
    sharing: true,
    shares: { select: { friendId: true } },
    emoji: true,
    colour: true,
  } as const;
  const [friends, requests, me, invites, offer, prefs, hand, smart, lending] = await Promise.all([
    friendsOf(userId),
    friendRequests(userId),
    prisma.user.findUnique({ where: { id: userId }, select: { sharing: true } }),
    invitesEnabled()
      ? prisma.invite.findMany({
          where: { userId, expiresAt: { gt: now } },
          select: { id: true, expiresAt: true },
          orderBy: { createdAt: "desc" },
        })
      : null,
    token ? usableInvite(token) : null,
    getPreferences(),
    prisma.shelf.findMany({ where: { userId }, select: shelfSelect }),
    prisma.smartShelf.findMany({ where: { userId }, select: shelfSelect }),
    lendingWithFriends(userId),
  ]);
  const timeZone = prefs.timeZone || undefined;
  const due = (dueAt: Date | null) => {
    if (!dueAt) return null;
    const d = loanDue(dueAt, now, timeZone);
    return { text: `due back ${formatDate(dueAt, prefs)}, ${dueText(d)}`, overdue: d.kind === "overdue" };
  };
  const anyLending = lending.lentToMe.length + lending.lentOut.length + lending.asksOut.length > 0;
  const shelves = [
    ...hand.map((s) => ({ ...s, smart: false })),
    ...smart.map((s) => ({ ...s, smart: true })),
  ]
    .sort((a, b) => a.name.localeCompare(b.name, prefs.sortAlphabet || undefined))
    .map((s) => ({
      id: s.id,
      name: s.name,
      smart: s.smart,
      sharing: s.sharing,
      chosen: s.shares.map((share) => share.friendId),
      emoji: s.emoji,
      colour: s.colour,
    }));

  // What each friend who shares it is reading, newest start first.
  const sharingReading = friends.filter((f) => f.sharing.reading).map((f) => f.id);
  const reading = sharingReading.length
    ? await prisma.book.findMany({
        where: { userId: { in: sharingReading }, status: ReadingStatus.READING },
        select: { userId: true, title: true },
        orderBy: [{ dateStarted: { sort: "desc", nulls: "last" } }, { updatedAt: "desc" }],
      })
    : [];
  const readingBy = new Map<string, string[]>();
  for (const book of reading) readingBy.set(book.userId, [...(readingBy.get(book.userId) ?? []), book.title]);

  return (
    <div className="mx-auto grid max-w-3xl grid-cols-1 gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Friends</h1>

      {token && (
        <Card>
          <CardHeader>
            <CardTitle>{offer ? `${offer.inviter} invited you` : "Invite link"}</CardTitle>
          </CardHeader>
          <CardContent>
            {offer && offer.userId !== userId ? (
              <InviteOffer token={offer.id} inviter={offer.inviter} />
            ) : (
              <p className="text-sm text-muted-foreground">
                {offer
                  ? "That’s your own invite link. Send it to the person you want to invite."
                  : "That invite link has been used, cancelled or has expired."}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {requests.incoming.length + lending.asksIn.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Waiting for you</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-3">
              {requests.incoming.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-3">
                  <FriendAvatar username={r.username} />
                  <span className="min-w-40 flex-1">
                    <span className="font-medium">{r.username}</span>{" "}
                    <span className="text-muted-foreground">wants to be friends</span>
                  </span>
                  <AnswerRequest id={r.id} username={r.username} />
                </li>
              ))}
              {lending.asksIn.map((ask) => {
                const out = ask.book.loans[0];
                return (
                  <li key={ask.id} className="flex flex-wrap items-center gap-3">
                    <FriendAvatar username={ask.requester.username} />
                    <span className="min-w-40 flex-1">
                      <span className="font-medium">{ask.requester.username}</span>{" "}
                      <span className="text-muted-foreground">would like to borrow</span>{" "}
                      <Link href={`/books/${ask.book.id}`} prefetch={false} className="font-medium underline-offset-2 hover:underline">
                        {fineText(ask.book.title)}
                      </Link>
                      {out && (
                        <span className="block text-xs text-muted-foreground">
                          It’s lent to {out.borrower} right now.
                        </span>
                      )}
                    </span>
                    <AnswerBorrowAsk
                      id={ask.id}
                      username={ask.requester.username}
                      title={ask.book.title}
                      lentOut={!!out}
                    />
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Your friends</CardTitle>
          {friends.length === 0 && (
            <CardDescription>
              No one yet. Ask someone who uses this server by their username,
              or invite someone new below.
            </CardDescription>
          )}
        </CardHeader>
        {friends.length > 0 && (
          <CardContent>
            <ul className="grid gap-1 sm:grid-cols-2">
              {friends.map((friend) => {
                const titles = readingBy.get(friend.id) ?? [];
                return (
                  <li key={friend.id}>
                    <Link
                      href={`/friends/${encodeURIComponent(friend.username)}`}
                      prefetch={false}
                      className="friend-link flex items-center gap-3 rounded-lg p-2 hover:bg-accent/60 focus-visible:bg-accent/60"
                    >
                      <FriendAvatar username={friend.username} />
                      <span className="grid min-w-0 flex-1">
                        <span className="truncate font-medium">{friend.username}</span>
                        <span className="truncate text-xs text-muted-foreground">
                          {titles.length > 0
                            ? `Reading ${fineText(titles[0])}${titles.length > 1 ? ` and ${titles.length - 1} more` : ""}`
                            : `Friends since ${formatDate(friend.since, prefs)}`}
                        </span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        )}
      </Card>

      {anyLending && (
        <Card id="lending" className="scroll-mt-20">
          <CardHeader>
            <CardTitle>Lent between friends</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-5">
            {lending.lentToMe.length > 0 && (
              <LoanList heading="Lent to you">
                {lending.lentToMe.map((loan) => {
                  const d = due(loan.dueAt);
                  const owner = loan.book.user.username;
                  return (
                    <LoanRow
                      key={loan.id}
                      book={loan.book}
                      href={
                        loan.borrowerBookId
                          ? `/books/${loan.borrowerBookId}`
                          : `/friends/${encodeURIComponent(owner)}/books/${loan.book.id}`
                      }
                      line={`from ${owner}, since ${formatDate(loan.lentAt, prefs)}`}
                      due={d}
                    />
                  );
                })}
              </LoanList>
            )}
            {lending.lentOut.length > 0 && (
              <LoanList heading="You lent">
                {lending.lentOut.map((loan) => (
                  <LoanRow
                    key={loan.id}
                    book={loan.book}
                    href={`/books/${loan.book.id}`}
                    line={`to ${loan.borrowerUser?.username ?? loan.borrower}, since ${formatDate(loan.lentAt, prefs)}`}
                    due={due(loan.dueAt)}
                  />
                ))}
              </LoanList>
            )}
            {lending.asksOut.length > 0 && (
              <LoanList heading="You asked to borrow">
                {lending.asksOut.map((ask) => (
                  <LoanRow
                    key={ask.id}
                    book={ask.book}
                    href={`/friends/${encodeURIComponent(ask.book.user.username)}/books/${ask.book.id}`}
                    line={`from ${ask.book.user.username}, asked ${formatDate(ask.createdAt, prefs)}`}
                  >
                    <CancelBorrowAsk bookId={ask.book.id} title={ask.book.title} />
                  </LoanRow>
                ))}
              </LoanList>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Add a friend</CardTitle>
          <CardDescription>
            Friends see what you choose to share below, and you see what they
            share. Either of you can stop being friends at any time.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <AddFriendForm />
          {requests.outgoing.length > 0 && (
            <div className="grid gap-2">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                Asked, no answer yet
              </h3>
              <ul className="grid gap-1">
                {requests.outgoing.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 text-sm">
                    <FriendAvatar username={r.username} className="size-7 text-xs" />
                    <span className="min-w-0 flex-1 truncate">
                      {r.username}{" "}
                      <span className="text-muted-foreground">
                        · asked {formatDate(r.createdAt, prefs)}
                      </span>
                    </span>
                    <CancelRequest id={r.id} username={r.username} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>

      {invites && (
        <Card id="invite" className="scroll-mt-20">
          <CardHeader>
            <CardTitle>Invite someone</CardTitle>
            <CardDescription>
              Someone who isn’t on this server yet can make an account with an
              invite link, even if sign-ups are closed. You’ll be friends as
              soon as they have. Each link works once, for a week.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <InviteLinks
              invites={invites.map((invite) => ({ token: invite.id, left: inviteLeft(invite.expiresAt, now) }))}
            />
          </CardContent>
        </Card>
      )}

      <Card id="sharing" className="scroll-mt-20">
        <CardHeader>
          <CardTitle>What friends can see</CardTitle>
          <CardDescription>
            Only your friends, never anyone else on this server.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6">
          <SharingSettings initial={parseSharing(me?.sharing)} />
          <section className="grid gap-3" data-setting="Shelves you share">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              Shelves you share
            </h3>
            {friends.length === 0 && shelves.length > 0 && (
              <p className="text-sm text-muted-foreground">
                Once you have a friend, you can share shelves with them here.
              </p>
            )}
            <ShelfSharingList
              shelves={shelves}
              friends={friends.map((f) => ({ id: f.id, username: f.username }))}
            />
          </section>
        </CardContent>
      </Card>
    </div>
  );
}

/** One part of "Lent between friends", under its own heading. */
function LoanList({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-2">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{heading}</h3>
      <ul className="grid gap-2">{children}</ul>
    </section>
  );
}

/** A book lent or asked for: a small cover, its title, who and since when,
 *  and the day it's due back (red once that's gone by). */
function LoanRow({
  book,
  href,
  line,
  due,
  children,
}: {
  book: { title: string; authors: string[]; coverUrl: string | null };
  href: string;
  line: string;
  due?: { text: string; overdue: boolean } | null;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex items-center gap-3">
      <Link href={href} prefetch={false} className="group flex min-w-0 flex-1 items-center gap-3">
        <BookCover book={book} className="cover-shadow aspect-[2/3] w-9 shrink-0" />
        <span className="grid min-w-0 text-sm">
          <span className="truncate font-medium group-hover:underline">{fineText(book.title)}</span>
          <span className="truncate text-muted-foreground">
            {line}
            {due && (
              <span className={cn(due.overdue && "font-medium text-red-700 dark:text-red-300")}>
                {" · "}
                {due.text}
              </span>
            )}
          </span>
        </span>
      </Link>
      {children}
    </li>
  );
}
