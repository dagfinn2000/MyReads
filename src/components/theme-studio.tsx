"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  BookImage,
  Check,
  ClipboardPaste,
  ImageUp,
  Moon,
  Palette,
  RotateCcw,
  Shuffle,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { studioCovers, type StudioCover } from "@/lib/actions/own-themes";
import { hexOklch, oklchHex } from "@/lib/colour";
import { coverAt } from "@/lib/cover-src";
import { fontById, fontFamily, loadAllFontRules } from "@/lib/fonts";
import {
  BACKGROUND_KINDS,
  CORNERS_MAX,
  DRAFT_THEME_ID,
  EXTRA_SLOTS,
  USUAL_CORNERS,
  adjustedColours,
  cleanThemeLook,
  colourSuggestions,
  coloursFromPalette,
  heldBack,
  ownThemeCss,
  ownThemeMode,
  ownThemeRules,
  ownThemeTokens,
  ownThemeVars,
  previewShadow,
  randomTheme,
  readingChecks,
  shownColour,
  twinTheme,
  type BackgroundKind,
  type CardLook,
  type ColourSlot,
  type ExtraSlot,
  type GradientDirection,
  type OwnBackground,
  type OwnContrast,
  type OwnGlass,
  type OwnThemeLook,
  type RulePlaces,
} from "@/lib/own-themes";
import { paletteFromImage } from "@/lib/own-theme-image";
import { readSharedThemes, type SharedTheme } from "@/lib/theme-sharing";
import { THEMES, applyThemeSetting, themeTables, type ThemeDef } from "@/lib/themes";
import { showPageTheme } from "@/lib/theme-choice";
import { radioGroupKeyDown } from "@/lib/radio-group";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ColourPicker, cssColourHex } from "@/components/colour-picker";
import { FontChoice } from "@/components/font-picker";
import { ThemeSwatches } from "@/components/theme-swatches";

type Colours = Pick<OwnThemeLook, "page" | "card" | "text" | "accent">;

const SLOTS: { slot: ColourSlot; label: string; hint: string }[] = [
  { slot: "page", label: "Page", hint: "Behind everything" },
  { slot: "card", label: "Cards", hint: "The boxes books and settings sit in" },
  { slot: "text", label: "Text", hint: "Titles, words, numbers" },
  { slot: "accent", label: "Accent", hint: "Buttons, links and progress" },
];

/** The colours beyond the four, as the studio names them. */
const EXTRAS: { slot: ExtraSlot; label: string; hint: string }[] = [
  { slot: "muted", label: "Quiet text", hint: "Authors, dates and hints" },
  { slot: "headings", label: "Headings", hint: "Page, card and dialog titles" },
  { slot: "border", label: "Lines", hint: "Outlines, dividers and boxes" },
  { slot: "soft", label: "Soft fills", hint: "Tags, progress tracks, quiet panels" },
  { slot: "hover", label: "Hover", hint: "Under the pointer in lists and menus" },
  { slot: "menu", label: "Menus and dialogs", hint: "What opens over the page" },
  { slot: "bar", label: "Top bar", hint: "The bar along the top, in a colour of its own" },
  { slot: "onAccent", label: "Text on buttons", hint: "Words on the accent colour" },
  { slot: "danger", label: "Warnings", hint: "Delete, overdue and errors" },
  { slot: "ring", label: "Focus ring", hint: "Round what the keyboard is on" },
];
const CHARTS = EXTRA_SLOTS.filter((s) => s.startsWith("chart"));

/** What a fresh studio starts from: a calm paper-and-ink light theme,
 *  held to "easy" reading, which lets any page colour be. */
export const STARTING_COLOURS: Colours = {
  page: "#f6f1e7",
  card: "#fffdf8",
  text: "#2a2118",
  accent: "#9a3b2e",
};
const STARTING_LOOK: OwnThemeLook = { ...STARTING_COLOURS, contrast: "aa" };

const CONTRASTS: { value: OwnContrast; label: string; hint: string }[] = [
  {
    value: "aaa",
    label: "Easiest to read",
    hint: "Text 7:1 and the rest 4.5:1 (WCAG AAA). Pages and cards stay light or dark enough for that.",
  },
  { value: "aa", label: "Easy to read", hint: "Everything 4.5:1 (WCAG AA). Any page colour works; the text moves to suit it." },
  { value: "off", label: "Exactly my colours", hint: "Nothing moves. Above shows anything that falls short." },
];

const BACKGROUND_LABELS: Record<"plain" | BackgroundKind, string> = {
  plain: "None",
  glow: "Glow",
  gradient: "Gradient",
  dots: "Dots",
  grid: "Grid",
  lines: "Lines",
};
const DIRECTION_LABELS: Record<GradientDirection, string> = {
  down: "Top to bottom",
  diagonal: "Corner to corner",
  across: "Side to side",
  middle: "From the middle",
};
const CARD_LABELS: Record<"soft" | CardLook, { label: string; hint: string }> = {
  soft: { label: "Soft shadow", hint: "As the app" },
  flat: { label: "Flat", hint: "No shadow" },
  floating: { label: "Floating", hint: "A deep shadow" },
  outlined: { label: "Outlined", hint: "Ink edge, hard shadow" },
};

const STARTING_GLASS: OwnGlass = { clarity: 45, frost: false, menus: true, bar: true, edge: 60 };

/** A picture of `kind` in the theme's colours, as picking it first gives. */
function startingBackground(kind: BackgroundKind, look: OwnThemeLook): OwnBackground {
  const light = ownThemeMode(look) === "light";
  const [, , ah] = hexOklch(look.accent);
  const before = look.background;
  if (kind === "glow") return { kind, colour: oklchHex(light ? 0.78 : 0.55, 0.13, (ah + 40) % 360), strength: 45 };
  // The page shades into a tint of the accent.
  if (kind === "gradient") return { kind, colour: oklchHex(light ? 0.86 : 0.32, 0.08, ah), strength: 100, direction: "diagonal" };
  // Between patterns, the ink and strength stay as they were.
  if (before && before.kind !== "glow" && before.kind !== "gradient") return { ...before, kind };
  return { kind, colour: ownThemeTokens(look)["--foreground"], strength: light ? 14 : 12 };
}

