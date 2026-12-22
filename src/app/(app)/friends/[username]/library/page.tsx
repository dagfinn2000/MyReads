import Link from "next/link";
import { notFound } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { Search } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getPreferences, signedInUser } from "@/lib/current-user";
import { formatNumber } from "@/lib/display";
import { friendByName } from "@/lib/friends";
import { escapeLike, searchParam, searchWords } from "@/lib/utils";
import { FriendBookGrid, FriendBookTile } from "@/components/friend-books";
import { FriendCrumb, friendHref } from "@/components/friend-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const dynamic = "force-dynamic";
export const metadata = { title: "Friend’s library · MyReads" };

/** Covers a page. */
const PAGE_SIZE = 60;

const SORTS = {
  title: { label: "Title", orderBy: [{ title: "asc" }, { id: "asc" }] },
  added: { label: "Recently added", orderBy: [{ createdAt: "desc" }, { id: "asc" }] },
} satisfies Record<string, { label: string; orderBy: Prisma.BookOrderByWithRelationInput[] }>;
type Sort = keyof typeof SORTS;

/** A friend's whole library, when they share it: search by title or
 *  author, by title or newest first, a page of covers at a time. */
export default async function FriendLibraryPage({
  params,
  searchParams,
}: {
  params: Promise<{ username: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id: userId } = await signedInUser();
  const friend = await friendByName(userId, decodeURIComponent((await params).username));
  if (!friend || !friend.sharing.library) notFound();

  const sp = await searchParams;
  const q = searchParam(sp.q).trim().slice(0, 100);
  const sort: Sort = searchParam(sp.sort) === "added" ? "added" : "title";
  const page = Math.max(1, Math.min(10_000, Math.floor(Number(searchParam(sp.page)) || 1)));

  // Each word somewhere in the title or authors, folded as searchText is.
  const where: Prisma.BookWhereInput = {
    userId: friend.id,
    AND: searchWords(q).map((w) => ({ searchText: { contains: escapeLike(w) } })),
  };
  const [prefs, count, books] = await Promise.all([
    getPreferences(),
    prisma.book.count({ where }),
    prisma.book.findMany({
      where,
      select: { id: true, title: true, authors: true, coverUrl: true, pageCount: true, currentPage: true },
      orderBy: SORTS[sort].orderBy,
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
  ]);
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const here = (p: number, by: Sort = sort) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (by !== "title") params.set("sort", by);
    if (p > 1) params.set("page", String(p));
    const query = params.toString();
    return `${friendHref.library(friend.username)}${query ? `?${query}` : ""}`;
  };

  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <FriendCrumb href={friendHref.page(friend.username)} label={friend.username} />
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">{friend.username}’s library</h1>
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {q
            ? `${formatNumber(count, prefs)} book${count === 1 ? "" : "s"} match “${q}”`
            : `${formatNumber(count, prefs)} book${count === 1 ? "" : "s"}`}
        </p>
      </div>
      <form className="flex flex-wrap items-center gap-2" role="search">
        <Input
          name="q"
          type="search"
          defaultValue={q}
          aria-label={`Search ${friend.username}’s library`}
          placeholder="Title or author"
          className="max-w-64"
        />
        {sort !== "title" && <input type="hidden" name="sort" value={sort} />}
        <Button type="submit" variant="outline">
          <Search data-slot="icon" />
          Search
        </Button>
        <span className="ml-auto flex items-center gap-1 text-sm" aria-label="Sort">
          {(Object.keys(SORTS) as Sort[]).map((key) => (
            <Button key={key} asChild size="sm" variant={key === sort ? "secondary" : "ghost"}>
              <Link href={here(1, key)} prefetch={false} aria-current={key === sort ? "true" : undefined}>
                {SORTS[key].label}
              </Link>
            </Button>
          ))}
        </span>
      </form>
      {books.length === 0 ? (
        <p className="text-sm text-muted-foreground">No books {q ? "match that" : "yet"}.</p>
      ) : (
        <FriendBookGrid label={`${friend.username}’s books`}>
          {books.map((book) => (
            <li key={book.id}>
              <FriendBookTile book={book} href={friendHref.book(friend.username, book.id)} />
            </li>
          ))}
        </FriendBookGrid>
      )}
      {pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-center gap-3 text-sm">
          {page > 1 ? (
            <Button asChild variant="outline" size="sm">
              <Link href={here(page - 1)} prefetch={false}>Previous</Link>
            </Button>
          ) : null}
          <span className="text-muted-foreground">
            Page {formatNumber(page, prefs)} of {formatNumber(pages, prefs)}
          </span>
          {page < pages ? (
            <Button asChild variant="outline" size="sm">
              <Link href={here(page + 1)} prefetch={false}>Next</Link>
            </Button>
          ) : null}
        </nav>
      )}
    </div>
  );
}
