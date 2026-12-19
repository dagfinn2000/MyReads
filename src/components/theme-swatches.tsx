"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { Dices, Eye, EyeOff, Plus, Search, Star } from "lucide-react";
import { THEME_CATEGORIES, THEMES, themeLine, themesOfCategory, type ThemeDef } from "@/lib/themes";
import { findThemes } from "@/lib/theme-search";
import { cn } from "@/lib/utils";

/** How long the pointer or the keyboard rests on a swatch before its theme
 *  is tried on the page: long enough that sweeping across the menu doesn't
 *  flick through themes on the way. */
const TRY_ON_AFTER_MS = 300;

/** Moves focus to the next swatch in the arrow's direction: along the row,
 *  or to the nearest one in the row above or below. Up from the top row
 *  goes back to the search box, when there is one. */
function move(e: KeyboardEvent<HTMLDivElement>) {
  const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("[data-swatch]")];
  const at = buttons.indexOf(e.target as HTMLButtonElement);
  if (at < 0) return;
  let next: HTMLElement | undefined;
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
    if (!next && e.key === "ArrowUp") {
      next = e.currentTarget.querySelector<HTMLInputElement>("[data-theme-search]") ?? undefined;
    }
  } else return;
  e.preventDefault();
  next?.focus();
}

/** The palette menu's extras: finding a theme, favourites, the ones worn
 *  lately, trying a theme on the page, and one at random. */
