"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, MonitorSmartphone, Palette, Shirt, SunMoon } from "lucide-react";
import { OPEN_THEME_PICKER_EVENT } from "@/lib/theme-picker-event";
import { motionAllowed } from "@/lib/motion";
import {
  CLOCK_SLOTS,
  DEFAULT_AUTO_THEMES,
  PART_OF_SECTION,
  parseThemeSetting,
  rawSettingIds,
  themeShowingNow,
  type ClockSlot,
  type ThemeDef,
  type ThemeSetting,
} from "@/lib/themes";
import { SLOT_LABELS, ThemeChanges, slotNow, type ThemeChangeMode } from "@/components/theme-changes";
import {
  endThemePreview,
  keepThemePreview,
  previewTheme,
  recentThemes,
  rememberTheme,
  setDeviceOnly,
  setTryOn,
  showPageTheme,
  storeThemeSetting,
  tryOnWanted,
} from "@/lib/theme-choice";
import { savePreferences } from "@/lib/actions/preferences";
import { reportSaveFailure } from "@/lib/save-failure";
import { MAX_FAVOURITE_THEMES } from "@/lib/preferences";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ThemeSwatches } from "@/components/theme-swatches";
import { ComfortRow } from "@/components/comfort-settings";
import { LookHistoryRow } from "@/components/look-history";
import { useAllThemes } from "@/components/use-all-themes";
import { usePreferences } from "@/components/preferences-provider";
import { isWorn, wearLook } from "@/lib/wear-look";
import type { SavedLook } from "@/lib/looks";

/**
 * Dashify-style theme picker: a grid of palette swatches in a popover.
 * Selection is applied to <html> (data-theme attribute + dark class),
 * persisted in localStorage for this browser, and saved on the account so
 * signing in elsewhere brings the theme along (the root layout server-
 * renders the saved theme; the inline init script covers signed-out pages
 * from localStorage).
 *
 * "Match system" switches to automatic mode: one light and one dark theme,
 * swapped as the phone or computer changes between light and dark. In that
 * mode a click on a theme fills the slot for its kind.
 *
 * "Only on this device" keeps the choice in this browser alone: it wins
 * over the account's theme here, and other devices keep the account's.
 * A part of the app with a theme of its own (Preferences) keeps showing
 * that; the picker then chooses for everywhere else.
 *
 * The themes are small round swatches (ThemeSwatches), so all of them fit
 * in a menu not much taller than the two switches used to make it.
 */
/**
 * The picker reads <html>, where the theme lives: `data-theme-account` and
 * `data-theme-device` (the pre-paint script and this picker write them),
 * `data-theme-parts` (server-rendered from Preferences) and `data-section`,
 * plus what's applied, `data-theme` and `data-theme-auto`. That makes it
 * external state React doesn't own, so it's read as such rather than
 * mirrored into component state: a MutationObserver reports changes.
 */
const WATCHED = [
  "data-theme",
  "data-theme-auto",
  "data-theme-schedule",
  "data-theme-account",
  "data-theme-device",
  "data-theme-parts",
  "data-section",
];

function subscribeToTheme(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: WATCHED });
  return () => observer.disconnect();
}

/** The theme chosen for everywhere, as one string so the snapshot
 *  compares by value: this device's own, or else the account's. */
const readTheme = () => {
  const root = document.documentElement;
  return root.getAttribute("data-theme-device") ?? root.getAttribute("data-theme-account") ?? "light";
};

const readDeviceOnly = () => document.documentElement.hasAttribute("data-theme-device");

/** Whether the page shows a theme of its own, from Preferences. */
const readOwnTheme = () => {
  const root = document.documentElement;
  const part = PART_OF_SECTION[root.getAttribute("data-section") as keyof typeof PART_OF_SECTION];
  try {
    return !!part && !!JSON.parse(root.getAttribute("data-theme-parts") || "{}")[part];
  } catch {
    return false;
  }
};

// null and false on the server: the attributes live on an element this
// component's server render can't see, and claiming a selection there
// would mismatch hydration.
const readThemeOnServer = () => null;
const readFalseOnServer = () => false;

/** One of `list`, at random. */
function randomOf<T>(list: T[]): T | undefined {
  return list[Math.floor(Math.random() * list.length)];
}

/** Which theme of a setting shows right now. */
const showing = (setting: ThemeSetting): string => themeShowingNow(setting);

