"use client";

import { useId, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ALargeSmall, ChevronDown, RotateCcw } from "lucide-react";
import {
  COMFORT_EVENT,
  COMFORT_LIMITS,
  COMFORT_STOPS,
  COMFORT_STORAGE_KEY,
  comfortStop,
  leadingWords,
  parseComfort,
  sameComfort,
  shownComfort,
  storeComfort,
  textSizeWords,
  trackingWords,
  type Comfort,
} from "@/lib/comfort";
import { cn } from "@/lib/utils";

function subscribe(onChange: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === COMFORT_STORAGE_KEY) onChange();
  };
  window.addEventListener(COMFORT_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(COMFORT_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

function stored(): string | null {
  try {
    return localStorage.getItem(COMFORT_STORAGE_KEY);
  } catch {
    return null;
  }
}

/** This device's reading comfort (null: the account's Text size), kept in
 *  step with every other control and tab that changes it. */
export function useComfort(): Comfort | null {
  const raw = useSyncExternalStore(subscribe, stored, () => null);
  return useMemo(() => parseComfort(raw, COMFORT_LIMITS), [raw]);
}

/**
 * The one slider, from Snug to Largest: text, line height and letter
 * spacing together. `compact` is the palette menu's row.
 */
export function ComfortSlider({
  accountTextSize,
  compact = false,
  describedBy,
}: {
  accountTextSize: string;
  compact?: boolean;
  describedBy?: string;
}) {
  const id = useId();
  const own = useComfort();
  const shown = shownComfort(own, accountTextSize);
  const stop = comfortStop(shown);
  const exact = sameComfort(COMFORT_STOPS[stop].comfort, shown);
  // The menu's row is narrow: there the account's size goes by its stop's name.
  const words = own
    ? exact
      ? COMFORT_STOPS[stop].name
      : "Fine-tuned"
    : compact
      ? COMFORT_STOPS[stop].name
      : "As your account has it";
  return (
    <div className={cn("grid gap-1", compact && "px-1.5 py-1")}>
      <span className="flex items-baseline justify-between gap-2 text-sm">
        <label htmlFor={id} className={cn(!compact && "font-medium", compact && "flex items-center gap-2")}>
          {compact && <ALargeSmall className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
          {compact ? "Text and spacing" : "Reading comfort"}
        </label>
        <output htmlFor={id} aria-hidden="true" className="text-xs text-muted-foreground">
          {words}
        </output>
      </span>
      <span className="flex items-center gap-2">
        <span aria-hidden="true" className="text-[0.75rem] leading-none text-muted-foreground">
          A
        </span>
        <input
          id={id}
          type="range"
          min={0}
          max={COMFORT_STOPS.length - 1}
          step={1}
          value={stop}
          aria-valuetext={own ? `${words}, this device` : `${COMFORT_STOPS[stop].name}, as your account has it`}
          aria-describedby={describedBy}
          onChange={(e) => storeComfort(COMFORT_STOPS[Number(e.target.value)].comfort)}
          className="min-w-0 flex-1 accent-primary"
        />
        <span aria-hidden="true" className="text-[1.25rem] leading-none text-muted-foreground">
          A
        </span>
      </span>
    </div>
  );
}

/** The palette menu's row: the slider, and the way to fine-tune it. */
export function ComfortRow({ accountTextSize, onLeave }: { accountTextSize: string; onLeave: () => void }) {
  return (
    <div className="grid">
      <ComfortSlider accountTextSize={accountTextSize} compact />
      <Link
        href="/account#comfort"
        onClick={onLeave}
        className="justify-self-start rounded-sm px-1.5 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
      >
        Fine-tune on this device
      </Link>
    </div>
  );
}

function FineSlider({
  label,
  value,
  limits,
  words,
  onChange,
}: {
  label: string;
  value: number;
  limits: { min: number; max: number; step: number };
  words: (v: number) => string;
  onChange: (v: number) => void;
}) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <span className="flex items-baseline justify-between gap-2 text-sm">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id} aria-hidden="true" className="text-xs text-muted-foreground tabular-nums">
          {words(value)}
        </output>
      </span>
      <input
        id={id}
        type="range"
        min={limits.min}
        max={limits.max}
        step={limits.step}
        value={value}
        aria-valuetext={words(value)}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-primary"
      />
    </div>
  );
}

/**
 * Account › Look › Text: reading comfort on this device, the one slider
 * and, folded away, text size, line spacing and letter spacing each on
 * their own.
 */
export function ComfortSettings({ accountTextSize }: { accountTextSize: string }) {
  const hintId = useId();
  const panelId = useId();
  const own = useComfort();
  const shown = shownComfort(own, accountTextSize);
  const [open, setOpen] = useState(false);
  const change = (patch: Partial<Comfort>) => storeComfort({ ...shown, ...patch });
  return (
    <div id="comfort" data-setting="Reading comfort" className="grid scroll-mt-24 gap-2 rounded-lg border bg-muted/30 p-3">
      <ComfortSlider accountTextSize={accountTextSize} describedBy={hintId} />
      <p id={hintId} className="text-xs text-muted-foreground">
        Text size and the room between lines and letters, for this device only. Other devices keep the Text size
        above.
      </p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen(!open)}
          className="inline-flex items-center gap-1 rounded-sm text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} aria-hidden="true" />
          Fine-tune
        </button>
        {own && (
          <button
            type="button"
            onClick={() => storeComfort(null)}
            className="inline-flex items-center gap-1 rounded-sm text-left text-xs text-muted-foreground hover:text-foreground"
          >
            <RotateCcw className="size-3.5 shrink-0" aria-hidden="true" />
            Back to your account’s
          </button>
        )}
      </div>
      {open && (
        <div id={panelId} className="grid gap-3 pt-1 sm:grid-cols-3">
          <FineSlider
            label="Text size"
            value={shown.px}
            limits={COMFORT_LIMITS.px}
            words={textSizeWords}
            onChange={(px) => change({ px })}
          />
          <FineSlider
            label="Line spacing"
            value={shown.leading}
            limits={COMFORT_LIMITS.leading}
            words={leadingWords}
            onChange={(leading) => change({ leading })}
          />
          <FineSlider
            label="Letter spacing"
            value={shown.tracking}
            limits={COMFORT_LIMITS.tracking}
            words={trackingWords}
            onChange={(tracking) => change({ tracking })}
          />
        </div>
      )}
    </div>
  );
}
