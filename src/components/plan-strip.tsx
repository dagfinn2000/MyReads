"use client";

import type { CSSProperties } from "react";
import { spineInk } from "@/lib/book-spine";
import { useCoverColours } from "@/lib/cover-colours";
import { fineText } from "@/lib/fine-type";
import { spineColourOf } from "@/components/book-spine";
import { cn } from "@/lib/utils";

export interface StripBook {
  id: string;
  title: string;
  coverUrl: string | null;
  /** Pages planned for it: its share of the strip. */
  pages: number;
  reading: boolean;
  /** "Start around …" for its tooltip. */
  when: string;
}

export interface StripMark {
  /** Where on the strip, 0 to 1. */
  at: number;
  label: string;
  late: boolean;
}

/**
 * Plan ahead at a glance: the books end to end, each as long as its share
 * of the pages, in its cover's colour like a spine (lib/cover-colours.ts),
 * with the months under them and a small flag over each Finish by day. The
 * books slide in one after another as the page opens, unless animations
 * are off.
 */
export function PlanStrip({
  books,
  ticks,
  marks,
  start,
  end,
  label,
}: {
  books: StripBook[];
  /** Month starts, 0 to 1 along the strip. */
  ticks: { at: number; label: string }[];
  marks: StripMark[];
  start: string;
  end: string;
  /** What the whole strip says, for a screen reader. */
  label: string;
}) {
  const known = useCoverColours(books.flatMap((b) => (b.coverUrl ? [b.coverUrl] : [])));
  const total = books.reduce((n, b) => n + Math.max(b.pages, 1), 0) || 1;

  return (
    // A picture to a screen reader, read as its label: a div, since a
    // figure with a caption can't take the img role.
    <div className="plan-strip grid gap-1.5" aria-label={label} role="img">
      <div className="relative h-4" aria-hidden="true">
        {marks.map((m, i) => (
          <span
            key={i}
            title={m.label}
            className={cn("plan-flag absolute bottom-0 -translate-x-1/2", m.late ? "text-rose-600 dark:text-rose-400" : "text-muted-foreground")}
            style={{ left: `${Math.min(Math.max(m.at, 0), 1) * 100}%` }}
          />
        ))}
      </div>
      <div className="plan-track flex h-9 gap-px overflow-hidden rounded-md bg-muted/60" aria-hidden="true">
        {books.map((b, i) => {
          const colour = spineColourOf(b, known);
          return (
            <span
              key={b.id}
              title={`${fineText(b.title)} · ${b.when}`}
              className={cn("plan-book @container relative min-w-1 overflow-hidden", b.reading && "plan-book-reading")}
              style={
                {
                  flexGrow: Math.max(b.pages, 1) / total,
                  flexBasis: 0,
                  "--book": colour,
                  "--i": i,
                } as CSSProperties
              }
            >
              <span
                className={cn(
                  "hidden truncate px-2 text-[11px] leading-9 font-medium @min-[4.5rem]:block",
                  spineInk(colour) === "light" ? "text-white/90" : "text-black/75",
                )}
              >
                {fineText(b.title)}
              </span>
            </span>
          );
        })}
      </div>
      <div className="relative h-4 text-[11px] text-muted-foreground" aria-hidden="true">
        {ticks.map((t) => (
          <span
            key={t.at}
            className="plan-tick absolute top-0 pl-1"
            style={{ left: `${t.at * 100}%` }}
          >
            {t.label}
          </span>
        ))}
      </div>
      <div className="flex justify-between gap-3 text-xs text-muted-foreground">
        <span>{start}</span>
        <span>{end}</span>
      </div>
    </div>
  );
}