export interface SwatchExtras {
  /** Ids of the starred themes. */
  favourites: string[];
  onFavourite: (t: ThemeDef) => void;
  /** The theme the page shows, which the star beside the caption stars. */
  current: ThemeDef | null;
  /** Ids of the themes picked lately, newest first. */
  recent: string[];
  /** Trying themes on the page while they're pointed at. */
  tryOn: boolean;
  onTryOn: (on: boolean) => void;
  /** Shows `t` on the page (null: what's chosen again). */
  onPreview: (t: ThemeDef | null) => void;
  /** Picks one of `pool` at random. */
  onSurprise: (pool: ThemeDef[]) => void;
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
 * (when given) as a last swatch that opens the theme studio. With
 * `extras` (the palette menu), a search box finds themes by name, colour
 * or kind, starred themes and the ones picked lately come next, and a
 * theme rested on is tried on the page.
 */
export function ThemeSwatches({
  themes = THEMES,
  isSelected,
  onPick,
  caption,
  onMake,
  extras,
  searchRef,
}: {
  themes?: ThemeDef[];
  isSelected: (t: ThemeDef) => boolean;
  onPick: (t: ThemeDef) => void;
  caption: string;
  onMake?: () => void;
  extras?: SwatchExtras;
  /** The search box, for the menu to put focus in it. */
  searchRef?: Ref<HTMLInputElement>;
}) {
  const [shown, setShown] = useState<ThemeDef | null>(null);
  const [making, setMaking] = useState(false);
  const [query, setQuery] = useState("");
  const [said, setSaid] = useState("");
  const timer = useRef<number | undefined>(undefined);
  const aimed = useRef<string | null>(null);
  const previewRef = useRef(extras?.onPreview);
  useEffect(() => {
    previewRef.current = extras?.onPreview;
  });
  const own = themes.filter((t) => t.category === "own");
  const favourites = extras?.favourites ?? [];
  const byId = new Map(themes.map((t) => [t.id, t]));
  const found = query.trim() ? findThemes(themes, query, favourites) : null;

  // Nothing tried on outlives the menu.
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      if (aimed.current) previewRef.current?.(null);
    },
    [],
  );

  /** A swatch rested on: named above, and tried on after a moment. */
  function aim(t: ThemeDef) {
    setShown(t);
    if (!extras?.tryOn || aimed.current === t.id) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      aimed.current = t.id;
      extras.onPreview(t);
    }, TRY_ON_AFTER_MS);
  }

  function unaim() {
    window.clearTimeout(timer.current);
    if (aimed.current) {
      aimed.current = null;
      extras?.onPreview(null);
    }
  }

  /** Stars or unstars `t`, and says so to a screen reader. */
  function favourite(t: ThemeDef) {
    if (!extras) return;
    const was = extras.favourites.includes(t.id);
    extras.onFavourite(t);
    setSaid(was ? `${t.name} taken out of your favourites` : `${t.name} added to your favourites`);
  }

  function pick(t: ThemeDef) {
    window.clearTimeout(timer.current);
    aimed.current = null;
    onPick(t);
  }

  function swatch(t: ThemeDef) {
    return (
      <button
        key={t.id}
        type="button"
        data-swatch={t.id}
        aria-label={t.name}
        aria-pressed={isSelected(t)}
        onClick={() => pick(t)}
        onPointerEnter={() => setShown(t)}
        onPointerMove={(e) => {
          // A real move of a mouse or pen: not a tap, and not the menu
          // moving under a still pointer as a theme changes its layout.
          if (e.pointerType !== "touch") aim(t);
        }}
        onFocus={(e) => {
          if (e.currentTarget.matches(":focus-visible")) aim(t);
          else setShown(t);
        }}
        onKeyDown={(e) => {
          if (extras && (e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey && !e.altKey) {
            e.preventDefault();
            favourite(t);
          }
        }}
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

  function group(key: string, label: React.ReactNode, members: ThemeDef[], after?: React.ReactNode) {
    if (members.length === 0 && !after) return null;
    return (
      <div key={key}>
        <p className="mt-2 mb-1 px-0.5 text-xs text-muted-foreground">{label}</p>
        <div className="grid grid-cols-8 gap-1.5">
          {members.map(swatch)}
          {after}
        </div>
      </div>
    );
  }

  const named = making ? null : (shown ?? null);
  const current = extras?.current ?? null;
  const starred = current ? favourites.includes(current.id) : false;
  const favouriteThemes = favourites.map((id) => byId.get(id)).filter((t): t is ThemeDef => !!t);
  const recentThemes = (extras?.recent ?? [])
    .map((id) => byId.get(id))
    .filter((t): t is ThemeDef => !!t);

  return (
    <div
      onKeyDown={move}
      onPointerLeave={() => {
        setShown(null);
        unaim();
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setShown(null);
          unaim();
        }
      }}
    >
      {extras && (
        <div className="mb-2 flex items-center gap-1">
          <label className="relative min-w-0 flex-1">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              ref={searchRef}
              data-theme-search
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && found?.[0]) {
                  e.preventDefault();
                  pick(found[0]);
                } else if (e.key === "ArrowDown") {
                  const first = e.currentTarget.closest("[data-swatches]")?.querySelector<HTMLElement>("[data-swatch]");
                  if (first) {
                    e.preventDefault();
                    first.focus();
                  }
                } else if (e.key === "Escape" && query) {
                  // Clears the search; a second Escape closes the menu.
                  e.preventDefault();
                  e.stopPropagation();
                  setQuery("");
                }
              }}
              placeholder="Name, colour or kind…"
              aria-label="Find a theme"
              aria-describedby={found ? "theme-search-count" : undefined}
              className="h-8 w-full rounded-md border border-input bg-transparent pr-2 pl-7 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
            />
          </label>
          <button
            type="button"
            aria-pressed={extras.tryOn}
            aria-label="Try themes on as you point at them"
            title={extras.tryOn ? "Trying themes on as you point: on" : "Trying themes on as you point: off"}
            onClick={() => {
              unaim();
              extras.onTryOn(!extras.tryOn);
            }}
            // A tap picks; nothing is tried on with a finger.
            className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors pointer-coarse:hidden hover:bg-accent hover:text-accent-foreground aria-pressed:text-foreground"
          >
            {extras.tryOn ? <Eye className="size-4" aria-hidden /> : <EyeOff className="size-4" aria-hidden />}
          </button>
          <button
            type="button"
            aria-label={found ? "Surprise me: one of these at random" : "Surprise me: a theme at random"}
            title="Surprise me"
            onClick={() => {
              unaim();
              extras.onSurprise(found ?? themes);
            }}
            className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            <Dices className="size-4" aria-hidden />
          </button>
        </div>
      )}
      <div className="flex items-start gap-1 px-0.5 leading-5">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{making ? "Make a theme of your own" : (named?.name ?? caption)}</p>
          <p className="truncate text-xs text-muted-foreground">
            {making ? (
              "From four colours, a cover or a photo"
            ) : named ? (
              themeLine(named)
            ) : (
              <>
                <span className="pointer-coarse:hidden">
                  {extras?.tryOn ? "Rest on a colour to try it on" : "Point at a colour for its name"}
                </span>
                <span className="hidden pointer-coarse:inline">Tap a colour to choose it</span>
              </>
            )}
          </p>
        </div>
        {extras && current && !named && !making && (
          <button
            type="button"
            aria-pressed={starred}
            aria-label={starred ? `Take ${current.name} out of your favourites` : `Add ${current.name} to your favourites`}
            title={starred ? "In your favourites" : "Add to your favourites (or press F on any colour)"}
            onClick={() => favourite(current)}
            className="-mr-1 flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            <Star className={cn("size-4", starred && "fill-primary text-primary")} aria-hidden />
          </button>
        )}
      </div>
      <span role="status" className="sr-only">
        {said}
      </span>
      <div data-swatches>
        {found ? (
          <>
            <p id="theme-search-count" role="status" className="mt-2 mb-1 px-0.5 text-xs text-muted-foreground">
              {found.length === 0
                ? `No theme matches “${query.trim()}”. Try a colour, like green, or a kind, like glass.`
                : `${found.length} ${found.length === 1 ? "theme" : "themes"} · Enter picks the first`}
            </p>
            <div className="grid grid-cols-8 gap-1.5">{found.map(swatch)}</div>
          </>
        ) : (
          <>
            {(own.length > 0 || onMake) &&
              group(
                "own",
                <span className="font-medium text-foreground">Your own</span>,
                [...own.filter((t) => t.mode === "light"), ...own.filter((t) => t.mode === "dark")],
                onMake && (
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
                ),
              )}
            {extras &&
              group(
                "favourites",
                <span className="font-medium text-foreground">Favourites</span>,
                favouriteThemes,
              )}
            {extras &&
              group(
                "recent",
                <span className="font-medium text-foreground">Lately</span>,
                recentThemes,
              )}
            {THEME_CATEGORIES.map((g) =>
              group(
                g.id,
                <>
                  <span className="font-medium text-foreground">{g.label}</span>
                  {"hint" in g && ` · ${g.hint}`}
                </>,
                themesOfCategory(themes, g.id),
              ),
            )}
          </>
        )}
      </div>
    </div>
  );
}
