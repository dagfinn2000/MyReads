import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

/** The way back up from a page among a friend's books, and the page's
 *  title. */
export function FriendCrumb({ href, label }: { href: string; label: string }) {
  return (
    <div>
      <Button asChild variant="ghost" size="sm" className="-ml-2">
        <Link href={href}>
          <ArrowLeft data-slot="icon" />
          {label}
        </Link>
      </Button>
    </div>
  );
}

/** Where a friend's pages are. */
export const friendHref = {
  page: (username: string) => `/friends/${encodeURIComponent(username)}`,
  shelf: (username: string, shelfId: string) =>
    `/friends/${encodeURIComponent(username)}/shelves/${encodeURIComponent(shelfId)}`,
  library: (username: string) => `/friends/${encodeURIComponent(username)}/library`,
  book: (username: string, bookId: string) =>
    `/friends/${encodeURIComponent(username)}/books/${encodeURIComponent(bookId)}`,
  year: (username: string, year: number) => `/friends/${encodeURIComponent(username)}/year/${year}`,
};