/**
 * Runs `change` (the theme switch) inside a view transition that reveals
 * the new colours in a circle growing out of `origin`, the palette button.
 * The browser snapshots the page before and after; the after snapshot is
 * clipped to the growing circle (the `theme-reveal` rule in globals.css
 * turns off the default cross-fade). Browsers without view transitions,
 * and readers with animations off, get the instant switch.
 */
function revealTheme(change: () => void, origin: HTMLElement | null) {
  if (!origin || !document.startViewTransition || !motionAllowed()) {
    change();
    return;
  }
  const rect = origin.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const radius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y),
  );
  const root = document.documentElement;
  root.classList.add("theme-reveal");
  const transition = document.startViewTransition(change);
  transition.ready
    .then(() => {
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        {
          duration: 550,
          easing: "cubic-bezier(0.4, 0, 0.2, 1)",
          pseudoElement: "::view-transition-new(root)",
        },
      );
    })
    // A transition can be skipped (another one started, the tab was
    // hidden); the change itself has still happened.
    .catch(() => {});
  transition.finished
    .finally(() => root.classList.remove("theme-reveal"))
    .catch(() => {});
}

/** A setting in the menu, drawn as a switch. */
function SwitchRow({
  icon: Icon,
  label,
  hint,
  checked,
  onClick,
}: {
  icon: typeof SunMoon;
  label: string;
  hint: string;
  checked: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onClick}
      className="flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-left text-sm transition-colors hover:bg-accent hover:text-accent-foreground"
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        {label}
        {checked && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
      <span
        className={cn(
          "relative h-5 w-9 shrink-0 rounded-full bg-muted transition-colors",
          checked && "bg-primary",
        )}
      >
        <span
          className={cn(
            "absolute left-0.5 top-0.5 size-4 rounded-full bg-background shadow transition-transform",
            checked && "translate-x-4",
          )}
        />
      </span>
    </button>
  );
}

/**
 * The reader's saved looks (Account › Look › Looks) as chips, each the
 * whole look in one tap, and the way to the gallery.
 */
