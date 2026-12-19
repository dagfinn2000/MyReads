"use client";

import { CalendarDays, Circle, Clock, SunMoon } from "lucide-react";
import { radioGroupKeyDown, rovingTabIndex } from "@/lib/radio-group";
import { CLOCK_HOURS, CLOCK_SLOTS, type ClockSlot, type ThemeDef, type ThemeSetting } from "@/lib/themes";
import { cn } from "@/lib/utils";

/**
 * How the reader's theme changes, at the top of the palette menu: one
 * theme always, a light and a dark one with the system, one for each time
 * of day, or one of their favourites each day (lib/themes.ts). With the
 * time of day, the four parts of the day sit below as buttons: the one
 * pressed is the one a swatch picked fills.
 */
export type ThemeChangeMode = "fixed" | "auto" | "clock" | "daily";

const MODES: { mode: ThemeChangeMode; icon: typeof Clock; short: string; label: string }[] = [
  { mode: "fixed", icon: Circle, short: "One", label: "One theme" },
  { mode: "auto", icon: SunMoon, short: "Light/dark", label: "Match system light and dark" },
  { mode: "clock", icon: Clock, short: "Clock", label: "A theme for each time of day" },
  { mode: "daily", icon: CalendarDays, short: "Daily", label: "A favourite a day" },
];

export const SLOT_LABELS: Record<ClockSlot, string> = {
  morning: "Morning",
  day: "Day",
  evening: "Evening",
  night: "Night",
};

/** "6–11", the hours a part of the day runs, by the device's clock. */
function hours(slot: ClockSlot): string {
  const i = CLOCK_SLOTS.indexOf(slot);
  return `${CLOCK_HOURS[slot]}–${CLOCK_HOURS[CLOCK_SLOTS[(i + 1) % CLOCK_SLOTS.length]]}`;
}

/** The part of the day it is now. */
export function slotNow(now = new Date()): ClockSlot {
  const h = now.getHours();
  return h < CLOCK_HOURS.morning ? "night" : h < CLOCK_HOURS.day ? "morning" : h < CLOCK_HOURS.evening ? "day" : h < CLOCK_HOURS.night ? "evening" : "night";
}

export function ThemeChanges({
  current,
  themes,
  favourites,
  slot,
  onSlot,
  onMode,
  today,
}: {
  current: ThemeSetting | null;
  themes: ThemeDef[];
  favourites: string[];
  /** The part of the day a pick fills, with the time of day. */
  slot: ClockSlot;
  onSlot: (slot: ClockSlot) => void;
  onMode: (mode: ThemeChangeMode) => void;
  /** Today's theme, with a favourite a day. */
  today: string | null;
}) {
  const mode: ThemeChangeMode = current?.kind ?? "fixed";
  const nameOf = (id: string) => themes.find((t) => t.id === id)?.name ?? id;
  const swatchOf = (id: string) => themes.find((t) => t.id === id)?.swatch;
  const usable = favourites.filter((id) => themes.some((t) => t.id === id));
  const now = slotNow();

  return (
    <div className="grid gap-1.5 px-1.5 pt-1 pb-0.5">
      <div
        role="radiogroup"
        aria-label="Your theme changes"
        className="grid grid-cols-4 gap-1"
        onKeyDown={radioGroupKeyDown}
      >
        {MODES.map(({ mode: m, icon: Icon, short, label }, i) => {
          const off = m === "daily" && usable.length < 2 && mode !== "daily";
          return (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              aria-label={label}
              aria-disabled={off || undefined}
              title={off ? "Star two or more themes first" : label}
              tabIndex={rovingTabIndex(mode === m, i === 0, true)}
              onClick={() => !off && mode !== m && onMode(m)}
              className={cn(
                "grid justify-items-center gap-0.5 rounded-md border border-transparent px-1 py-1.5 text-[11px] leading-tight text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground",
                mode === m && "border-border bg-muted font-medium text-foreground",
                off && "cursor-not-allowed opacity-50 hover:bg-transparent hover:text-muted-foreground",
              )}
            >
              <Icon className="size-4" aria-hidden />
              {short}
            </button>
          );
        })}
      </div>
      {mode === "auto" && <p className="text-xs text-muted-foreground">Pick one light and one dark theme below.</p>}
      {mode === "daily" && current?.kind === "daily" && (
        <p className="text-xs text-muted-foreground">
          One of your {current.ids.length} favourites each day, in turn
          {today ? <>; today, {nameOf(today)}</> : null}. Star or unstar a theme to change the list.
        </p>
      )}
      {mode === "fixed" && usable.length < 2 && (
        <p className="sr-only">A favourite a day needs two or more starred themes.</p>
      )}
      {mode === "clock" && current?.kind === "clock" && (
        <>
          <div className="grid grid-cols-4 gap-1" role="group" aria-label="Parts of the day">
            {CLOCK_SLOTS.map((s) => {
              const swatch = swatchOf(current[s]);
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={slot === s}
                  aria-label={`${SLOT_LABELS[s]}, ${hours(s)}: ${nameOf(current[s])}${s === now ? ", now" : ""}`}
                  title={`${SLOT_LABELS[s]}, ${hours(s)}: ${nameOf(current[s])}`}
                  onClick={() => onSlot(s)}
                  className={cn(
                    "grid justify-items-center gap-1 rounded-md border px-1 py-1.5 text-[11px] leading-tight transition-colors hover:bg-accent hover:text-accent-foreground",
                    slot === s ? "border-primary bg-primary/10 font-medium" : "border-transparent text-muted-foreground",
                  )}
                >
                  <span
                    aria-hidden
                    className="size-5 rounded-full ring-1 ring-border"
                    style={swatch ? { background: `linear-gradient(135deg, ${swatch[0]} 50%, ${swatch[1]} 50%)` } : undefined}
                  />
                  <span>{SLOT_LABELS[s]}</span>
                  <span className={cn("text-[10px] tabular-nums", s === now ? "font-medium text-primary" : "text-muted-foreground")}>
                    {s === now ? "now" : hours(s)}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">
            Pick a theme below for the {SLOT_LABELS[slot].toLowerCase()}. It changes by this device&rsquo;s clock.
          </p>
        </>
      )}
    </div>
  );
}
