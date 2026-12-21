"use client";

import { useState, useTransition, type CSSProperties } from "react";
import { ArrowLeftRight, Check, Shuffle, Star, Undo2 } from "lucide-react";
import { dealBingoCard, resetBingoCard, swapBingoSquare } from "@/lib/actions/bingo";
import type { BingoCell } from "@/lib/bingo";
import { saving } from "@/lib/save-failure";
import { fineText } from "@/lib/fine-type";
import { BookCover } from "@/components/book-card";
import { BookLink } from "@/components/book-link";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

const LETTERS = ["B", "I", "N", "G", "O"];

/**
 * A year's reading bingo card (lib/bingo.ts): five by five, the letters
 * over the columns, each square a kind of book. A filled square shows the
 * cover of the book that filled it, stamped with a seal; a row, column or
 * diagonal filled gets a gilt line through it. The seals and the lines go
 * on as the card opens, unless animations are off.
 *
 * `compact` is the Stats card's small copy: covers and dabs only, no words
 * and no changing squares.
 */
export function BingoCard({
  year,
  cells,
  lines,
  compact = false,
  spare = [],
  own = false,
}: {
  year: number;
  cells: BingoCell[];
  /** The rows, columns and diagonals filled, as square indexes. */
  lines: number[][];
  compact?: boolean;
  /** Squares the pool has that aren't on the card, for swapping. */
  spare?: { key: string; label: string; hint: string }[];
  /** The reader dealt this card, rather than having the year's. */
  own?: boolean;
}) {
  const [changing, setChanging] = useState(false);
  const [confirmDeal, setConfirmDeal] = useState(false);
  const [pending, start] = useTransition();
  const run = (save: () => Promise<unknown>) =>
    start(async () => {
      await saving(save());
    });
  // The buttons pressed go away; focus goes to the one that takes their
  // place (Keep this card, or Deal a new card).
  const askDeal = (yes: boolean) => {
    setConfirmDeal(yes);
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(yes ? "[data-bingo-keep]" : "[data-bingo-deal]")?.focus(),
    );
  };

  return (
    <div className={cn("bingo grid gap-3", compact && "bingo-compact")}>
      <div className="bingo-board relative grid gap-1.5 rounded-xl p-2 sm:gap-2 sm:p-3">
        <div className="grid grid-cols-5 gap-1.5 sm:gap-2" aria-hidden="true">
          {LETTERS.map((l) => (
            <span key={l} className="bingo-letter text-center font-heading leading-none">
              {l}
            </span>
          ))}
        </div>
        <ol className="relative grid grid-cols-5 gap-1.5 sm:gap-2" aria-label={`Reading bingo ${year}`}>
          {cells.map((cell, i) => (
            <li key={cell?.key ?? "free"} className="relative aspect-square min-w-0" style={{ "--i": i } as CSSProperties}>
              <Square cell={cell} compact={compact} />
              {changing && cell && !compact && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      disabled={pending}
                      className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-1 rounded-lg border border-primary/40 bg-background/85 p-1 text-center text-[10px] leading-tight font-medium hover:bg-background/95 sm:text-xs"
                      aria-label={`Swap “${cell.label}” for another square`}
                    >
                      <ArrowLeftRight className="size-4 text-primary" aria-hidden="true" />
                      <span className="line-clamp-3" aria-hidden="true">
                        {cell.label}
                      </span>
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="max-h-80 w-60 overflow-y-auto">
                    <DropdownMenuLabel>Swap “{cell.label}” for</DropdownMenuLabel>
                    {spare.map((s) => (
                      <DropdownMenuItem
                        key={s.key}
                        title={s.hint}
                        onSelect={() => run(() => swapBingoSquare(year, cell.key, s.key))}
                      >
                        {s.label}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </li>
          ))}
          {lines.length > 0 && (
            <svg
              className="bingo-lines pointer-events-none absolute inset-0 size-full"
              viewBox="0 0 5 5"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {lines.map((line, n) => {
                const at = (i: number) => [(i % 5) + 0.5, Math.floor(i / 5) + 0.5];
                const [x1, y1] = at(line[0]);
                const [x2, y2] = at(line[4]);
                // Out past the end squares' middles, not to the edge.
                const dx = (x2 - x1) * 0.08;
                const dy = (y2 - y1) * 0.08;
                return (
                  <line
                    key={n}
                    x1={x1 - dx}
                    y1={y1 - dy}
                    x2={x2 + dx}
                    y2={y2 + dy}
                    pathLength={1}
                    vectorEffect="non-scaling-stroke"
                    style={{ "--n": n } as CSSProperties}
                  />
                );
              })}
            </svg>
          )}
        </ol>
      </div>

      {!compact && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={changing ? "default" : "outline"}
            size="sm"
            aria-pressed={changing}
            onClick={() => setChanging((c) => !c)}
          >
            <ArrowLeftRight data-slot="icon" />
            {changing ? "Done swapping" : "Swap squares"}
          </Button>
          {confirmDeal ? (
            <>
              <Button
                type="button"
                size="sm"
                disabled={pending}
                onClick={() => {
                  askDeal(false);
                  run(() => dealBingoCard(year));
                }}
              >
                Deal it
              </Button>
              <Button type="button" variant="ghost" size="sm" data-bingo-keep onClick={() => askDeal(false)}>
                Keep this card
              </Button>
              <span className="text-xs text-muted-foreground">A new card has new squares; your books fill them again.</span>
            </>
          ) : (
            <Button type="button" variant="ghost" size="sm" data-bingo-deal onClick={() => askDeal(true)}>
              <Shuffle data-slot="icon" />
              Deal a new card
            </Button>
          )}
          {own && !confirmDeal && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={pending}
              onClick={() =>
                run(() =>
                  resetBingoCard(year).then(() => document.querySelector<HTMLElement>("[data-bingo-deal]")?.focus()),
                )
              }
            >
              <Undo2 data-slot="icon" />
              Back to the {year} card
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function Square({ cell, compact }: { cell: BingoCell; compact: boolean }) {
  if (!cell) {
    return (
      <span className="bingo-free bingo-square flex size-full flex-col items-center justify-center gap-0.5 rounded-lg" title="Free square">
        <Star className={cn("fill-current", compact ? "size-3" : "size-5")} aria-hidden="true" />
        {!compact && <span className="bingo-free-word font-heading text-xs tracking-[0.2em] uppercase">Free</span>}
        <span className="sr-only">Free square</span>
      </span>
    );
  }
  if (!cell.book) {
    return (
      <span
        className="bingo-square bingo-empty flex size-full items-center justify-center rounded-lg border border-dashed p-1 text-center"
        title={cell.hint}
      >
        {compact ? (
          <span className="sr-only">{cell.label}: not yet</span>
        ) : (
          <span className="line-clamp-4 text-[10px] leading-tight text-muted-foreground sm:text-xs">
            {cell.label}
            <span className="sr-only">: not yet</span>
          </span>
        )}
      </span>
    );
  }
  const book = cell.book;
  // With the author, as a drawn cover shows them.
  const by = book.authors[0] ? ` by ${fineText(book.authors[0])}` : "";
  const label = `${cell.label}: ${fineText(book.title)}${by}, finished ${book.finished}`;
  return (
    <BookLink
      bookId={book.id}
      className="bingo-square bingo-filled group relative block size-full overflow-hidden rounded-lg"
      title={label}
      aria-label={label}
    >
      <BookCover book={book} className="absolute inset-0 size-full rounded-none" />
      {!compact && (
        <span
          className="bingo-seal absolute top-1 right-1 grid size-4 place-items-center rounded-full sm:top-1.5 sm:right-1.5 sm:size-6"
          aria-hidden="true"
        >
          <Check className="size-2.5 sm:size-3.5" strokeWidth={3} />
        </span>
      )}
      {!compact && (
        <span
          className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-1 pt-4 pb-1 text-center text-[10px] leading-tight text-white sm:text-xs"
          aria-hidden="true"
        >
          <span className="line-clamp-3">{cell.label}</span>
        </span>
      )}
    </BookLink>
  );
}