/** A built-in theme's colours, read off an element wearing it, and its
 *  corners; a glass theme's glass too. */
function builtInLook(t: ThemeDef): OwnThemeLook | null {
  const probe = document.createElement("div");
  probe.setAttribute("data-theme", t.id);
  // Dark has no block of its own: it's the .dark class's colours.
  if (t.id === "dark") probe.className = "dark";
  probe.hidden = true;
  document.body.appendChild(probe);
  try {
    const style = getComputedStyle(probe);
    const read = (name: string) => cssColourHex(style.getPropertyValue(name));
    const [page, card, text, accent] = ["--background", "--card", "--foreground", "--primary"].map(read);
    if (!page || !card || !text || !accent) return null;
    const look: OwnThemeLook = { page, card, text, accent, contrast: "aa" };
    const radius = style.getPropertyValue("--radius").trim();
    const rem = /^([\d.]+)rem$/.exec(radius);
    if (rem) look.corners = Math.min(CORNERS_MAX, Math.round(Number(rem[1]) * 16));
    else if (radius === "0" || radius === "0px") look.corners = 0;
    if (t.category === "glass") {
      look.glass = STARTING_GLASS;
      look.background = startingBackground("glow", look);
    }
    return look;
  } finally {
    probe.remove();
  }
}

/**
 * The theme being made, worn by the whole page while the studio is open
 * ("Show on this page"): its block and rules in a <style> of their own, and
 * <html> switched to it. Colours change on every movement of a colour
 * picker, so the change waits for the next frame, and what would ease from
 * one colour to the next changes at once (data-theme-changing, as when a
 * theme is picked).
 */
export function useDraftOnPage(look: OwnThemeLook, on: boolean) {
  const frame = useRef(0);
  useEffect(() => {
    if (!on) return;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const root = document.documentElement;
      let style = document.getElementById("theme-studio-draft");
      if (!style) {
        style = document.createElement("style");
        style.id = "theme-studio-draft";
      }
      // Last in the page, after every own theme's rules.
      if (style.parentNode !== document.body || style !== document.body.lastElementChild) document.body.appendChild(style);
      style.textContent = ownThemeCss(DRAFT_THEME_ID, look);
      root.setAttribute("data-theme-changing", "");
      const { darkIds, backgrounds, ownBackgroundIds } = themeTables();
      const dark = ownThemeMode(look) === "dark";
      applyThemeSetting(
        DRAFT_THEME_ID,
        dark ? [...darkIds, DRAFT_THEME_ID] : darkIds,
        { ...backgrounds, [DRAFT_THEME_ID]: ownThemeTokens(look)["--background"] },
        look.background ? [...ownBackgroundIds, DRAFT_THEME_ID] : ownBackgroundIds,
      );
      requestAnimationFrame(() => requestAnimationFrame(() => root.removeAttribute("data-theme-changing")));
    });
  }, [look, on]);

  // Off, or the studio closed: the page's own theme again.
  useEffect(() => {
    if (!on) return;
    return () => {
      cancelAnimationFrame(frame.current);
      document.getElementById("theme-studio-draft")?.remove();
      showPageTheme();
    };
  }, [on]);
}

/** A switch, as the studio's yes-or-no settings are. */
function Switch({ checked, onChange, children, hint }: { checked: boolean; onChange: (on: boolean) => void; children: ReactNode; hint?: string }) {
  const hintId = useId();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-describedby={hint ? hintId : undefined}
      onClick={() => onChange(!checked)}
      className="flex items-start gap-2.5 rounded-md py-1 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="grid">
        <span>{children}</span>
        {hint && (
          <span id={hintId} className="text-xs text-muted-foreground">
            {hint}
          </span>
        )}
      </span>
      {/* The track last, drawn first: the whole-app restyles draw a
          switch's last span as their own box or toggle (restyles.css). */}
      <span
        className={cn(
          "relative order-first mt-0.5 h-4 w-7 shrink-0 rounded-full bg-muted ring-1 ring-foreground/15 transition-colors",
          checked && "bg-primary ring-primary",
        )}
      >
        <span className={cn("absolute top-0.5 left-0.5 size-3 rounded-full bg-background shadow transition-transform", checked && "translate-x-3")} />
      </span>
    </button>
  );
}

/** A slider with its value beside its name. */
function Range({
  label,
  value,
  min,
  max,
  unit = "",
  valueText,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  unit?: string;
  valueText?: string;
  onChange: (n: number) => void;
}) {
  const id = useId();
  const text = valueText ?? `${value}${unit}`;
  return (
    <div className="grid gap-1">
      <span className="flex items-baseline justify-between gap-2 text-sm">
        <label htmlFor={id}>{label}</label>
        <span aria-hidden className="text-xs text-muted-foreground tabular-nums">
          {text}
        </span>
      </span>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        value={value}
        aria-valuetext={text}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-primary"
      />
    </div>
  );
}

