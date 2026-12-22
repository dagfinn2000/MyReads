"use client";

import { Check } from "lucide-react";
import type { AuthorBookState } from "@/lib/authors-list";
import { cn } from "@/lib/utils";
import { BookCover } from "@/components/book-card";
import { BookLink } from "@/components/book-link";

/**
 * The parts of an author's card (components/author-card.tsx) there are
 * hundreds of on the Authors page: a cover for each book, and a segment of
 * the bar. They're drawn from a line of facts each rather than sent drawn:
 * a page made on the server sends everything it drew twice, as HTML and as
 * the elements React wakes up, and for a cover that was a kilobyte.
 */

const STATE_WORDS: Record<AuthorBookState, string> = {
  read: "read",
  reading: "reading now",
  stopped: "put down",
  waiting: "not read yet",
};

const SEGMENT: Record<AuthorBookState, string> = {
  read: "bg-amber-500",
  reading: "bg-primary/70",
  stopped: "bg-muted-foreground/40",
  waiting: "bg-muted",
};

/** A segment per book, read in amber like a series. Never wider than the
 *  card: with many books the segments just get thin. */
export function AuthorBar({ states }: { states: AuthorBookState[] }) {
  const counts = new Map<AuthorBookState, number>();
  for (const s of states) counts.set(s, (counts.get(s) ?? 0) + 1);
  const label = (["read", "reading", "stopped", "waiting"] as const)
    .filter((s) => counts.get(s))
    .map((s) => `${counts.get(s)} ${STATE_WORDS[s]}`)
    .join(", ");
  return (
    <div role="img" aria-label={label} className="flex h-2 min-w-0 gap-0.5 overflow-hidden">
      {states.map((s, i) => (
        <span
          key={i}
          className={cn(
            "bar-grow h-full min-w-px flex-1 first:rounded-l-full last:rounded-r-full",
            SEGMENT[s],
          )}
        />
      ))}
    </div>
  );
}

/** A book's cover with a tick once read, and a "Reading" or "Next" tag. */
export function AuthorCover({
  id,
  title,
  author,
  coverUrl,
  state,
  next,
}: {
  id: string;
  title: string;
  author: string;
  coverUrl: string | null;
  state: AuthorBookState;
  next?: boolean;
}) {
  const tag = state === "reading" ? "Reading" : next ? "Next" : null;
  return (
    <BookLink bookId={id} className="group grid w-14 gap-1" title={`${title} · ${STATE_WORDS[state]}`}>
      <span
        className={cn(
          "relative block rounded-md",
          tag && "ring-2 ring-amber-500 ring-offset-2 ring-offset-card",
        )}
      >
        <BookCover
          book={{ title, coverUrl, authors: [author] }}
          className={cn(
            "cover-shadow aspect-[2/3] w-14 transition-opacity",
            state === "waiting" && !tag && "opacity-60 group-hover:opacity-100",
            state === "stopped" && "opacity-60 grayscale group-hover:opacity-100",
          )}
        />
        {state === "read" && (
          <span className="on-amber absolute top-0.5 right-0.5 grid size-4 place-items-center rounded-full bg-amber-500 shadow">
            <Check className="size-3" strokeWidth={3} aria-hidden="true" />
          </span>
        )}
        {tag && (
          <span className="on-amber absolute inset-x-0 bottom-0 rounded-b-md bg-amber-500 py-px text-center text-[9px] font-semibold tracking-wide uppercase">
            {tag}
          </span>
        )}
      </span>
    </BookLink>
  );
}
