"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Ban, Check, SmilePlus } from "lucide-react";
import { radioGroupKeyDown, rovingTabIndex } from "@/lib/radio-group";
import {
  SHELF_COLOURS,
  SHELF_EMOJI,
  cleanEmoji,
  shelfColour,
  shelfLookStyle,
  type ShelfLook,
} from "@/lib/shelf-look";
import { cn } from "@/lib/utils";
import { ShelfMark } from "@/components/shelf-mark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** Emoji per row in the picker's grid. */
const COLUMNS = 8;

/**
 * A square button showing a shelf's emoji (or a smiley with a plus while it
 * has none) that opens a grid of emoji to pick from, a box to type or
 * paste any other, and "No emoji". Sits before the shelf's name box, where
 * the emoji will sit before its name.
 *
 * The grid is one Tab stop: arrow keys move round it (up and down by rows),
 * Enter or a click picks, and the focus goes back to the button.
 */
export function EmojiButton({
  value,
  onChange,
  shelfName,
}: {
  value: string | null;
  onChange: (emoji: string | null) => void;
  /** For the button's name: "Emoji for “Fantasy”". */
  shelfName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [focusAt, setFocusAt] = useState(0);
  const grid = useRef<HTMLDivElement>(null);
  const hintId = useId();
  const own = cleanEmoji(typed);
  const of = shelfName?.trim() ? ` for “${shelfName.trim()}”` : "";

  function pick(emoji: string | null) {
    onChange(emoji);
    setOpen(false);
  }

  function onGridKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const last = SHELF_EMOJI.length - 1;
    const by: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -COLUMNS,
      ArrowDown: COLUMNS,
    };
    let to: number;
    if (e.key in by) to = Math.min(last, Math.max(0, focusAt + by[e.key]));
    else if (e.key === "Home") to = 0;
    else if (e.key === "End") to = last;
    else return;
    e.preventDefault();
    setFocusAt(to);
    grid.current?.querySelectorAll<HTMLButtonElement>("button")[to]?.focus();
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setTyped("");
          // Start on the emoji the shelf has, if the grid has it.
          setFocusAt(Math.max(0, value ? SHELF_EMOJI.indexOf(value) : 0));
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-9 shrink-0 text-lg"
          aria-label={value ? `Emoji${of}: ${value}. Change it` : `Choose an emoji${of}`}
          title={value ? "Change the emoji" : "Choose an emoji"}
          data-shelf-emoji-button=""
        >
          {value ? (
            <span aria-hidden className="shelf-emoji">
              {value}
            </span>
          ) : (
            <SmilePlus aria-hidden className="text-muted-foreground" />
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        // On a phone it may not fit above or below the button: it scrolls.
        className="grid max-h-(--radix-popover-content-available-height) w-76 gap-3 overflow-y-auto"
        aria-label="Emoji"
        onOpenAutoFocus={(e) => {
          // Into the grid, on the emoji the shelf has (or the first).
          e.preventDefault();
          grid.current?.querySelectorAll<HTMLButtonElement>("button")[focusAt]?.focus();
        }}
      >
        <div
          ref={grid}
          role="group"
          aria-label="Emoji to choose from"
          className="grid grid-cols-8 gap-0.5"
          onKeyDown={onGridKeyDown}
        >
          {SHELF_EMOJI.map((emoji, i) => (
            <button
              key={emoji}
              type="button"
              tabIndex={i === focusAt ? 0 : -1}
              aria-pressed={emoji === value}
              aria-label={emoji}
              onFocus={() => setFocusAt(i)}
              onClick={() => pick(emoji)}
              className={cn(
                "grid aspect-square place-items-center rounded-md text-xl transition-colors hover:bg-muted",
                emoji === value && "bg-primary/15 ring-1 ring-primary",
              )}
            >
              <span aria-hidden className="shelf-emoji">
                {emoji}
              </span>
            </button>
          ))}
        </div>
        <div className="grid gap-1.5">
          <label htmlFor={`${hintId}-own`} className="text-xs text-muted-foreground">
            Or type or paste any emoji
          </label>
          <div className="flex gap-2">
            <Input
              id={`${hintId}-own`}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                // Never the form behind the popover.
                e.preventDefault();
                if (own) pick(own);
              }}
              maxLength={32}
              inputMode="text"
              autoComplete="off"
              aria-invalid={typed.trim() !== "" && !own}
              aria-describedby={typed.trim() !== "" && !own ? `${hintId}-bad` : undefined}
              className="h-8 min-w-0 flex-1 text-base"
            />
            <Button type="button" size="sm" disabled={!own} onClick={() => own && pick(own)}>
              Use{own && <span aria-hidden className="shelf-emoji ml-1">{own}</span>}
            </Button>
          </div>
          {typed.trim() !== "" && !own && (
            <p id={`${hintId}-bad`} className="text-xs text-muted-foreground">
              Just one emoji, nothing else.
            </p>
          )}
        </div>
        {value && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="justify-self-start"
            onClick={() => pick(null)}
          >
            <Ban aria-hidden />
            No emoji
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}

/**
 * The colours a shelf can have, as a row of round swatches with "None"
 * first: a radio group, so it is one Tab stop and arrow keys choose.
 */
export function ShelfColourSwatches({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (colour: string | null) => void;
}) {
  const current = shelfColour(value)?.key ?? null;
  const swatch = (key: string | null, i: number) => {
    const on = key === current;
    const c = shelfColour(key);
    return (
      <button
        key={key ?? "none"}
        type="button"
        role="radio"
        aria-checked={on}
        aria-label={c?.name ?? "No colour"}
        title={c?.name ?? "No colour"}
        tabIndex={rovingTabIndex(on, i === 0, true)}
        onClick={() => onChange(key)}
        className={cn(
          // 24 px, the smallest a target may be (WCAG 2.2), so all
          // thirteen fit on one line of a dialog.
          "grid size-6 place-items-center rounded-full transition-transform hover:scale-110 motion-reduce:transition-none",
          on && "ring-2 ring-foreground ring-offset-2 ring-offset-background",
          c ? "shelf-look bg-(--shelf)" : "border border-dashed border-muted-foreground/60",
        )}
        style={shelfLookStyle(key)}
      >
        {c ? (
          on && <Check aria-hidden className="size-3.5 text-background" strokeWidth={3} />
        ) : (
          <Ban aria-hidden className="size-3.5 text-muted-foreground" />
        )}
      </button>
    );
  };
  return (
    <div
      role="radiogroup"
      aria-label="Colour"
      className="flex flex-wrap gap-1.5"
      onKeyDown={radioGroupKeyDown}
    >
      {swatch(null, 0)}
      {SHELF_COLOURS.map((c, i) => swatch(c.key, i + 1))}
    </div>
  );
}

/** A shelf's chip as the library's shelf row will draw it, to see a look
 *  before it's saved. */
export function ShelfChipPreview({ name, look }: { name: string; look: ShelfLook }) {
  const colour = shelfColour(look.colour);
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 rounded-full border px-3 py-1 text-sm",
        colour && "shelf-look shelf-chip",
      )}
      style={shelfLookStyle(look.colour)}
    >
      <ShelfMark look={look} dot={false} />
      <span className="truncate">{name.trim() || "Shelf name"}</span>
    </span>
  );
}

/**
 * The colour swatches with a preview of the chip beside a label: the
 * second line of the look, under the emoji button and name box.
 */
export function ShelfColourRow({
  name,
  look,
  onChange,
}: {
  name: string;
  look: ShelfLook;
  onChange: (look: ShelfLook) => void;
}) {
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-muted-foreground">Colour</span>
        <ShelfChipPreview name={name} look={look} />
      </div>
      <ShelfColourSwatches value={look.colour} onChange={(colour) => onChange({ ...look, colour })} />
    </div>
  );
}