function LooksRow({
  looks,
  themes,
  chosen,
  onWear,
  onLeave,
}: {
  looks: SavedLook[];
  themes: ThemeDef[];
  chosen: string;
  onWear: (look: SavedLook) => void;
  onLeave: () => void;
}) {
  const prefs = usePreferences();
  const swatchOf = (theme: string) => {
    const id = rawSettingIds(theme)[0];
    return themes.find((t) => t.id === id)?.swatch;
  };
  return (
    <div className="-mx-1.5 mb-2 grid gap-1 border-b px-1.5 pb-2">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Shirt className="size-3.5" aria-hidden />
        <span id="palette-looks" className="flex-1">
          Looks
        </span>
        <Link
          href="/account#looks"
          onClick={onLeave}
          className="inline-flex items-center rounded-sm underline-offset-2 hover:text-foreground hover:underline"
        >
          {looks.length > 0 ? "All looks" : "Browse the gallery"}
          <ChevronRight className="size-3" aria-hidden />
        </Link>
      </div>
      {looks.length > 0 ? (
        <ul aria-labelledby="palette-looks" className="flex flex-wrap gap-1">
          {looks.map((look) => {
            const swatch = swatchOf(look.theme);
            const worn = isWorn(look, prefs, chosen);
            return (
              <li key={look.id}>
                <button
                  type="button"
                  aria-pressed={worn}
                  onClick={() => onWear(look)}
                  className={cn(
                    "flex max-w-40 items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs transition-colors hover:bg-accent hover:text-accent-foreground",
                    worn && "border-primary",
                  )}
                >
                  {swatch && (
                    <span
                      aria-hidden
                      className="size-3 shrink-0 rounded-full border border-border"
                      style={{ background: `linear-gradient(135deg, ${swatch[0]} 50%, ${swatch[1]} 50%)` }}
                    />
                  )}
                  <span className="truncate">{look.name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">
          Theme, fonts, covers and background together, in one tap.
        </p>
      )}
    </div>
  );
}

export function ThemePicker({ canMake = false }: { canMake?: boolean }) {
  const raw = useSyncExternalStore(subscribeToTheme, readTheme, readThemeOnServer);
  const deviceOnly = useSyncExternalStore(subscribeToTheme, readDeviceOnly, readFalseOnServer);
  const ownTheme = useSyncExternalStore(subscribeToTheme, readOwnTheme, readFalseOnServer);
  const { all, refs } = useAllThemes();
  const prefs = usePreferences();
  const router = useRouter();
  const current: ThemeSetting | null = raw === null ? null : parseThemeSetting(raw, refs);
  const auto = current?.kind === "auto" ? current : null;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  // Starred here and not yet back from the server.
  const [starred, setStarred] = useState<string[] | null>(null);
  const favourites = starred ?? prefs.favouriteThemes;
  // This browser's, read as the menu opens.
  const [recent, setRecent] = useState<string[]>([]);
  const [tryOn, setTryOnState] = useState(true);
  // With a theme for each time of day: the part of the day a pick fills.
  const [slot, setSlot] = useState<ClockSlot>("morning");
  const clock = current?.kind === "clock" ? current : null;

  function openChange(next: boolean) {
    if (next) {
      setRecent(recentThemes());
      setTryOnState(tryOnWanted());
      setSlot(slotNow());
    }
    setOpen(next);
  }

  // Opened from elsewhere on the page (the welcome on an empty library).
  useEffect(() => {
    const show = () => {
      triggerRef.current?.scrollIntoView({ block: "nearest" });
      setOpen(true);
    };
    window.addEventListener(OPEN_THEME_PICKER_EVENT, show);
    return () => window.removeEventListener(OPEN_THEME_PICKER_EVENT, show);
  }, []);

  /** Shows the page's theme again, after what it's made from changed. */
  function show() {
    showPageTheme((change) => revealTheme(change, triggerRef.current));
  }

  function apply(setting: ThemeSetting) {
    storeThemeSetting(setting);
    // No setState: the attribute writes are the state change, and the
    // observer re-renders from them.
    show();
  }

  function pick(theme: ThemeDef) {
    // A theme tried on and then picked stays as it is, with no reveal.
    keepThemePreview();
    rememberTheme(theme.id);
    setRecent(recentThemes());
    if (auto) apply({ ...auto, [theme.mode]: theme.id });
    else if (clock) {
      apply({ ...clock, [slot]: theme.id });
      // On to the next part of the day, for picking all four in a row.
      setSlot(CLOCK_SLOTS[(CLOCK_SLOTS.indexOf(slot) + 1) % CLOCK_SLOTS.length]);
    } else apply({ kind: "fixed", id: theme.id });
  }

  /** One of `pool` at random: not the one showing, and with Match system
   *  on, one for the mode showing, so the page changes. */
  function surprise(pool: ThemeDef[]) {
    const now = current ? showing(current) : null;
    const mode = auto && now ? all.find((t) => t.id === now)?.mode : undefined;
    const choices = pool.filter((t) => t.id !== now && (!mode || t.mode === mode));
    const choice = randomOf(choices);
    if (choice) pick(choice);
  }

  function toggleFavourite(theme: ThemeDef) {
    const next = favourites.includes(theme.id)
      ? favourites.filter((id) => id !== theme.id)
      : [...favourites, theme.id].slice(-MAX_FAVOURITE_THEMES);
    setStarred(next);
    savePreferences({ favouriteThemes: next }).catch(reportSaveFailure);
    // A favourite a day goes through the favourites as they are now.
    if (current?.kind === "daily") {
      const kept = next.filter((id) => all.some((t) => t.id === id));
      apply(kept.length >= 2 ? { kind: "daily", ids: kept } : { kind: "fixed", id: showing(current) });
    }
  }

  /** How the theme changes, starting from what shows now. */
  function changeMode(mode: ThemeChangeMode) {
    const applied = current ? showing(current) : "light";
    const appliedMode = all.find((t) => t.id === applied)?.mode;
    // The theme in use, and a partner of the other kind: the other side
    // of a pair, or the default.
    const light = auto ? auto.light : appliedMode === "light" ? applied : DEFAULT_AUTO_THEMES.light;
    const dark = auto ? auto.dark : appliedMode === "dark" ? applied : DEFAULT_AUTO_THEMES.dark;
    if (mode === "fixed") apply({ kind: "fixed", id: applied });
    else if (mode === "auto") apply({ kind: "auto", light, dark });
    else if (mode === "clock") {
      // Light themes for the morning and day, dark ones for the evening
      // and night, to start with; then the part of the day it is now.
      apply({ kind: "clock", morning: light, day: light, evening: dark, night: dark });
      setSlot(slotNow());
    } else {
      const ids = favourites.filter((id) => all.some((t) => t.id === id));
      if (ids.length >= 2) apply({ kind: "daily", ids });
    }
  }

  /** On: this device starts from the theme it shows now, which stays
   *  until something else is picked. Off: back to the account's theme. */
  function toggleDeviceOnly() {
    setDeviceOnly(!deviceOnly);
    show();
  }

  const isSelected = (t: ThemeDef) =>
    auto
      ? auto[t.mode] === t.id
      : clock
        ? clock[slot] === t.id
        : current?.kind === "daily"
          ? current.ids.includes(t.id)
          : current?.kind === "fixed" && current.id === t.id;

  const nameOf = (id: string) => all.find((t) => t.id === id)?.name ?? id;
  const caption = !current
    ? ""
    : current.kind === "auto"
      ? `${nameOf(current.light)} and ${nameOf(current.dark)}`
      : current.kind === "clock"
        ? `${SLOT_LABELS[slot]}: ${nameOf(current[slot])}`
        : current.kind === "daily"
          ? `Today: ${nameOf(showing(current))}`
          : nameOf(current.id);

  return (
    <Popover open={open} onOpenChange={openChange}>
      <PopoverTrigger asChild>
        <Button ref={triggerRef} variant="ghost" size="icon" title="Theme">
          <Palette />
          <span className="sr-only">Choose theme</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Themes"
        onEscapeKeyDown={(e) => {
          // Escape in a search with words in it clears them (the search
          // box does that); the next one closes the menu.
          if (searchRef.current?.value && document.activeElement === searchRef.current) e.preventDefault();
        }}
        onOpenAutoFocus={(e) => {
          // Straight into the search box with a keyboard to hand; a phone
          // would bring up its keyboard over the swatches.
          if (searchRef.current && window.matchMedia("(pointer: fine)").matches) {
            e.preventDefault();
            searchRef.current.focus();
          }
        }}
        className="max-h-(--radix-popover-content-available-height) overflow-y-auto"
      >
        <div className="-mx-1.5 -mt-1.5 mb-2 grid gap-0.5 border-b pb-2">
          <ThemeChanges
            current={current}
            themes={all}
            favourites={favourites}
            slot={slot}
            onSlot={setSlot}
            onMode={changeMode}
            today={current?.kind === "daily" ? showing(current) : null}
          />
          <SwitchRow
            icon={MonitorSmartphone}
            label="Only on this device"
            hint="Your other devices keep your account’s theme."
            checked={deviceOnly}
            onClick={toggleDeviceOnly}
          />
          <ComfortRow accountTextSize={prefs.textSize} onLeave={() => setOpen(false)} />
          <LookHistoryRow onLeave={() => setOpen(false)} />
          {ownTheme && (
            <p className="rounded-md bg-muted/60 px-2 py-1.5 text-xs text-muted-foreground">
              This page has a theme of its own, set in{" "}
              <Link
                href="/account#themes"
                onClick={() => setOpen(false)}
                className="underline underline-offset-2 hover:text-foreground"
              >
                Account › Look › Theme
              </Link>
              . What you pick here shows everywhere else.
            </p>
          )}
        </div>
        {canMake && (
          <LooksRow
            looks={prefs.looks}
            themes={all}
            chosen={raw ?? ""}
            onLeave={() => setOpen(false)}
            onWear={(look) =>
              wearLook(look, {
                prefs,
                refs,
                refresh: () => router.refresh(),
                reveal: (change) => revealTheme(change, triggerRef.current),
              })
            }
          />
        )}
        <ThemeSwatches
          themes={all}
          isSelected={isSelected}
          onPick={pick}
          caption={caption}
          searchRef={searchRef}
          extras={
            canMake
              ? {
                  favourites,
                  onFavourite: toggleFavourite,
                  // The one the caption names: with the time of day, the
                  // part of the day being picked for.
                  current: (current && all.find((t) => t.id === (clock ? clock[slot] : showing(current)))) ?? null,
                  recent,
                  tryOn,
                  onTryOn: (on) => {
                    setTryOn(on);
                    setTryOnState(on);
                  },
                  onPreview: (t) => (t ? previewTheme(t.id) : endThemePreview()),
                  onSurprise: surprise,
                }
              : undefined
          }
          onMake={
            canMake
              ? () => {
                  setOpen(false);
                  router.push("/account?studio=new#own-themes");
                }
              : undefined
          }
        />
      </PopoverContent>
    </Popover>
  );
}
