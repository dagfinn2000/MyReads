"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BookImage, Check, ClipboardPaste, ImageUp, Moon, Palette, Shuffle, Sun, Trash2, X } from "lucide-react";
import { studioCovers, type StudioCover } from "@/lib/actions/own-themes";
import { contrast, isHex, toHex } from "@/lib/colour";
import { coverAt } from "@/lib/cover-src";
import {
  DRAFT_THEME_ID,
  QUIET_RATIO,
  TEXT_RATIO,
  adjustedColours,
  colourSuggestions,
  coloursFromPalette,
  ownThemeBlock,
  ownThemeMode,
  ownThemeTokens,
  randomTheme,
  readThemeShareCode,
  twinColours,
  type ColourSlot,
  type OwnTheme,
  type OwnThemeTokens,
} from "@/lib/own-themes";
import { paletteFromImage } from "@/lib/own-theme-image";
import {
  OWN_BACKGROUND_IDS,
  THEMES,
  applyThemeSetting,
  themeTables,
  type ThemeDef,
} from "@/lib/themes";
import { showPageTheme } from "@/lib/theme-choice";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ThemeSwatches } from "@/components/theme-swatches";

type Colours = Pick<OwnTheme, "page" | "card" | "text" | "accent">;

const SLOTS: { slot: ColourSlot; label: string; hint: string }[] = [
  { slot: "page", label: "Page", hint: "Behind everything" },
  { slot: "card", label: "Cards", hint: "The boxes books and settings sit in" },
  { slot: "text", label: "Text", hint: "Titles, words, numbers" },
  { slot: "accent", label: "Accent", hint: "Buttons, links and progress" },
];

/** What a fresh studio starts from: a calm paper-and-ink light theme. */
export const STARTING_COLOURS: Colours = {
  page: "#f6f1e7",
  card: "#fffdf8",
  text: "#2a2118",
  accent: "#9a3b2e",
};

/** Any CSS colour the browser knows → "#rrggbb", by painting it. */
function cssColourHex(value: string): string | null {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx || !value.trim()) return null;
  ctx.fillStyle = "#000000";
  ctx.fillStyle = value.trim();
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return toHex([r / 255, g / 255, b / 255]);
}

/** A built-in theme's four colours, read off an element wearing it. */
function builtInColours(id: string): Colours | null {
  const probe = document.createElement("div");
  probe.setAttribute("data-theme", id);
  // Dark has no block of its own: it's the .dark class's colours.
  if (id === "dark") probe.className = "dark";
  probe.hidden = true;
  document.body.appendChild(probe);
  try {
    const style = getComputedStyle(probe);
    const read = (name: string) => cssColourHex(style.getPropertyValue(name));
    const [page, card, text, accent] = ["--background", "--card", "--foreground", "--primary"].map(read);
    return page && card && text && accent ? { page, card, text, accent } : null;
  } finally {
    probe.remove();
  }
}

/**
 * The theme being made, worn by the whole page while the studio is open
 * ("Show on this page"): its block in a <style> of its own, and <html>
 * switched to it. Colours change on every movement of a colour picker, so
 * the change waits for the next frame, and what would ease from one colour
 * to the next changes at once (data-theme-changing, as when a theme is
 * picked).
 */
function useDraftOnPage(colours: Colours, on: boolean) {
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
        document.head.appendChild(style);
      }
      style.textContent = ownThemeBlock(DRAFT_THEME_ID, colours);
      root.setAttribute("data-theme-changing", "");
      const { darkIds, backgrounds } = themeTables();
      const dark = ownThemeMode(colours) === "dark";
      applyThemeSetting(
        DRAFT_THEME_ID,
        dark ? [...darkIds, DRAFT_THEME_ID] : darkIds,
        { ...backgrounds, [DRAFT_THEME_ID]: ownThemeTokens(colours)["--background"] },
        OWN_BACKGROUND_IDS,
      );
      requestAnimationFrame(() => requestAnimationFrame(() => root.removeAttribute("data-theme-changing")));
    });
  }, [colours, on]);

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

/** One of the four colours: a swatch that opens the device's colour
 *  picker, the colour as hex to type into, and a few that go with the
 *  rest. */
