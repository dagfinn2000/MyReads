"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { CheckIcon, ChevronDownIcon, Search } from "lucide-react";
import {
  FONT_KINDS,
  FONT_KIND_LABELS,
  fontById,
  fontFamily,
  fontsFor,
  loadAllFontRules,
  type FontFace,
  type FontKind,
  type FontSlot,
} from "@/lib/fonts";
import { radioGroupKeyDown } from "@/lib/radio-group";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * A face for the app's text, headings or long text (Preferences › Text): a
 * button showing the face picked, set in it, which opens every face the
 * slot offers, grouped by kind, each name set in its own face so the list
 * is its own sample. A box finds a face by its name, kind or note ("times",
 * "typewriter", "Norwegian"), and a row of kinds narrows the list to one.
 *
 * Opening it brings every face's @font-face rules (lib/fonts.ts
 * loadAllFontRules), but a face's file only comes once its name scrolls
 * near the list's window, so a look at the first few fetches a few faces,
 * not a hundred and fifty.
 */
export function FontChoice({
  slot,
  label,
  hint,
  themeLabel,
  value,
  onChange,
  stacked = false,
}: {
  slot: FontSlot;
  label: string;
  hint?: string;
  /** What "theme" is called in this slot. */
  themeLabel: string;
  value: string;
  onChange: (id: string) => void;
  /** The label above the button, which takes the whole width: for a
   *  narrow place, such as the theme studio. */
  stacked?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const chosen = fontById(value);
  const labelId = useId();
  const valueId = useId();
  return (
    <div className={cn("grid gap-1.5", !stacked && "sm:grid-cols-[14rem_1fr] sm:items-center sm:gap-4")}>
      <div>
        <p id={labelId} className="text-sm font-medium">
          {label}
        </p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          data-slot="select-trigger"
          data-size="default"
          aria-labelledby={`${labelId} ${valueId}`}
          className={cn(
            "flex h-8 w-full items-center justify-between gap-1.5 rounded-lg border border-input bg-transparent py-2 pr-2 pl-2.5 text-sm whitespace-nowrap transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30 dark:hover:bg-input/50",
            !stacked && "sm:w-72",
          )}
        >
          <span id={valueId} data-slot="select-value" className="line-clamp-1">
            {chosen ? <span style={{ fontFamily: fontFamily(chosen) }}>{chosen.name}</span> : themeLabel}
          </span>
          <ChevronDownIcon aria-hidden className="pointer-events-none size-4 shrink-0 text-muted-foreground" />
        </PopoverTrigger>
        <PopoverContent
          align="start"
          collisionPadding={12}
          aria-label={label}
          className="flex max-h-[min(34rem,var(--radix-popover-content-available-height))] w-[min(23rem,calc(100vw-1.5rem))] flex-col p-0"
          onOpenAutoFocus={(e) => {
            // On a touch screen, the box would bring up the keyboard over
            // the list; the face picked takes the focus there instead.
            if (window.matchMedia("(pointer: coarse)").matches) {
              e.preventDefault();
              (e.currentTarget as HTMLElement)
                .querySelector<HTMLElement>('[role="option"][tabindex="0"]')
                ?.focus({ preventScroll: true });
            }
          }}
        >
          <FontList
            fonts={fontsFor(slot)}
            value={value}
            themeLabel={themeLabel}
            onPick={(id) => {
              setOpen(false);
              if (id !== value) onChange(id);
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}

/** The kinds as their buttons call them. */
const KIND_CHIPS: Record<FontKind, string> = {
  sans: "Sans",
  serif: "Serif",
  slab: "Slab",
  mono: "Typewriter",
  hand: "Handwriting",
  script: "Script",
  display: "Display",
  fun: "Fun",
};

/** Lower case, no accents, straight apostrophes: what a search compares. */
function plain(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[’‘]/g, "'")
    .toLowerCase();
}

/** Everything a face can be found by. */
function words(font: FontFace): string {
  return plain(`${font.name} ${font.note ?? ""} ${FONT_KIND_LABELS[font.kind]} ${KIND_CHIPS[font.kind]}`);
}

function FontList({
  fonts,
  value,
  themeLabel,
  onPick,
}: {
  fonts: FontFace[];
  value: string;
  themeLabel: string;
  onPick: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<FontKind | "all">("all");
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => loadAllFontRules(), []);

  const kinds = FONT_KINDS.filter((k) => fonts.some((f) => f.kind === k));
  const asked = plain(query).split(/\s+/).filter(Boolean);
  const shown = fonts.filter((f) => (kind === "all" || f.kind === kind) && asked.every((w) => words(f).includes(w)));
  const showTheme = kind === "all" && asked.every((w) => plain(`${themeLabel} theme`).includes(w));
  const groups = kinds
    .map((k) => ({ kind: k, fonts: shown.filter((f) => f.kind === k) }))
    .filter((g) => g.fonts.length > 0);
  const ids = [...(showTheme ? ["theme"] : []), ...shown.map((f) => f.id)];
  // Tab lands on the face picked, or on the first one shown.
  const tabStop = ids.includes(value) ? value : ids[0];

  // A face's name is set in it once it's near the window, which is when
  // the browser fetches the face's file.
  const shownKey = ids.join(" ");
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const name = entry.target as HTMLElement;
          name.style.fontFamily = name.dataset.family ?? "";
          io.unobserve(name);
        }
      },
      { root: list, rootMargin: "200px 0px" },
    );
    for (const name of list.querySelectorAll<HTMLElement>("[data-family]")) {
      if (!name.style.fontFamily) io.observe(name);
    }
    return () => io.disconnect();
  }, [shownKey]);

  // Opens on the face picked, in the middle of the list, once the list
  // has the height it opens at (it's placed, and sized to the room there
  // is, after it's drawn).
  useEffect(() => {
    const list = listRef.current;
    const picked = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!list || !picked) return;
    const centre = () => {
      list.scrollTop = picked.offsetTop - list.clientHeight / 2 + picked.offsetHeight / 2;
    };
    centre();
    const sized = new ResizeObserver(centre);
    sized.observe(list);
    // Until the reader scrolls it, or it has settled.
    const stop = () => sized.disconnect();
    list.addEventListener("wheel", stop, { once: true, passive: true });
    list.addEventListener("touchstart", stop, { once: true, passive: true });
    const settled = window.setTimeout(stop, 600);
    return () => {
      stop();
      window.clearTimeout(settled);
    };
  }, []);

  const options = () => [...(listRef.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
  // A new search or kind shows its list from the top.
  const find = (q: string) => {
    setQuery(q);
    if (listRef.current) listRef.current.scrollTop = 0;
  };
  const narrow = (k: FontKind | "all") => {
    setKind(k);
    if (listRef.current) listRef.current.scrollTop = 0;
  };

  const onInputKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      options()[0]?.focus();
    } else if (e.key === "Enter") {
      e.preventDefault();
      // The best match, as the list shows it.
      if (asked.length > 0 && ids[0]) onPick(ids[0]);
    }
  };

  const onListKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const all = options();
    const at = all.indexOf(e.target as HTMLElement);
    if (at < 0) return;
    const go = (to: number) => {
      e.preventDefault();
      all[Math.max(0, Math.min(all.length - 1, to))]?.focus();
    };
    if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") {
      if (at === 0) {
        e.preventDefault();
        inputRef.current?.focus();
      } else go(at - 1);
    } else if (e.key === "PageDown") go(at + 8);
    else if (e.key === "PageUp") go(at - 8);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(all.length - 1);
    else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const picked = all[at].dataset.font;
      if (picked) onPick(picked);
    } else if (e.key === "Backspace" || (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey)) {
      // Typing goes on in the box.
      e.preventDefault();
      find(e.key === "Backspace" ? query.slice(0, -1) : query + e.key);
      inputRef.current?.focus();
    }
  };

  const option = (fontId: string, name: string, font?: FontFace) => (
    <div
      key={fontId}
      role="option"
      aria-selected={fontId === value}
      tabIndex={fontId === tabStop ? 0 : -1}
      data-slot="select-item"
      data-font={fontId}
      onClick={() => onPick(fontId)}
      // The pointer's option is the focused one, as in the app's other
      // lists, so the themes' own highlight follows it (and only one shows).
      onPointerMove={(e) => {
        if (e.pointerType === "mouse" && document.activeElement !== e.currentTarget) {
          e.currentTarget.focus({ preventScroll: true });
        }
      }}
      className="group relative flex w-full cursor-default items-baseline gap-2 rounded-md py-1.5 pr-8 pl-2 text-sm select-none focus:bg-accent focus:text-accent-foreground"
    >
      {/* Script faces draw small for their size: a little larger here. */}
      <span
        className={cn(font?.kind === "script" ? "text-lg" : "text-[0.9375rem]", "leading-snug")}
        data-family={font && fontFamily(font)}
      >
        {name}
      </span>
      {font?.note && <span className="text-xs text-muted-foreground group-focus:text-current">{font.note}</span>}
      {fontId === value && (
        <CheckIcon aria-hidden className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2" />
      )}
    </div>
  );

  return (
    <>
      <div className="grid gap-2 border-b p-2">
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            ref={inputRef}
            type="search"
            enterKeyHint="go"
            aria-label="Find a font"
            aria-controls={`${id}-list`}
            placeholder="Find a font: Garamond, typewriter, comic…"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(e) => find(e.target.value)}
            onKeyDown={onInputKey}
            className="h-9 w-full rounded-md border bg-transparent pr-2 pl-8 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </div>
        <div role="radiogroup" aria-label="Kind of font" className="flex flex-wrap gap-1" onKeyDown={radioGroupKeyDown}>
          {(["all", ...kinds] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              tabIndex={kind === k ? 0 : -1}
              onClick={() => narrow(k)}
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-xs transition-colors hover:border-ring/60",
                kind === k && "border-primary bg-primary/10 font-medium",
              )}
            >
              {k === "all" ? "All" : KIND_CHIPS[k]}
            </button>
          ))}
        </div>
      </div>
      <div
        ref={listRef}
        id={`${id}-list`}
        role="listbox"
        aria-label="Fonts"
        className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain p-1"
        onKeyDown={onListKey}
      >
        {showTheme && option("theme", themeLabel)}
        {groups.map((g) => (
          <div key={g.kind} role="group" aria-labelledby={`${id}-${g.kind}`}>
            <div
              id={`${id}-${g.kind}`}
              role="presentation"
              className={cn("px-2 pt-2 pb-1 text-xs text-muted-foreground", (showTheme || g !== groups[0]) && "mt-1 border-t")}
            >
              {FONT_KIND_LABELS[g.kind]}
            </div>
            {g.fonts.map((f) => option(f.id, f.name, f))}
          </div>
        ))}
        {ids.length === 0 && (
          <p role="presentation" className="px-2 py-3 text-sm text-muted-foreground">
            {kind === "all" ? "No font by that name." : `No ${KIND_CHIPS[kind].toLowerCase()} font by that name.`}
          </p>
        )}
      </div>
      <p role="status" className="border-t px-3 py-1.5 text-xs text-muted-foreground">
        {asked.length > 0 || kind !== "all" ? `${shown.length} of ${fonts.length} fonts` : `${fonts.length} fonts`}
      </p>
    </>
  );
}

/** A few lines in the faces picked, as the page will set them: a heading,
 *  a passage of long text, the app's own small words, and a note of the
 *  reader's own. */
export function FontPreview() {
  return (
    <figure
      aria-label="How the faces look together"
      className="grid max-w-xl gap-1.5 rounded-lg border bg-background/60 px-4 py-3 sm:ml-[15rem]"
    >
      <p className="font-heading text-lg font-semibold leading-tight">Pride and Prejudice</p>
      <p className="text-xs text-muted-foreground">Jane Austen · 1813 · 432 pages</p>
      <blockquote className="long-text border-l-2 border-primary/50 pl-3 text-sm leading-relaxed">
        It is a truth universally acknowledged, that a single man in possession of a good
        fortune, must be in want of a wife.
      </blockquote>
      {/* The reader's own note, in their hand if Your own words has one. */}
      <p className="long-text own-words text-sm text-muted-foreground">Still the best first line there is.</p>
    </figure>
  );
}
