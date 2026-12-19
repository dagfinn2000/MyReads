"use client";

import { useState, type KeyboardEvent } from "react";
import { Plus } from "lucide-react";
import { THEME_CATEGORIES, THEMES, themeLine, themesOfCategory, type ThemeDef } from "@/lib/themes";
import { cn } from "@/lib/utils";

/** Moves focus to the next swatch in the arrow's direction: along the row,
 *  or to the nearest one in the row above or below. */
function move(e: KeyboardEvent<HTMLDivElement>) {
  const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("[data-swatch]")];
  const at = buttons.indexOf(e.target as HTMLButtonElement);
  if (at < 0) return;
  let next: HTMLButtonElement | undefined;
  if (e.key === "ArrowLeft") next = buttons[at - 1];
  else if (e.key === "ArrowRight") next = buttons[at + 1];
  else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
    const from = buttons[at].getBoundingClientRect();
    const sign = e.key === "ArrowDown" ? 1 : -1;
    let best = Infinity;
    for (const b of buttons) {
      const r = b.getBoundingClientRect();
      const dy = (r.top - from.top) * sign;
      if (dy < 1) continue;
      // The nearest row first, then the nearest swatch in it.
      const score = dy * 1000 + Math.abs(r.left - from.left);
      if (score < best) {
        best = score;
        next = b;
      }
    }
  } else return;
  e.preventDefault();
  next?.focus();
}

/**
 * Themes as small round swatches, eight to a row, under a heading for
 * each kind of theme (THEME_CATEGORIES), the light ones first and then
 * the dark: the theme's page colour (and pattern, if it has one) with its
 * accent as a dot. Names don't fit under swatches this small, so
 * the lines above them name the swatch under the pointer or the keyboard
 * (and tell a silly one's joke), and otherwise show `caption`, what's
 * chosen now. On a phone a tap picks the theme, and the lines then name
 * it. Screen readers get each name as its button's label.
 *
 * The reader's own themes come first, under "Your own", with `onMake`
 * (when given) as a last swatch that opens the theme studio.
 */
export function ThemeSwatches({
  themes = THEMES,
  isSelected,
  onPick,
  caption,
  onMake,
}: {
  themes?: ThemeDef[];
  isSelected: (t: ThemeDef) => boolean;
  onPick: (t: ThemeDef) => void;
  caption: string;
  onMake?: () => void;
}) {
  const [shown, setShown] = useState<ThemeDef | null>(null);
  const [making, setMaking] = useState(false);
  const own = themes.filter((t) => t.category === "own");

  function swatch(t: ThemeDef) {
    return (
      <button
        key={t.id}
        type="button"
        data-swatch
        aria-label={t.name}
        aria-pressed={isSelected(t)}
        onClick={() => onPick(t)}
        onPointerEnter={() => setShown(t)}
        onFocus={() => setShown(t)}
        className={cn(
          "flex aspect-square items-center justify-center rounded-full border border-foreground/15 ring-offset-2 ring-offset-popover outline-none transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-ring",
          isSelected(t) && "ring-2 ring-primary",
        )}
        style={{ backgroundColor: t.swatch[0], backgroundImage: t.pattern }}
      >
        <span className="size-2.5 rounded-full" style={{ backgroundColor: t.swatch[1] }} />
      </button>
    );
  }

  return (
    <div
      onKeyDown={move}
      onPointerLeave={() => setShown(null)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setShown(null);
      }}
    >
      <div className="px-0.5 leading-5">
        <p className="truncate text-sm font-medium">{making ? "Make a theme of your own" : (shown?.name ?? caption)}</p>
        <p className="truncate text-xs text-muted-foreground">
          {making ? (
            "From four colours, a cover or a photo"
          ) : shown ? (
            themeLine(shown)
          ) : (
            <>
              <span className="pointer-coarse:hidden">Point at a colour for its name</span>
              <span className="hidden pointer-coarse:inline">Tap a colour to choose it</span>
            </>
          )}
        </p>
      </div>
      {(own.length > 0 || onMake) && (
        <div>
          <p className="mt-2 mb-1 px-0.5 text-xs font-medium">Your own</p>
          <div className="grid grid-cols-8 gap-1.5">
            {[...own.filter((t) => t.mode === "light"), ...own.filter((t) => t.mode === "dark")].map(swatch)}
            {onMake && (
              <button
                type="button"
                data-swatch
                aria-label="Make a theme of your own"
                onClick={onMake}
                onPointerEnter={() => setMaking(true)}
                onPointerLeave={() => setMaking(false)}
                onFocus={() => setMaking(true)}
                onBlur={() => setMaking(false)}
                className="flex aspect-square items-center justify-center rounded-full border border-dashed border-foreground/35 text-muted-foreground ring-offset-2 ring-offset-popover outline-none transition-transform hover:scale-110 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus className="size-3.5" aria-hidden />
              </button>
            )}
          </div>
        </div>
      )}
      {THEME_CATEGORIES.map((group) => {
        const members = themesOfCategory(themes, group.id);
        if (members.length === 0) return null;
        return (
          <div key={group.id}>
            <p className="mt-2 mb-1 px-0.5 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{group.label}</span>
              {"hint" in group && ` · ${group.hint}`}
            </p>
            <div className="grid grid-cols-8 gap-1.5">{members.map(swatch)}</div>
          </div>
        );
      })}
    </div>
  );
}
