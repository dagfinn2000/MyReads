"use client";

import Link from "next/link";
import { Check, Plus } from "lucide-react";
import { numberLabel, type SeriesPlace, type SeriesPlaceState } from "@/lib/series-list";
import { cn } from "@/lib/utils";
import { BookCover } from "@/components/book-card";
import { BookLink } from "@/components/book-link";
import { fineText } from "@/lib/fine-type";

/**
 * The places of a series card (components/series-card.tsx): the bar and
 * the row of covers. Drawn from a line of facts each rather than sent
 * drawn, like an author's covers (components/author-books.tsx): a page
 * made on the server sends everything it drew twice, and a cover drawn
 * there was a kilobyte.
 */
export function SeriesPlaces({ places }: { places: SeriesPlace[] }) {
  return (
    <>
      <SeriesBar places={places} />

      <ol data-focus-inside="" className="scroll-row -mx-1 flex gap-3 overflow-x-auto px-1 pt-1 pb-2">
        {places.map((p) => (
          <li key={placeKey(p)} className="shrink-0">
            {p.kind === "gap" ? <Gap from={p.from} to={p.to} /> : <Place place={p} />}
          </li>
        ))}
      </ol>
    </>
  );
}

const placeKey = (p: SeriesPlace) => (p.kind === "gap" ? `gap-${p.from}` : p.id);

const STATE_WORDS: Record<SeriesPlaceState, string> = {
  stopped: "put down",
  read: "read",
  reading: "reading",
  waiting: "not read yet",
};

const SEGMENT: Record<SeriesPlaceState, string> = {
  stopped: "bg-muted-foreground/40",
  read: "bg-amber-500",
  reading: "bg-primary/70",
  waiting: "bg-muted",
};

/** "#3", or "#3–#59" for a run. */
function gapLabel(from: number, to: number): string {
  return from === to ? numberLabel(from) : `${numberLabel(from)}–${numberLabel(to)}`;
}

/** A segment per place: read, being read, still to read, or a gap. Never
 *  wider than the card: with many places the segments just get thin. */
function SeriesBar({ places }: { places: SeriesPlace[] }) {
  const label = places
    .map((p) =>
      p.kind === "gap"
        ? `${gapLabel(p.from, p.to)} missing`
        : `${numberLabel(p.number) || p.title}: ${STATE_WORDS[p.state]}`,
    )
    .join(", ");
  return (
    <div role="img" aria-label={label} className="flex h-2 min-w-0 gap-0.5 overflow-hidden">
      {places.map((p) => (
        <span
          key={placeKey(p)}
          className={cn(
            "bar-grow h-full min-w-px flex-1 first:rounded-l-full last:rounded-r-full",
            p.kind === "gap" ? "border border-dashed border-muted-foreground/40" : SEGMENT[p.state],
          )}
        />
      ))}
    </div>
  );
}

/** A book's place: its cover with its number, a tick once read, and a
 *  "Next" or "Reading" tag. */
function Place({ place: b }: { place: Extract<SeriesPlace, { kind: "book" }> }) {
  const tag = b.tag === "reading" ? "Reading" : b.tag === "next" ? "Next" : null;
  return (
    <BookLink
      bookId={b.id}
      className="group grid w-20 gap-1"
      title={`${numberLabel(b.number)} ${b.title} · ${STATE_WORDS[b.state]}`.trim()}
    >
      <span
        className={cn(
          "relative block rounded-md",
          tag && "ring-2 ring-amber-500 ring-offset-2 ring-offset-card",
        )}
      >
        <BookCover
          book={{ title: b.title, coverUrl: b.coverUrl, authors: b.author === null ? [] : [b.author] }}
          className={cn(
            "cover-shadow aspect-[2/3] w-20 transition-opacity",
            b.state === "waiting" && !tag && "opacity-60 group-hover:opacity-100",
            b.state === "stopped" && "grayscale",
          )}
        />
        {b.state === "read" && (
          <span className="on-amber absolute top-1 right-1 grid size-5 place-items-center rounded-full bg-amber-500 shadow">
            <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />
          </span>
        )}
        {tag && (
          <span className="on-amber absolute inset-x-0 bottom-0 rounded-b-md bg-amber-500 py-0.5 text-center text-[10px] font-semibold tracking-wide uppercase">
            {tag}
          </span>
        )}
      </span>
      <span className="line-clamp-2 text-xs leading-tight text-muted-foreground group-hover:text-foreground">
        {b.number !== null && (
          <span className="font-medium text-foreground tabular-nums">{numberLabel(b.number)} </span>
        )}
        {fineText(b.title)}
      </span>
    </BookLink>
  );
}

/** Numbers the library has no book for: one, or a run of them. */
function Gap({ from, to }: { from: number; to: number }) {
  const label = gapLabel(from, to);
  return (
    <Link
      href="/books/new"
      prefetch={false}
      className="group grid w-20 gap-1"
      title={from === to ? `No book for ${label}. Add it` : `No books for ${label}. Add one`}
    >
      <span className="grid aspect-[2/3] w-20 place-items-center rounded-md border-2 border-dashed border-muted-foreground/30 text-muted-foreground transition-colors group-hover:border-muted-foreground/60 group-hover:text-foreground">
        <span className="grid justify-items-center gap-1 px-1 text-center">
          <span
            className={cn(
              "font-semibold tabular-nums",
              from === to ? "text-lg" : "text-xs leading-tight break-all",
            )}
          >
            {label}
          </span>
          <Plus className="size-4" aria-hidden="true" />
        </span>
      </span>
      <span className="text-xs leading-tight text-muted-foreground group-hover:text-foreground">
        Not in your library
      </span>
    </Link>
  );
}