function ColourRow({
  slot,
  label,
  hint,
  value,
  adjusted,
  suggestions,
  onChange,
}: {
  slot: ColourSlot;
  label: string;
  hint: string;
  value: string;
  adjusted: string | null;
  suggestions: string[];
  onChange: (hex: string) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const id = `studio-${slot}`;
  return (
    <div className="grid gap-1.5" data-studio-slot={slot}>
      <div className="flex items-center gap-3">
        <label
          className="relative size-10 shrink-0 cursor-pointer rounded-full border border-foreground/20 shadow-sm ring-offset-2 ring-offset-background focus-within:ring-2 focus-within:ring-ring"
          style={{ backgroundColor: value }}
        >
          <span className="sr-only">{label}: pick a colour</span>
          <input
            type="color"
            value={value}
            onChange={(e) => onChange(e.target.value.toLowerCase())}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
        </label>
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
            if (isHex(hex)) onChange(hex);
          }}
          onBlur={() => setTyped(null)}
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

/** A little of the app in the theme's colours: a top bar, a book being
 *  read with its progress and buttons, two Stats tiles, a link, a tag and
 *  a warning. Drawn from the worked-out tokens, so it is what the theme
 *  will be. */
export function ThemePreview({ tokens, className }: { tokens: OwnThemeTokens; className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        "overflow-hidden rounded-xl border border-border bg-background text-foreground shadow-sm select-none",
        className,
      )}
      style={tokens as React.CSSProperties}
    >
      <div className="flex items-center gap-3 border-b border-border bg-card px-3 py-2 text-xs">
        <span className="font-heading font-semibold">MyReads</span>
        <span className="font-medium underline decoration-primary decoration-2 underline-offset-4">Library</span>
        <span className="text-muted-foreground">Now reading</span>
        <span className="text-muted-foreground">Stats</span>
      </div>
      <div className="grid gap-2.5 p-3">
        <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Now reading</p>
        <div className="flex gap-3 rounded-lg border border-border bg-card p-2.5">
          <div
            className="flex h-[4.5rem] w-12 shrink-0 items-end rounded-sm p-1 text-[7px] leading-tight font-semibold text-primary-foreground shadow"
            style={{ background: "linear-gradient(160deg, var(--primary), color-mix(in oklab, var(--primary) 55%, var(--foreground)))" }}
          >
            The Left Hand of Darkness
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">The Left Hand of Darkness</p>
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
          <div className="rounded-lg border border-border bg-card p-2.5">
            <p className="text-lg leading-tight font-semibold">42</p>
            <p className="text-[11px] text-muted-foreground">books this year</p>
          </div>
          <div className="flex items-end gap-1 rounded-lg border border-border bg-card p-2.5">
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
      </div>
    </div>
  );
}

/** The contrast of the theme's text, quiet text and accent, each with
 *  what it has to reach. */