/** A row of choices, one picked, each a small tile. */
function Choices<T extends string>({
  label,
  value,
  options,
  onChange,
  tile,
  columns = "grid-cols-3",
}: {
  label: string;
  value: T;
  options: { value: T; label: string; hint?: string }[];
  onChange: (v: T) => void;
  tile?: (v: T) => ReactNode;
  columns?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn("grid gap-1.5", columns)}
      onKeyDown={(e) => radioGroupKeyDown(e)}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          tabIndex={value === o.value ? 0 : -1}
          title={o.hint}
          onClick={() => onChange(o.value)}
          className={cn(
            "grid gap-1 rounded-lg border border-border p-1.5 text-left text-xs outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
            value === o.value && "border-primary ring-1 ring-primary",
          )}
        >
          {tile?.(o.value)}
          <span className="truncate font-medium">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/** One of the four colours: a swatch that opens the colour picker, the
 *  colour as hex to type into, and a few that go with the rest. */
function ColourRow({
  slot,
  label,
  hint,
  value,
  adjusted,
  suggestions,
  swatches,
  onChange,
}: {
  slot: ColourSlot;
  label: string;
  hint: string;
  value: string;
  adjusted: string | null;
  suggestions: string[];
  swatches: string[];
  onChange: (hex: string) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const id = `studio-${slot}`;
  return (
    <div className="grid gap-1.5" data-studio-slot={slot}>
      <div className="flex items-center gap-3">
        <ColourPicker value={value} onChange={onChange} label={label} swatches={swatches} />
        <div className="min-w-0 flex-1">
          <label htmlFor={id} className="text-sm font-medium">
            {label}
          </label>
          <p className="truncate text-xs text-muted-foreground">{hint}</p>
        </div>
        <Input
          id={id}
          value={typed ?? value}
          spellCheck={false}
          autoComplete="off"
          aria-label={`${label} as hex`}
          className="h-8 w-24 font-mono text-xs uppercase"
          onChange={(e) => {
            const text = e.target.value;
            setTyped(text);
            const hex = (text.startsWith("#") ? text : `#${text}`).toLowerCase();
            if (/^#[0-9a-f]{6}$/.test(hex)) onChange(hex);
          }}
          onBlur={() => {
            // Anything else CSS calls a colour ("teal", "rgb(…)") is taken
            // once the box is left.
            if (typed !== null) {
              const hex = cssColourHex(typed);
              if (hex && hex !== value) onChange(hex);
            }
            setTyped(null);
          }}
        />
      </div>
      <div className="flex flex-wrap items-center gap-1.5 pl-13" role="group" aria-label={`Suggested ${label.toLowerCase()} colours`}>
        {suggestions.map((hex) => (
          <button
            key={hex}
            type="button"
            aria-label={hex}
            aria-pressed={hex === value}
            onClick={() => onChange(hex)}
            className={cn(
              "size-5 rounded-full border border-foreground/20 ring-offset-1 ring-offset-background outline-none transition-transform hover:scale-115 focus-visible:ring-2 focus-visible:ring-ring",
              hex === value && "ring-2 ring-primary",
            )}
            style={{ backgroundColor: hex }}
          />
        ))}
      </div>
      {adjusted && <p className="pl-13 text-xs text-muted-foreground">{adjusted}</p>}
    </div>
  );
}

/** The colours beyond the four: each worked out until picked, and back to
 *  worked out with its reset button. */
function MoreColours({
  look,
  swatches,
  onChange,
}: {
  look: OwnThemeLook;
  swatches: string[];
  onChange: (slot: ExtraSlot, hex: string | null) => void;
}) {
  const more = look.more ?? {};
  const row = (slot: ExtraSlot, label: string, hint: string) => {
    const picked = more[slot];
    const shown = shownColour(look, slot);
    const moved = picked && shown !== picked;
    return (
      <li key={slot} className="flex items-center gap-2.5" data-studio-slot={slot}>
        <ColourPicker
          value={picked ?? shown}
          onChange={(hex) => onChange(slot, hex)}
          label={label}
          swatches={swatches}
          className={cn("size-8", !picked && "border-dashed")}
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm">{label}</p>
          <p className="truncate text-xs text-muted-foreground">
            {picked ? (moved ? `Shows as ${shown.toUpperCase()}, to stay readable` : picked.toUpperCase()) : `Worked out · ${hint}`}
          </p>
        </div>
        {picked && (
          <Button type="button" variant="ghost" size="icon-xs" title="Work it out again" aria-label={`Work ${label.toLowerCase()} out again`} onClick={() => onChange(slot, null)}>
            <RotateCcw />
          </Button>
        )}
      </li>
    );
  };
  return (
    <div className="grid gap-2">
      <ul className="grid gap-2.5">
        {EXTRAS.map(({ slot, label, hint }) => row(slot, label, hint))}
        <li className="flex items-center gap-2.5" data-studio-slot="charts">
          {/* Overlapping a little, each keeps a 26 px target (WCAG 2.5.8). */}
          <div className="flex shrink-0 -space-x-1.5">
            {CHARTS.map((slot, i) => (
              <ColourPicker
                key={slot}
                value={more[slot] ?? shownColour(look, slot)}
                onChange={(hex) => onChange(slot, hex)}
                label={`Chart colour ${i + 1}`}
                swatches={swatches}
                className={cn("size-8 ring-2 ring-card", !more[slot] && "border-dashed")}
              />
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm">Charts</p>
            <p className="truncate text-xs text-muted-foreground">Bars and rings on Stats, in order</p>
          </div>
          {CHARTS.some((s) => more[s]) && (
            <Button type="button" variant="ghost" size="icon-xs" title="Work them out again" aria-label="Work the chart colours out again" onClick={() => CHARTS.forEach((s) => onChange(s, null))}>
              <RotateCcw />
            </Button>
          )}
        </li>
      </ul>
    </div>
  );
}

/** A little of the page as a background would draw it, for its tile. */
function BackgroundTile({ look, kind }: { look: OwnThemeLook; kind: "plain" | BackgroundKind }) {
  const sample: OwnThemeLook = { ...look, background: kind === "plain" ? undefined : look.background?.kind === kind ? look.background : startingBackground(kind, look) };
  const vars = ownThemeVars(sample);
  return (
    <span
      aria-hidden
      className="block h-9 rounded-md border border-foreground/10"
      style={{
        backgroundColor: ownThemeTokens(sample)["--background"],
        backgroundImage: vars["--page-gradient"],
        backgroundSize: vars["--page-size"],
      }}
    />
  );
}

/** A card of the kind, for its tile. */
function CardTile({ look, kind }: { look: OwnThemeLook; kind: "soft" | CardLook }) {
  const tokens = ownThemeTokens(look);
  const ink = tokens["--foreground"];
  const shadow = {
    soft: "0 4px 8px -4px rgb(0 0 0 / 0.3)",
    flat: "none",
    floating: "0 8px 14px -6px rgb(0 0 0 / 0.45)",
    outlined: `3px 3px 0 ${ink}`,
  }[kind];
  return (
    <span aria-hidden className="flex h-9 items-center justify-center rounded-md" style={{ backgroundColor: tokens["--background"] }}>
      <span
        className="h-5 w-10 rounded-sm"
        style={{
          backgroundColor: tokens["--card"],
          boxShadow: shadow,
          outline: kind === "outlined" ? `1.5px solid ${ink}` : `1px solid ${tokens["--border"]}`,
        }}
      />
    </span>
  );
}

/**
 * A little of the app in the theme: a top bar, a book being read with its
 * progress and buttons, two Stats tiles, a menu open over them, a link, a
 * tag and a warning. Drawn from the worked-out theme with the same rules
 * the page gets (lib/own-themes.ts ownThemeRules), on class names of its
 * own so the page's theme can't reach in, so it is what the theme will be:
 * glass, picture, corners, shadows, faces and all.
 *
 * Its cards are bg-(--card), not bg-card: whole-app restyles (KDE Plasma,
 * Ventura, Big Sur, Material You…) paint every bordered bg-card their own
 * colour, which would reach in here.
 */
export function ThemePreview({ look, className }: { look: OwnThemeLook; className?: string }) {
  const scope = "own-preview-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const tokens = ownThemeTokens(look);
  const vars = ownThemeVars(look);
  const light = ownThemeMode(look) === "light";
  const body = look.bodyFont ? fontById(look.bodyFont) : undefined;
  const places: RulePlaces = {
    at: `.${scope}`,
    root: null,
    surface: ".op-card",
    tile: ".op-card:hover",
    card: ".op-card",
    menus: ".op-menu",
    bar: ".op-bar",
    headings: ".op-heading",
  };
  const style = {
    ...tokens,
    ...vars,
    "--radius": vars["--radius"] ?? `${USUAL_CORNERS / 16}rem`,
    "--heading-font": vars["--heading-font"] ?? "initial",
    "--surface-shadow":
      previewShadow(look) ??
      (light
        ? "0 1px 2px -1px rgb(0 0 0 / 0.08), 0 10px 24px -14px rgb(0 0 0 / 0.16)"
        : "inset 0 1px 0 rgb(255 255 255 / 0.05), 0 12px 28px -14px rgb(0 0 0 / 0.6)"),
    backgroundColor: tokens["--background"],
    backgroundImage: vars["--page-gradient"],
    backgroundSize: vars["--page-size"],
    fontFamily: body ? fontFamily(body) : undefined,
  } as React.CSSProperties;
  return (
    <div
      aria-hidden
      className={cn("relative overflow-hidden rounded-xl border border-border text-foreground shadow-sm select-none", scope, className)}
      style={style}
    >
      <style>{ownThemeRules(look, places)}</style>
      <div className="op-bar flex items-center gap-3 border-b border-border bg-background/75 px-3 py-2 text-xs">
        <span className="font-heading font-semibold">MyReads</span>
        <span className="font-medium underline decoration-primary decoration-2 underline-offset-4">Library</span>
        <span className="text-muted-foreground">Now reading</span>
        <span className="text-muted-foreground">Stats</span>
      </div>
      <div className="grid gap-2.5 p-3">
        <p className="op-heading font-heading text-base leading-tight font-semibold">Now reading</p>
        <div className="op-card flex gap-3 rounded-lg border border-border bg-(--card) p-2.5 shadow-(--surface-shadow)">
          <div
            className="flex h-[4.5rem] w-12 shrink-0 items-end rounded-sm p-1 text-[7px] leading-tight font-semibold text-primary-foreground shadow"
            style={{ background: "linear-gradient(160deg, var(--primary), color-mix(in oklab, var(--primary) 55%, var(--foreground)))" }}
          >
            The Left Hand of Darkness
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-heading text-sm font-medium">The Left Hand of Darkness</p>
            <p className="truncate text-xs text-muted-foreground">Ursula K. Le Guin</p>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
              <div className="h-full w-[62%] rounded-full bg-primary" />
            </div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">p. 188 of 304 · 62%</p>
            <div className="mt-1.5 flex gap-1.5">
              <span className="rounded-md bg-primary px-2 py-0.5 text-[11px] font-medium text-primary-foreground">+10 pages</span>
              <span className="rounded-md border border-border bg-background px-2 py-0.5 text-[11px] font-medium">Finished</span>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="op-card rounded-lg border border-border bg-(--card) p-2.5 shadow-(--surface-shadow)">
            <p className="text-lg leading-tight font-semibold">42</p>
            <p className="text-[11px] text-muted-foreground">books this year</p>
          </div>
          <div className="op-card flex items-end gap-1 rounded-lg border border-border bg-(--card) p-2.5 shadow-(--surface-shadow)">
            {[1, 2, 3, 4, 5].map((n, i) => (
              <span
                key={n}
                className="flex-1 rounded-sm"
                style={{ height: `${[45, 80, 60, 95, 70][i] * 0.36}px`, background: `var(--chart-${n})` }}
              />
            ))}
          </div>
        </div>
        <p className="text-xs">
          <span className="text-primary underline underline-offset-2">See all 12</span>
          <span className="text-muted-foreground"> · </span>
          <span className="rounded-full bg-secondary px-1.5 py-0.5 text-[11px] text-secondary-foreground">Fantasy</span>
          <span className="text-muted-foreground"> · </span>
          <span className="text-destructive">Overdue</span>
        </p>
        <div className="op-card grid rounded-lg border border-border bg-(--card) px-2.5 py-1 text-xs shadow-(--surface-shadow)">
          {[
            ["Piranesi", "Susanna Clarke"],
            ["Circe", "Madeline Miller"],
          ].map(([title, author], i) => (
            <p key={title} className={cn("flex items-baseline gap-1.5 py-1", i > 0 && "border-t border-border")}>
              <span className="font-medium">{title}</span>
              <span className="truncate text-muted-foreground">{author}</span>
            </p>
          ))}
        </div>
      </div>
      {/* A menu open over the list, as glass shows best over writing. */}
      <div className="op-menu absolute right-3 bottom-2 grid w-28 gap-px rounded-md border border-border bg-popover p-1 text-[11px] text-popover-foreground shadow-lg">
        <span className="rounded-sm px-1.5 py-0.5">Want to read</span>
        <span className="flex items-center justify-between rounded-sm bg-accent px-1.5 py-0.5 text-accent-foreground">
          Reading <Check className="size-3" />
        </span>
        <span className="rounded-sm px-1.5 py-0.5">Read</span>
      </div>
    </div>
  );
}

/** How readable the theme is held, and how its text, quiet text, accent
 *  and buttons read on what's behind them. */
function Readability({ look, onLevel }: { look: OwnThemeLook; onLevel: (level: OwnContrast) => void }) {
  const level = look.contrast ?? "aaa";
  const checks = readingChecks(look);
  const short = checks.filter((c) => c.ratio < c.needed - 0.005);
  const groupId = useId();
  return (
    <div className="grid gap-2 rounded-lg bg-muted/60 p-2.5 text-xs">
      <p id={groupId} className="font-medium">
        {short.length === 0 ? "Reads well" : `${short.length === 1 ? "One kind" : `${short.length} kinds`} of text ${short.length === 1 ? "falls" : "fall"} short`}
      </p>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-0.5">
        {checks.map(({ label, ratio, needed }) => {
          const ok = ratio >= needed - 0.005;
          return (
            <li key={label} className="flex items-center gap-1">
              {ok ? <Check className="size-3 text-primary" aria-hidden /> : <AlertTriangle className="size-3 text-destructive-strong" aria-hidden />}
              <span>{label}</span>
              <span className={cn("ml-auto tabular-nums", ok ? "text-muted-foreground" : "font-medium text-destructive-strong")} title={`At least ${needed}:1`}>
                {ratio.toFixed(1)}:1
                <span className="sr-only">{ok ? `, at least ${needed}:1` : `, short of ${needed}:1`}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <div role="radiogroup" aria-labelledby={groupId} className="grid gap-1" onKeyDown={(e) => radioGroupKeyDown(e)}>
        {CONTRASTS.map((c) => (
          <button
            key={c.value}
            type="button"
            role="radio"
            aria-checked={level === c.value}
            tabIndex={level === c.value ? 0 : -1}
            onClick={() => onLevel(c.value)}
            aria-labelledby={`${groupId}-${c.value}`}
            aria-describedby={`${groupId}-${c.value}-hint`}
            className={cn(
              "grid rounded-md px-2 py-1 text-left outline-none transition-colors hover:bg-background/60 focus-visible:ring-2 focus-visible:ring-ring",
              level === c.value && "bg-background ring-1 ring-primary/50",
            )}
          >
            <span id={`${groupId}-${c.value}`} className="font-medium">
              {c.label}
            </span>
            <span id={`${groupId}-${c.value}-hint`} className="text-muted-foreground">
              {c.hint}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** A button in the row of ways to start. */
function StartButton({ icon, children, ...props }: { icon: ReactNode; children: ReactNode } & React.ComponentProps<typeof Button>) {
  return (
    <Button type="button" variant="outline" size="sm" {...props}>
      {icon}
      {children}
    </Button>
  );
}

/** A heading and a note for a part of a tab. */
function Part({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="grid gap-2.5">
      <div>
        <h5 className="text-sm font-semibold">{title}</h5>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </div>
      {children}
    </section>
  );
}

/** The reader's own settings that win over a theme's, by name, for the
 *  studio to say so. Null where the theme's shows. */
export type ReaderWins = {
  accent: string | null;
  corners: string | null;
  headingFont: string | null;
  bodyFont: string | null;
};

/**
 * The theme studio: four colours (or a book's cover, a photo, a built-in
 * theme, a pasted code, or chance) made into a theme, and everything more
 * a theme can be: any other colour by hand, a picture behind the page,
 * glass, corners, card shadows and faces. Shown on the whole page while
 * it's made, and in a little of the app beside the controls.
 */
export function ThemeStudio({
  initial,
  start = null,
  readerWins,
  onSave,
  onClose,
  onDelete,
}: {
  /** The theme being changed, or null for a new one. */
  initial: (OwnThemeLook & { name: string }) | null;
  /** What a new theme starts from (one someone shared, to change before
   *  it's added); the studio's own start when left out. */
  start?: SharedTheme | null;
  readerWins: ReaderWins;
  onSave: (theme: OwnThemeLook & { name: string }, use: boolean) => void;
  onClose: () => void;
  onDelete?: () => void;
}) {
  const [look, setLook] = useState<OwnThemeLook>(
    () => (initial && cleanThemeLook(initial)) || (start && cleanThemeLook(start)) || STARTING_LOOK,
  );
  const [name, setName] = useState(initial?.name ?? start?.name ?? "");
  const [onPage, setOnPage] = useState(true);
  const [tab, setTab] = useState("colours");
  const [panel, setPanel] = useState<null | "covers" | "code">(null);
  const [covers, setCovers] = useState<StudioCover[] | null>(null);
  const [palette, setPalette] = useState<{ from: string; colours: string[] } | null>(null);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [glassNote, setGlassNote] = useState(false);
  const [fromThemeOpen, setFromThemeOpen] = useState(false);
  const photoRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useDraftOnPage(look, onPage);
  const tokens = useMemo(() => ownThemeTokens(look), [look]);
  const adjusted = useMemo(() => adjustedColours(look), [look]);
  const mode = ownThemeMode(look);
  // The theme's colours, offered in every colour picker.
  const swatches = useMemo(
    () => [...new Set([look.page, look.card, look.text, look.accent, ...Object.values(look.more ?? {}), ...(palette?.colours ?? [])])],
    [look, palette],
  );

  useEffect(() => {
    rootRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, []);

  // A face from public/fonts needs its @font-face rule on the page.
  useEffect(() => {
    if ([look.headingFont, look.bodyFont].some((id) => id && fontById(id)?.google)) loadAllFontRules();
  }, [look.headingFont, look.bodyFont]);

  function change(patch: Partial<OwnThemeLook>) {
    setLook((l) => ({ ...l, ...patch }));
  }

  function set(slot: ColourSlot, hex: string) {
    change({ [slot]: hex });
  }

  function setMore(slot: ExtraSlot, hex: string | null) {
    setLook((l) => {
      const more = { ...l.more };
      if (hex) more[slot] = hex;
      else delete more[slot];
      const next: OwnThemeLook = { ...l, more };
      if (Object.keys(more).length === 0) delete next.more;
      return next;
    });
  }

  /** New colours, keeping everything else the theme brings. */
  function take(next: Colours, newName?: string) {
    setLook((l) => ({ ...l, ...next }));
    if (newName) setName(newName);
  }

  function switchMode(to: "light" | "dark") {
    if (to !== mode) setLook((l) => twinTheme(l));
  }

  function setBackground(kind: "plain" | BackgroundKind) {
    setLook((l) => {
      const next = { ...l };
      if (kind === "plain") delete next.background;
      else next.background = l.background?.kind === kind ? l.background : startingBackground(kind, l);
      return next;
    });
  }

  function setGlass(on: boolean) {
    setLook((l) => {
      const next = { ...l };
      if (!on) {
        delete next.glass;
        return next;
      }
      next.glass = STARTING_GLASS;
      // Glass over a plain page shows nothing through it: a soft glow
      // gives it something to.
      if (!next.background) {
        next.background = startingBackground("glow", next);
        setGlassNote(true);
      }
      return next;
    });
  }

  async function fromPicture(src: string, label: string) {
    setNote(null);
    const found = await paletteFromImage(src);
    const next = coloursFromPalette(found, mode);
    if (!next) {
      setNote("That picture's colours couldn't be read. Try another.");
      return;
    }
    setPalette({ from: label, colours: found });
    take(next, label);
  }

  async function openCovers() {
    setPanel(panel === "covers" ? null : "covers");
    if (!covers) {
      try {
        setCovers(await studioCovers());
      } catch {
        setCovers([]);
      }
    }
  }

  function readCode() {
    const { found, problems } = readSharedThemes(code);
    if (!found[0]) {
      setCodeError(problems[0] ?? "That isn’t a MyReads theme’s code.");
      return;
    }
    setCodeError(null);
    setPanel(null);
    setCode("");
    const { name: shared, ...rest } = found[0].theme;
    setLook(rest);
    setName(shared);
  }

  function fromTheme(t: ThemeDef) {
    setFromThemeOpen(false);
    const found = builtInLook(t);
    if (found) {
      setLook(found);
      setName(`My ${t.name}`);
    }
  }

  const adjustedNote = (slot: ColourSlot): string | null => {
    if (!adjusted[slot]) return null;
    const shown = slot === "page" ? tokens["--background"] : slot === "card" ? tokens["--card"] : slot === "text" ? tokens["--foreground"] : tokens["--primary"];
    const what = slot === "page" || slot === "card" ? `kept ${mode === "light" ? "light" : "dark"} enough for text` : "moved to stay readable";
    return `Shows as ${shown.toUpperCase()}: ${what}.`;
  };

  const background = look.background;
  const glass = look.glass;
  const held = heldBack(look);

  return (
    <div
      ref={rootRef}
      role="region"
      aria-label="Theme studio"
      className="grid scroll-mt-20 gap-4 rounded-xl border border-border bg-card p-3 shadow-sm sm:p-4"
    >
      <div className="flex items-start gap-3">
        <Palette className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 flex-1">
          <h4 className="font-heading text-base font-semibold">{initial ? `Change ${initial.name}` : "Make a theme"}</h4>
          <p className="text-xs text-muted-foreground">
            Pick any colours, or start from a cover, a photo or another theme. Then give it glass, a background, corners
            and faces of its own.
          </p>
        </div>
        <Button type="button" variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close the theme studio">
          <X />
        </Button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <StartButton icon={<Shuffle />} onClick={() => { const r = randomTheme(mode); const { name: n, ...c } = r; setPalette(null); take(c, n); }}>
          Surprise me
        </StartButton>
        <StartButton icon={<BookImage />} aria-expanded={panel === "covers"} onClick={openCovers}>
          From a cover
        </StartButton>
        <StartButton icon={<ImageUp />} onClick={() => photoRef.current?.click()}>
          From a photo
        </StartButton>
        <input
          ref={photoRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            const url = URL.createObjectURL(file);
            await fromPicture(url, file.name.replace(/\.[^.]+$/, "").slice(0, 40) || "From a photo");
            URL.revokeObjectURL(url);
          }}
        />
        <Popover open={fromThemeOpen} onOpenChange={setFromThemeOpen}>
          <PopoverTrigger asChild>
            <StartButton icon={<Palette />}>From a theme</StartButton>
          </PopoverTrigger>
          <PopoverContent align="start" aria-label="Start from a theme" className="max-h-(--radix-popover-content-available-height) overflow-y-auto">
            <ThemeSwatches themes={THEMES} isSelected={() => false} onPick={fromTheme} caption="Start from a theme" />
          </PopoverContent>
        </Popover>
        <StartButton icon={<ClipboardPaste />} aria-expanded={panel === "code"} onClick={() => setPanel(panel === "code" ? null : "code")}>
          Paste a code
        </StartButton>
      </div>

      {panel === "covers" && (
        <div className="grid gap-1.5">
          <p className="text-xs text-muted-foreground">Books you’re reading first. Tap a cover to take its colours.</p>
          {covers === null ? (
            <p className="text-xs text-muted-foreground">Finding your covers…</p>
          ) : covers.length === 0 ? (
            <p className="text-xs text-muted-foreground">No covers kept on this server yet. A photo works too.</p>
          ) : (
            <div className="scroll-row flex gap-2 overflow-x-auto pb-1">
              {covers.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  title={c.title}
                  onClick={() => fromPicture(coverAt(c.cover, 160), c.title.slice(0, 40))}
                  className="shrink-0 overflow-hidden rounded-sm shadow-sm ring-offset-2 ring-offset-card outline-none transition-transform hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={coverAt(c.cover, 160)} alt={c.title} className="h-20 w-auto" loading="lazy" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {panel === "code" && (
        <div className="grid gap-1.5">
          <label htmlFor="studio-code" className="text-xs text-muted-foreground">
            Paste a theme someone shared with you: its code, which starts with MYREADS-THEME, or a link to it.
          </label>
          <div className="flex gap-2">
            <Input
              id="studio-code"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setCodeError(null);
              }}
              placeholder="MYREADS-THEME-3:…"
              className="font-mono text-xs"
              aria-invalid={codeError ? true : undefined}
            />
            <Button type="button" size="sm" className="h-8" onClick={readCode} disabled={!code.trim()}>
              Use the code
            </Button>
          </div>
          {codeError && <p className="text-xs text-destructive-strong">{codeError}</p>}
        </div>
      )}

      {palette && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span>Colours in {palette.from}:</span>
          {palette.colours.map((hex) => (
            <button
              key={hex}
              type="button"
              title={`Use ${hex.toUpperCase()} as the accent`}
              aria-label={`Use ${hex.toUpperCase()} as the accent`}
              onClick={() => set("accent", hex)}
              className="size-5 rounded-full border border-foreground/20 outline-none transition-transform hover:scale-115 focus-visible:ring-2 focus-visible:ring-ring"
              style={{ backgroundColor: hex }}
            />
          ))}
          <span>Tap one for the accent.</span>
        </div>
      )}
      {note && <p className="text-xs text-destructive-strong">{note}</p>}

      <div className="grid gap-5 md:grid-cols-[1fr_20rem]">
        <div className="grid content-start gap-4">
          <div className="grid gap-1.5 sm:grid-cols-[1fr_auto] sm:items-end sm:gap-3">
            <div className="grid gap-1">
              <label htmlFor="studio-name" className="text-sm font-medium">
                Name
              </label>
              <Input
                id="studio-name"
                value={name}
                maxLength={40}
                placeholder="My theme"
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div role="radiogroup" aria-label="Light or dark" className="flex justify-self-start rounded-lg border border-border p-0.5">
              {(["light", "dark"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={mode === m}
                  onClick={() => switchMode(m)}
                  className={cn(
                    "flex h-7 items-center gap-1 rounded-md px-2.5 text-xs font-medium transition-colors",
                    mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {m === "light" ? <Sun className="size-3.5" aria-hidden /> : <Moon className="size-3.5" aria-hidden />}
                  {m === "light" ? "Light" : "Dark"}
                </button>
              ))}
            </div>
          </div>

          <Tabs value={tab} onValueChange={setTab} className="gap-4">
            {/* Each tab as wide as its name, which takes two lines on a
                phone rather than push the third past the edge. */}
            <TabsList aria-label="What to change" className="flex w-full group-data-horizontal/tabs:h-auto">
              {[
                ["colours", "Colours"],
                ["glass", "Glass and background"],
                ["shape", "Shape and text"],
              ].map(([value, label]) => (
                <TabsTrigger key={value} value={value} className="h-auto min-h-7 flex-auto py-1 text-xs leading-tight whitespace-normal sm:text-sm">
                  {label}
                </TabsTrigger>
              ))}
            </TabsList>

            <TabsContent value="colours" className="grid content-start gap-4">
              {SLOTS.map(({ slot, label, hint }) => (
                <ColourRow
                  key={slot}
                  slot={slot}
                  label={label}
                  hint={hint}
                  value={look[slot]}
                  adjusted={adjustedNote(slot)}
                  suggestions={colourSuggestions(slot, look)}
                  swatches={swatches}
                  onChange={(hex) => set(slot, hex)}
                />
              ))}
              {readerWins.accent && (
                <p className="rounded-lg bg-muted/60 p-2.5 text-xs text-muted-foreground">
                  Your accent colour ({readerWins.accent}, in Look › Colours and page) shows instead of this theme’s
                  accent. Set it to Theme to see this one.
                </p>
              )}
              <Part title="Every other colour" note="Worked out from the four above until you pick one. The arrow puts one back.">
                <MoreColours look={look} swatches={swatches} onChange={setMore} />
              </Part>
            </TabsContent>

            <TabsContent value="glass" className="grid content-start gap-5">
              <Part
                title="Behind the page"
                note={
                  background
                    ? "Shows instead of your Background setting (texture, scene or photo) while this theme is on."
                    : "None: your Background setting shows behind this theme, as behind any other."
                }
              >
                <Choices
                  label="Behind the page"
                  value={background?.kind ?? "plain"}
                  options={(["plain", ...BACKGROUND_KINDS] as const).map((k) => ({ value: k, label: BACKGROUND_LABELS[k] }))}
                  onChange={setBackground}
                  tile={(k) => <BackgroundTile look={look} kind={k} />}
                />
                {background && (
                  <div className="grid gap-3 rounded-lg border border-border p-2.5">
                    <div className="flex items-center gap-2.5">
                      <ColourPicker
                        value={background.colour}
                        onChange={(hex) => change({ background: { ...background, colour: hex } })}
                        label={background.kind === "glow" ? "Glow colour" : background.kind === "gradient" ? "Gradient colour" : "Pattern colour"}
                        swatches={swatches}
                        className="size-8"
                      />
                      <div className="min-w-0 flex-1 text-sm">
                        {background.kind === "glow"
                          ? "The glow’s colour, with the accent’s in the other corner"
                          : background.kind === "gradient"
                            ? "The colour the page shades into"
                            : "The pattern’s ink"}
                      </div>
                    </div>
                    <Range
                      label="Strength"
                      value={background.strength}
                      min={background.kind === "glow" || background.kind === "gradient" ? 5 : 3}
                      max={background.kind === "glow" || background.kind === "gradient" ? 100 : 60}
                      unit="%"
                      onChange={(n) => change({ background: { ...background, strength: n } })}
                    />
                    {held.strength !== null && (
                      <p className="-mt-2 text-xs text-muted-foreground">Shows at {held.strength}%, so the text on it stays readable.</p>
                    )}
                    {background.kind === "gradient" && (
                      <Choices
                        label="Which way"
                        columns="grid-cols-2"
                        value={background.direction ?? "down"}
                        options={(Object.keys(DIRECTION_LABELS) as GradientDirection[]).map((d) => ({ value: d, label: DIRECTION_LABELS[d] }))}
                        onChange={(d) => change({ background: { ...background, direction: d } })}
                      />
                    )}
                  </div>
                )}
              </Part>

              <Part title="Glass" note="Cards you can see the background through, with light caught on their edges.">
                <Switch checked={!!glass} onChange={setGlass}>
                  Glass cards
                </Switch>
                {glassNote && glass && background?.kind === "glow" && (
                  <p className="text-xs text-muted-foreground" role="status">
                    Added a soft glow behind the page, for the glass to show. Change it above.
                  </p>
                )}
                {glass && (
                  <div className="grid gap-3 rounded-lg border border-border p-2.5">
                    <Range label="See-through" value={glass.clarity} min={10} max={90} unit="%" onChange={(n) => change({ glass: { ...glass, clarity: n } })} />
                    {held.clarity !== null && (
                      <p className="-mt-2 text-xs text-muted-foreground">
                        Shows at {held.clarity}%, so the text on the cards stays readable over what’s behind them.
                      </p>
                    )}
                    <Range label="Light on the edges" value={glass.edge} min={0} max={100} unit="%" onChange={(n) => change({ glass: { ...glass, edge: n } })} />
                    <Switch checked={glass.frost} onChange={(on) => change({ glass: { ...glass, frost: on } })} hint="Blurs what shows through. A little more work for older phones.">
                      Frosted
                    </Switch>
                    <Switch checked={glass.menus} onChange={(on) => change({ glass: { ...glass, menus: on } })}>
                      Menus and dialogs under glass
                    </Switch>
                    <Switch checked={glass.bar} onChange={(on) => change({ glass: { ...glass, bar: on } })}>
                      Top bar under glass
                    </Switch>
                  </div>
                )}
              </Part>
            </TabsContent>

            <TabsContent value="shape" className="grid content-start gap-5">
              <Part
                title="Corners"
                note={readerWins.corners ? `Your Corners setting (${readerWins.corners}) shows instead. Set it to “As the theme has them” to see these.` : undefined}
              >
                <Range
                  label="Roundness"
                  value={look.corners ?? USUAL_CORNERS}
                  min={0}
                  max={CORNERS_MAX}
                  valueText={
                    (look.corners ?? USUAL_CORNERS) === 0
                      ? "Square"
                      : (look.corners ?? USUAL_CORNERS) === USUAL_CORNERS
                        ? "As the app"
                        : `${look.corners}px`
                  }
                  onChange={(n) => change({ corners: n })}
                />
              </Part>
              <Part title="Cards">
                <Choices
                  label="Cards"
                  columns="grid-cols-2 sm:grid-cols-4"
                  value={look.cards ?? "soft"}
                  options={(Object.keys(CARD_LABELS) as ("soft" | CardLook)[]).map((k) => ({ value: k, ...CARD_LABELS[k] }))}
                  onChange={(k) => {
                    setLook((l) => {
                      const next = { ...l };
                      if (k === "soft") delete next.cards;
                      else next.cards = k;
                      return next;
                    });
                  }}
                  tile={(k) => <CardTile look={look} kind={k} />}
                />
              </Part>
              <Part
                title="Faces"
                note={
                  readerWins.headingFont || readerWins.bodyFont
                    ? `Your own picks in Look › Text (${[readerWins.bodyFont, readerWins.headingFont].filter(Boolean).join(", ")}) show instead where you made them.`
                    : "Shown wherever this theme is on, unless you pick faces yourself in Look › Text."
                }
              >
                <FontChoice
                  slot="heading"
                  label="Headings"
                  themeLabel="As the app"
                  value={look.headingFont ?? "theme"}
                  stacked
                  onChange={(id) =>
                    setLook((l) => {
                      const next = { ...l };
                      if (id === "theme") delete next.headingFont;
                      else next.headingFont = id;
                      return next;
                    })
                  }
                />
                <FontChoice
                  slot="body"
                  label="Everything else"
                  themeLabel="As the app"
                  value={look.bodyFont ?? "theme"}
                  stacked
                  onChange={(id) =>
                    setLook((l) => {
                      const next = { ...l };
                      if (id === "theme") delete next.bodyFont;
                      else next.bodyFont = id;
                      return next;
                    })
                  }
                />
              </Part>
            </TabsContent>
          </Tabs>
        </div>
        <div className="grid content-start gap-3 md:sticky md:top-20">
          <ThemePreview look={look} />
          <Readability look={look} onLevel={(level) => change({ contrast: level })} />
          <Switch checked={onPage} onChange={setOnPage}>
            <span className="text-xs">Show it on this whole page while I make it</span>
          </Switch>
        </div>
      </div>

      <div className="-mx-3 -mb-3 flex flex-wrap items-center gap-2 rounded-b-xl border-t border-border bg-muted/40 p-3 sm:-mx-4 sm:-mb-4 sm:px-4">
        {onDelete && (
          <Button type="button" variant="destructive" size="sm" onClick={onDelete}>
            <Trash2 />
            Delete
          </Button>
        )}
        <div className="ml-auto flex flex-wrap gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => onSave({ ...look, name }, false)}>
            Save
          </Button>
          <Button type="button" size="sm" onClick={() => onSave({ ...look, name }, true)}>
            Save and use it
          </Button>
        </div>
      </div>
    </div>
  );
}

/** A theme's colours side by side, for its row in the list: the page (with
 *  its picture, if it has one), the cards, the text and the accent. */
export function ColourStrip({ colours, className }: { colours: OwnThemeLook; className?: string }) {
  const tokens = ownThemeTokens(colours);
  const vars = ownThemeVars(colours);
  return (
    <span aria-hidden className={cn("flex h-8 w-14 shrink-0 overflow-hidden rounded-md border border-foreground/15", className)}>
      {[tokens["--background"], tokens["--card"], tokens["--foreground"], tokens["--primary"]].map((hex, i) => (
        <span
          key={i}
          className="flex-1"
          style={{
            backgroundColor: hex,
            ...(i === 0 && vars["--page-gradient"] && colours.background && (colours.background.kind === "glow" || colours.background.kind === "gradient")
              ? { backgroundImage: vars["--page-gradient"], backgroundSize: "400% 100%" }
              : {}),
          }}
        />
      ))}
    </span>
  );
}