function Readability({ tokens }: { tokens: OwnThemeTokens }) {
  const rows: [string, number, number][] = [
    ["Text", Math.min(contrast(tokens["--foreground"], tokens["--background"]), contrast(tokens["--foreground"], tokens["--card"])), TEXT_RATIO],
    ["Quiet text", Math.min(contrast(tokens["--muted-foreground"], tokens["--muted"]), contrast(tokens["--muted-foreground"], tokens["--card"])), QUIET_RATIO],
    ["Links", Math.min(contrast(tokens["--primary"], tokens["--background"]), contrast(tokens["--primary"], tokens["--card"])), QUIET_RATIO],
    ["Buttons", contrast(tokens["--primary"], tokens["--primary-foreground"]), QUIET_RATIO],
  ];
  return (
    <div className="grid gap-1 rounded-lg bg-muted/60 p-2.5 text-xs">
      <p className="font-medium">Easy to read, whatever you pick</p>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-0.5">
        {rows.map(([label, ratio, needed]) => (
          <li key={label} className="flex items-center gap-1">
            <Check className="size-3 text-primary" aria-hidden />
            <span>{label}</span>
            <span className="ml-auto tabular-nums text-muted-foreground" title={`At least ${needed}:1`}>
              {ratio.toFixed(1)}:1
            </span>
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground">
        Text keeps to 7:1 and the rest to 4.5:1, as the accessibility guidelines ask. A colour that falls short is
        moved just enough, keeping its hue.
      </p>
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

/**
 * The theme studio: four colours (or a book's cover, a photo, a built-in
 * theme, a pasted code, or chance) made into a theme, shown on the whole
 * page while it's made and in a little of the app beside the colours.
 */
export function ThemeStudio({
  initial,
  accentWins,
  onSave,
  onClose,
  onDelete,
}: {
  /** The theme being changed, or null for a new one. */
  initial: OwnTheme | null;
  /** The name of the accent colour set in Look, which wins over a theme's
   *  own accent; null while the theme's accent shows. */
  accentWins: string | null;
  onSave: (theme: Colours & { name: string }, use: boolean) => void;
  onClose: () => void;
  onDelete?: () => void;
}) {
  const [colours, setColours] = useState<Colours>(() =>
    initial ? { page: initial.page, card: initial.card, text: initial.text, accent: initial.accent } : STARTING_COLOURS,
  );
  const [name, setName] = useState(initial?.name ?? "");
  const [onPage, setOnPage] = useState(true);
  const [panel, setPanel] = useState<null | "covers" | "code">(null);
  const [covers, setCovers] = useState<StudioCover[] | null>(null);
  const [palette, setPalette] = useState<{ from: string; colours: string[] } | null>(null);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [fromThemeOpen, setFromThemeOpen] = useState(false);
  const photoRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useDraftOnPage(colours, onPage);
  const tokens = useMemo(() => ownThemeTokens(colours), [colours]);
  const adjusted = useMemo(() => adjustedColours(colours), [colours]);
  const mode = ownThemeMode(colours);

  useEffect(() => {
    rootRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, []);

  function set(slot: ColourSlot, hex: string) {
    setColours((c) => ({ ...c, [slot]: hex }));
  }

  /** A whole new set of colours, keeping the mode unless they bring one. */
  function take(next: Colours, newName?: string) {
    setColours(next);
    if (newName) setName(newName);
  }

  function switchMode(to: "light" | "dark") {
    if (to !== mode) setColours((c) => twinColours(c));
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
    const theme = readThemeShareCode(code);
    if (!theme) {
      setCodeError(true);
      return;
    }
    setCodeError(false);
    setPanel(null);
    setCode("");
    const { name: shared, ...rest } = theme;
    take(rest, shared);
  }

  function fromTheme(t: ThemeDef) {
    setFromThemeOpen(false);
    const found = builtInColours(t.id);
    if (found) take(found, `My ${t.name}`);
  }

  const adjustedNote = (slot: ColourSlot): string | null => {
    if (!adjusted[slot]) return null;
    const shown = slot === "page" ? tokens["--background"] : slot === "card" ? tokens["--card"] : slot === "text" ? tokens["--foreground"] : tokens["--primary"];
    const what = slot === "page" || slot === "card" ? `kept ${mode === "light" ? "light" : "dark"} enough for text` : "moved to stay readable";
    return `Shows as ${shown.toUpperCase()}: ${what}.`;
  };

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
            Pick four colours, or start from a cover, a photo or another theme. MyReads keeps it easy to read.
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
            Paste a theme someone shared with you. It starts with MYREADS-THEME.
          </label>
          <div className="flex gap-2">
            <Input
              id="studio-code"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setCodeError(false);
              }}
              placeholder="MYREADS-THEME-1:…"
              className="font-mono text-xs"
              aria-invalid={codeError || undefined}
            />
            <Button type="button" size="sm" className="h-8" onClick={readCode} disabled={!code.trim()}>
              Use the code
            </Button>
          </div>
          {codeError && <p className="text-xs text-destructive-strong">That isn’t a MyReads theme code.</p>}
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
          {SLOTS.map(({ slot, label, hint }) => (
            <ColourRow
              key={slot}
              slot={slot}
              label={label}
              hint={hint}
              value={colours[slot]}
              adjusted={adjustedNote(slot)}
              suggestions={colourSuggestions(slot, colours)}
              onChange={(hex) => set(slot, hex)}
            />
          ))}
          {accentWins && (
            <p className="rounded-lg bg-muted/60 p-2.5 text-xs text-muted-foreground">
              Your accent colour ({accentWins}, in Look › Colours and page) shows instead of this theme’s accent. Set
              it to Theme to see this one.
            </p>
          )}
        </div>
        <div className="grid content-start gap-3 md:sticky md:top-20">
          <ThemePreview tokens={tokens} />
          <Readability tokens={tokens} />
          <button
            type="button"
            role="switch"
            aria-checked={onPage}
            onClick={() => setOnPage((v) => !v)}
            className="flex items-center gap-2 rounded-md px-1 py-1 text-left text-xs"
          >
            <span className={cn("relative h-4 w-7 shrink-0 rounded-full bg-muted transition-colors", onPage && "bg-primary")}>
              <span
                className={cn(
                  "absolute top-0.5 left-0.5 size-3 rounded-full bg-background shadow transition-transform",
                  onPage && "translate-x-3",
                )}
              />
            </span>
            Show it on this whole page while I make it
          </button>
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
          <Button type="button" variant="outline" size="sm" onClick={() => onSave({ ...colours, name }, false)}>
            Save
          </Button>
          <Button type="button" size="sm" onClick={() => onSave({ ...colours, name }, true)}>
            Save and use it
          </Button>
        </div>
      </div>
    </div>
  );
}

/** The four colours of a theme, side by side, for its row in the list. */
export function ColourStrip({ colours, className }: { colours: Colours; className?: string }) {
  const tokens = ownThemeTokens(colours);
  return (
    <span aria-hidden className={cn("flex h-8 w-14 shrink-0 overflow-hidden rounded-md border border-foreground/15", className)}>
      {[tokens["--background"], tokens["--card"], tokens["--foreground"], tokens["--primary"]].map((hex, i) => (
        <span key={i} className="flex-1" style={{ backgroundColor: hex }} />
      ))}
    </span>
  );
}

