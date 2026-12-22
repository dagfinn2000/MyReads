"use client";

import { useEffect, useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { BookFormat, BookOwnership, ReadingStatus } from "@/lib/enums";
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  CalendarDays,
  Leaf,
  LibraryBig,
  Palette,
  PanelsTopLeft,
  Pencil,
  Sparkles,
  Trash2,
  UserRound,
  Volume2,
} from "lucide-react";
import { savePreferences } from "@/lib/actions/preferences";
import { previewCelebration, previewLoosePages } from "@/lib/celebrate";
import { deleteView, renameView } from "@/lib/actions/saved-views";
import { moveId, orderByIds } from "@/lib/library-order";
import { topBarLinks } from "@/lib/nav";
import { knownItems } from "@/lib/own-lists";
import { SAVED_VIEW_NAME_MAX } from "@/lib/saved-views";
import { BOOKPLATE_NAME_MAX, parseBookplateName } from "@/lib/bookplate";
import { COMMON_LANGUAGES, tidyLanguage } from "@/lib/languages";
import { REMINDER_TIMES, WEEKDAY_SHORT, formatClock, weekdaysInOrder } from "@/lib/reminders";
import { SOUND_EVENTS, type SoundEvent, type SoundVolume } from "@/lib/sounds";
import {
  FORMAT_LABELS,
  OWNERSHIP_LABELS,
  formatDayKey,
  formatNumber,
} from "@/lib/display";
import {
  ACCENTS,
  BACKGROUNDS,
  CATALOGUES,
  DAILY_GOAL_MINUTES,
  DAILY_GOAL_PAGES,
  DATE_FORMATS,
  HIDEABLE_NAV,
  HOME_CARD_LABELS,
  STATS_CARD_LABELS,
  NAV_ITEM_LABELS,
  NUMBER_FORMATS,
  OPTIONAL_NAV,
  STATS_PERIODS,
  SEARCH_FIELDS,
  type Accent,
  type Background,
  type Catalogue,
  type HideableNav,
  type NavItem,
  type OptionalNav,
  type Preferences,
  type SearchField,
} from "@/lib/preferences";
import { PERIOD_LABELS } from "@/lib/stats-period";
import { statusName } from "@/lib/statuses";
import { useAllThemes } from "@/components/use-all-themes";
import { cn } from "@/lib/utils";
import { fontById } from "@/lib/fonts";
import { radioGroupKeyDown, rovingTabIndex } from "@/lib/radio-group";
import { saveError, saved } from "@/lib/save-failure";
import { BookPageCardList, FindLinksEditor } from "@/components/book-page-preferences";
import { ShortcutsDialog } from "@/components/keyboard-shortcuts";
import { OwnCssForm } from "@/components/own-css-form";
import { OrderList } from "@/components/order-list";
import { SizeMenu } from "@/components/arrange-cards";
import { HOME_SIZE_OPTIONS } from "@/lib/home";
import { PartThemesForm } from "@/components/part-themes-form";
import { mirrorPreferences } from "@/lib/preferences-html";
import { PREFS_CHANGED_EVENT } from "@/lib/wear-look";
import { lookChange, recordLookChange } from "@/lib/look-history";
import { OwnThemesForm } from "@/components/own-themes-form";
import { OwnAccentRow, WallpaperSettings } from "@/components/own-look-settings";
import { playSample } from "@/components/sounds";
import { StatusSettings } from "@/components/status-settings";
import { FieldSettings } from "@/components/field-settings";
import { MoodSettings } from "@/components/mood-settings";
import { ReminderDevices, type ReminderDevice } from "@/components/reminder-settings";
import {
  EmailAddressField,
  MonthlyEmailActions,
  monthlyEmailStatus,
  type MonthlyEmailInfo,
} from "@/components/monthly-email-settings";
import { monthlyEmailConfirmed } from "@/lib/monthly-email";
import { TagRulesList } from "@/components/tag-rules-list";
import { WeatherSettings } from "@/components/weather-settings";
import { FontChoice, FontPreview } from "@/components/font-picker";
import { SettingsShell, type SettingsGroup } from "@/components/settings-shell";
import { StylePresets } from "@/components/style-presets";
import { LooksCard } from "@/components/looks-card";
import { Button } from "@/components/ui/button";
import { ComfortSettings } from "@/components/comfort-settings";
import { LookHistoryCard } from "@/components/look-history";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { MyLookShares, SharedHereLook } from "@/lib/shared-looks";

const CATALOGUE_LABELS: Record<Catalogue, string> = {
  openlibrary: "Open Library",
  google: "Google Books",
  nb: "National Library of Norway",
};

const SEARCH_FIELD_LABELS: Record<SearchField, string> = {
  tags: "Tags",
  isbn: "ISBN",
  review: "My review",
};

function isHideableNav(item: NavItem): item is HideableNav {
  return (HIDEABLE_NAV as readonly NavItem[]).includes(item);
}

function isOptionalNav(item: NavItem): item is OptionalNav {
  return (OPTIONAL_NAV as readonly NavItem[]).includes(item);
}

/** Each sound in Preferences > Sound, and what it sounds like. */
const SOUND_LABELS: Record<SoundEvent, [string, string]> = {
  logged: ["Logging pages", "a page turning, or a riffle of them after a long sitting"],
  shelved: ["Putting a book on a shelf", "a soft thud, also as a closed book lands back in its place"],
  finished: ["Finishing a book", "a chime"],
  goal: ["Reaching your daily goal", "a flourish"],
  added: ["Adding a book", "a thunk"],
  rated: ["Rating a book", "a tick"],
};

const ACCENT_LABELS: Record<Accent, string> = {
  theme: "Theme default",
  season: "Follow the season",
  book: "Follow the book you're reading",
  own: "Your own colour",
  rose: "Rose",
  orange: "Orange",
  amber: "Amber",
  emerald: "Emerald",
  teal: "Teal",
  sky: "Sky",
  indigo: "Indigo",
  violet: "Violet",
  fuchsia: "Fuchsia",
};

/** The accent colour swatches, one round button each. */
function AccentPicker({ value, onChange }: { value: Accent; onChange: (a: Accent) => void }) {
  return (
    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[14rem_1fr] sm:items-center sm:gap-4">
      <div>
        <p className="text-sm font-medium">Accent colour</p>
        <p className="text-xs text-muted-foreground">
          Buttons, links, progress bars and focus rings. The leaf follows the time of year; the
          book takes its colour from the cover of the book you&rsquo;re reading; the rainbow is
          any colour of your own.
        </p>
      </div>
      <div
        role="radiogroup"
        aria-label="Accent colour"
        className="flex flex-wrap items-center gap-1.5"
        onKeyDown={radioGroupKeyDown}
      >
        {ACCENTS.map((a, i) => (
          <button
            key={a}
            type="button"
            role="radio"
            aria-checked={value === a}
            tabIndex={rovingTabIndex(value === a, i === 0, ACCENTS.includes(value))}
            aria-label={ACCENT_LABELS[a]}
            title={ACCENT_LABELS[a]}
            onClick={() => onChange(a)}
            className={cn(
              "h-7 rounded-full border-2 border-background ring-1 ring-border transition-shadow",
              a === "theme" ? "bg-muted px-2.5 text-xs" : "grid w-7 place-items-center",
              a === "book" && "accent-swatch-book",
              a === "own" && "accent-swatch-own",
              value === a && "ring-2 ring-foreground",
            )}
            // The swatch shows the shade this mode would use (globals.css):
            // this season's, and the book's once it's the accent.
            style={a === "theme" || a === "book" || a === "own" ? undefined : { background: `var(--accent-${a})` }}
          >
            {a === "theme" ? "Theme" : null}
            {a === "season" ? <Leaf className="size-3.5 text-white dark:text-[#111]" aria-hidden="true" /> : null}
            {a === "book" ? <BookOpen className="size-3.5" aria-hidden="true" /> : null}
          </button>
        ))}
      </div>
    </div>
  );
}

const BACKGROUND_LABELS: Record<Background, string> = {
  plain: "Plain",
  grain: "Paper grain",
  dots: "Dots",
  lines: "Ruled lines",
  grid: "Graph paper",
  linen: "Linen",
  books: "Little books",
  waves: "Waves",
  glow: "Glow",
  contours: "Contours",
  stars: "Starry night",
  leaves: "Leaves",
  scallops: "Scallops",
  parquet: "Parquet",
  aurora: "Aurora",
  trellis: "Trellis",
  quatrefoil: "Quatrefoil",
  asanoha: "Hemp leaf",
  terrazzo: "Terrazzo",
  marble: "Marble",
  leather: "Leather",
  ricepaper: "Rice paper",
  letterpress: "Letterpress",
  rain: "Rain",
  ripples: "Ripples",
  snow: "Snow",
  sky: "Sky",
  photo: "Your photo",
};

/** The theme on this page while it brings a picture of its own behind
 *  the page (lib/themes.ts, ownBackground), or null. */
function useOwnBackgroundTheme() {
  const id = useSyncExternalStore(
    (fn) => {
      const observer = new MutationObserver(fn);
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme", "data-own-background"],
      });
      return () => observer.disconnect();
    },
    () => {
      const root = document.documentElement;
      return root.hasAttribute("data-own-background") ? root.dataset.theme : undefined;
    },
    () => undefined,
  );
  // One of the reader's own themes can bring a picture too.
  const { all } = useAllThemes();
  return all.find((t) => t.id === id) ?? null;
}

/** The background textures as small previews of the page, one button
 *  each. A swatch is drawn by the same CSS as the page (globals.css).
 *  While the theme brings its own background, that one shows instead,
 *  and the picker says so. */
function BackgroundPicker({
  value,
  onChange,
  onPhoto,
}: {
  value: Background;
  onChange: (b: Background) => void;
  /** "Your photo" picked before there is one: asks for one. */
  onPhoto?: () => void;
}) {
  const themed = useOwnBackgroundTheme();
  return (
    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[14rem_1fr] sm:items-start sm:gap-4">
      <div>
        <p className="text-sm font-medium">Background</p>
        <p className="text-xs text-muted-foreground">
          Behind the pages, not the cards on them. Rain, snow, stars, aurora and
          ripples move gently. Sky follows the time of day where you are.
        </p>
        {themed && (
          <p className="mt-1.5 text-xs font-medium">
            {themed.name} brings its own background, so it shows instead of this one.
            Yours comes back with another theme.
          </p>
        )}
      </div>
      <div role="radiogroup" aria-label="Background" className="flex flex-wrap gap-2" onKeyDown={radioGroupKeyDown}>
        {BACKGROUNDS.map((b, i) => (
          <button
            key={b}
            type="button"
            role="radio"
            aria-checked={value === b}
            tabIndex={rovingTabIndex(value === b, i === 0, BACKGROUNDS.includes(value))}
            onClick={() => (b === "photo" && onPhoto ? onPhoto() : onChange(b))}
            className="group grid w-16 justify-items-center gap-1 text-[11px] text-muted-foreground"
          >
            <span
              className={cn(
                "texture-swatch h-11 w-16 rounded-md border ring-offset-2 ring-offset-background transition-shadow group-hover:border-ring/60",
                value === b && "ring-2 ring-foreground",
              )}
              data-texture={b}
              aria-hidden="true"
            />
            <span className={cn("leading-tight", value === b && "font-medium text-foreground")}>
              {BACKGROUND_LABELS[b]}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** A labelled dropdown row. */
function Choice<T extends string>({
  label,
  hint,
  value,
  options,
  onChange,
}: {
  label: string;
  hint?: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div data-setting={label} className="grid grid-cols-1 gap-1.5 sm:grid-cols-[14rem_1fr] sm:items-center sm:gap-4">
      <div>
        <p className="text-sm font-medium">{label}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      {/* Its list drawn only when wanted (ui/select.tsx): closed, the time
          zones alone were some 400 items drawn off the page on every visit. */}
      <Select lazyList value={value} onValueChange={(v) => onChange(v as T)}>
        <SelectTrigger className="w-full sm:w-72" aria-label={label}>
          <SelectValue>{options.find((o) => o.value === value)?.label}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** The language a new book starts with (lib/languages.ts), saved tidied
 *  when the box is left or Enter pressed. Empty for none. */
function NewBookLanguageField({ value, onSave }: { value: string; onSave: (language: string) => void }) {
  const [draft, setDraft] = useState(value);
  function save() {
    const language = tidyLanguage(draft) ?? "";
    setDraft(language);
    if (language !== value) onSave(language);
  }
  return (
    <div data-setting="Language" className="grid grid-cols-1 gap-1.5 sm:grid-cols-[14rem_1fr] sm:items-center sm:gap-4">
      <div>
        <label htmlFor="new-book-language" className="text-sm font-medium">
          Language
        </label>
        <p className="text-xs text-muted-foreground">
          What a new book is read in, unless the catalogue knows its edition’s.
        </p>
      </div>
      <Input
        id="new-book-language"
        className="w-full sm:w-72"
        value={draft}
        list="new-book-languages"
        autoComplete="off"
        placeholder="None"
        maxLength={60}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            save();
          }
        }}
      />
      <datalist id="new-book-languages">
        {COMMON_LANGUAGES.map((l) => (
          <option key={l} value={l} />
        ))}
      </datalist>
    </div>
  );
}

/** The name printed on bookplates, saved when the field is left or Enter
 *  is pressed. Left empty, the plate says the username. */
function BookplateNameField({
  value,
  username,
  onSave,
}: {
  value: string;
  username: string;
  onSave: (name: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  function save() {
    const name = parseBookplateName(draft);
    setDraft(name);
    if (name !== value) onSave(name);
  }
  return (
    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[14rem_1fr] sm:items-center sm:gap-4">
      <div>
        <label htmlFor="bookplate-name" className="text-sm font-medium">
          Name on the bookplate
        </label>
        <p className="text-xs text-muted-foreground">Left empty, it says your username.</p>
      </div>
      <Input
        id="bookplate-name"
        className="w-full sm:w-72"
        value={draft}
        placeholder={username}
        maxLength={BOOKPLATE_NAME_MAX}
        autoComplete="name"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            save();
          }
        }}
      />
    </div>
  );
}

/** A checkbox with its label. */
function Toggle({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 accent-primary"
      />
      {label}
    </label>
  );
}

function Section({
  title,
  id,
  children,
}: {
  title: string;
  /** For links straight to the section (/account#pick-for-me). */
  id?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="fine-rule grid grid-cols-1 scroll-mt-20 gap-3 border-t pt-4 first:border-t-0 first:pt-0">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** A group's settings, on one card under the group's name. */
function GroupCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-5">{children}</CardContent>
    </Card>
  );
}

/**
 * The Account page's settings, in groups (components/settings-shell.tsx):
 * Look (with the styles that set many at once), Motion and sound,
 * Reading, Library, Pages, Dates and sorting, and Account, whose cards
 * the page passes in. Every change saves straight away (only the setting
 * that changed is sent) and the page refreshes, so the rest of the app
 * picks it up on the next screen.
 */
export function PreferencesForm({
  initial,
  serverTimeZone,
  timeZones,
  googleAvailable,
  savedViews,
  reminders,
  monthlyEmail,
  username,
  sharedLooks,
  account,
}: {
  /** As stored: `timeZone` is "" while the server's zone is in use. */
  initial: Preferences;
  serverTimeZone: string;
  /** Every zone this server knows, for the time zone list. */
  timeZones: string[];
  /** Whether this server has a Google Books key. Without one the catalogue
   *  isn't searched whatever the setting says, so it isn't offered. */
  googleAvailable: boolean;
  savedViews: { id: string; name: string }[];
  /** Whether this server sends reading reminders, and the account's
   *  browsers that take them. */
  reminders: { available: boolean; devices: ReminderDevice[] };
  /** Whether this server sends email, and when the next monthly one goes. */
  monthlyEmail: MonthlyEmailInfo;
  /** What a bookplate says when no name is given for it. */
  username: string;
  /** The reader's shared looks, and the looks others here shared. */
  sharedLooks?: { mine: MyLookShares; others: SharedHereLook[] };
  /** The Account group: password, signing in, backups. */
  account: ReactNode;
}) {
  const router = useRouter();
  const [prefs, setPrefs] = useState(initial);
  const photoInput = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [, startTransition] = useTransition();

  // A look worn from the palette menu, or undone, changes settings this
  // form shows.
  useEffect(() => {
    function changed(e: Event) {
      const patch = (e as CustomEvent<Partial<Preferences>>).detail;
      if (patch) setPrefs((p) => ({ ...p, ...patch }));
    }
    window.addEventListener(PREFS_CHANGED_EVENT, changed);
    return () => window.removeEventListener(PREFS_CHANGED_EVENT, changed);
  }, []);

  function update(patch: Partial<Preferences>) {
    // A change to the look is a step in its history, to undo
    // (lib/look-history.ts); other settings aren't.
    recordLookChange(lookChange({ theme: "", prefs }, { prefs: patch }));
    setPrefs((p) => ({ ...p, ...patch }));
    mirrorPreferences(patch, prefs);
    setStatus("saving");
    startTransition(async () => {
      try {
        await savePreferences(patch, knownItems(patch, prefs));
        setStatus("saved");
        router.refresh();
      } catch {
        setStatus("error");
      }
    });
  }

  function toggleIn<T extends string>(list: T[], item: T, on: boolean): T[] {
    return on ? [...list.filter((x) => x !== item), item] : list.filter((x) => x !== item);
  }

  // Catalogues: the enabled ones in priority order, then the rest.
  const offered = CATALOGUES.filter((c) => c !== "google" || googleAvailable);
  const enabled = prefs.catalogues.filter((c) => offered.includes(c));
  const catalogueRows = [...enabled, ...offered.filter((c) => !enabled.includes(c))];

  function moveCatalogue(c: Catalogue, by: -1 | 1) {
    const list = [...enabled];
    const i = list.indexOf(c);
    const j = i + by;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    // Keep an unavailable Google Books in the list (last), so it comes back
    // on if this server gets a key later.
    update({ catalogues: [...list, ...prefs.catalogues.filter((x) => !offered.includes(x))] });
  }

  const zone = prefs.timeZone || serverTimeZone;
  const zoneOptions = timeZones.includes(zone) ? timeZones : [zone, ...timeZones];

  // Saved views in the reader's order, which moving one changes at once.
  const views = orderByIds(savedViews, prefs.savedViewOrder);
  const shownStatusTabs = Object.values(ReadingStatus).filter(
    (s) => !prefs.hiddenStatusTabs.includes(s),
  ).length;
  const inBar = new Set(topBarLinks(prefs));

  const groups: SettingsGroup[] = [
    {
      id: "look",
      label: "Look",
      hint: "Style, theme, colours, covers and text",
      icon: Palette,
      content: (
        <>
          <StylePresets prefs={prefs} update={update} />
          <LooksCard prefs={prefs} update={update} shared={sharedLooks} />
          <LookHistoryCard save={update} />
          <GroupCard title="Look" description="Your theme, the page round your books, the covers themselves and the text, one setting at a time.">
            <Section title="Theme" id="themes">
              <p className="text-sm text-muted-foreground">
                Choose a theme from the palette button in the top bar. The buttons
                at its top have it follow your device’s light and dark, change
                with the time of day, or wear a different favourite each day;
                “Only on this device” gives this phone or computer a theme of
                its own.
              </p>
              <OwnThemesForm
                themes={prefs.ownThemes}
                readerWins={{
                  accent: prefs.accent === "theme" ? null : ACCENT_LABELS[prefs.accent],
                  corners: prefs.corners === "rounded" ? null : prefs.corners === "square" ? "Square" : "Round",
                  headingFont: prefs.headingFont === "theme" ? null : (fontById(prefs.headingFont)?.name ?? null),
                  bodyFont: prefs.bodyFont === "theme" ? null : (fontById(prefs.bodyFont)?.name ?? null),
                }}
                onChange={(t) => update({ ownThemes: t })}
              />
              <PartThemesForm value={prefs.partThemes} onChange={(p) => update({ partThemes: p })} />
            </Section>

            <Section title="Colours and page" id="colours">
              <AccentPicker value={prefs.accent} onChange={(a) => update({ accent: a })} />
              {prefs.accent === "own" && <OwnAccentRow prefs={prefs} update={update} />}
              <BackgroundPicker
                value={prefs.background}
                onChange={(b) => update({ background: b })}
                // With no photo yet, "Your photo" asks for one first.
                onPhoto={
                  prefs.wallpaper.url
                    ? undefined
                    : () => {
                        update({ background: "photo" });
                        requestAnimationFrame(() => photoInput.current?.click());
                      }
                }
              />
              {prefs.background === "photo" && (
                <WallpaperSettings prefs={prefs} update={update} fileRef={photoInput} />
              )}
              <Choice
                label="Cards"
                hint="Frosted lets the background show through, softly blurred."
                value={prefs.cardStyle}
                options={[
                  { value: "flat", label: "Flat, with a thin outline" },
                  { value: "raised", label: "Raised, with a soft shadow" },
                  { value: "frosted", label: "Frosted glass" },
                ]}
                onChange={(v) => update({ cardStyle: v })}
              />
              <Choice
                label="Corners"
                hint="Most themes are rounded; a few, like Terminal and Mondrian, are square."
                value={prefs.corners}
                options={[
                  { value: "square", label: "Square" },
                  { value: "rounded", label: "As the theme has them" },
                  { value: "round", label: "Round" },
                ]}
                onChange={(v) => update({ corners: v })}
              />
              <Choice
                label="Spacing"
                hint="On a book’s page and on Stats: more room between the cards, and the same steady space from one to the next."
                value={prefs.spacing}
                options={[
                  { value: "calm", label: "Calm, with room to breathe" },
                  { value: "compact", label: "Compact, to see more at once" },
                ]}
                onChange={(v) => update({ spacing: v })}
              />
              <Choice
                label="Dividers"
                hint="Between the sections of a card and of this page, and before a book’s cards and Stats’ cards."
                value={prefs.dividers}
                options={[
                  { value: "ornament", label: "A fine line round a small lozenge" },
                  { value: "plain", label: "A plain line" },
                ]}
                onChange={(v) => update({ dividers: v })}
              />
              <Choice
                label="Rows that scroll sideways"
                hint="A series’ books, More like this, Up next’s covers, and the reading calendar on a phone."
                value={prefs.rowEdges}
                options={[
                  { value: "fade", label: "Fade out where there’s more" },
                  { value: "cut", label: "Stop at a hard edge" },
                ]}
                onChange={(v) => update({ rowEdges: v })}
              />
              <Choice
                label="Light through the day"
                hint="Rain, snow, stars, aurora, ripples, the scene themes and the reading room warm up around sunrise and sunset and dim at night, by the clock where you are. Sky has its own."
                value={prefs.timeOfDay}
                options={[
                  { value: "on", label: "Follow the time of day" },
                  { value: "off", label: "Always daylight" },
                ]}
                onChange={(v) => update({ timeOfDay: v })}
              />
              <WeatherSettings value={prefs.weather} place={prefs.weatherPlace} onChange={update} />
              <Choice
                label="Behind a book’s page"
                hint="“All through” gives the page, its cards, text and accent the cover’s colours, kept easy to read, in light themes and dark."
                value={prefs.bookBackdrop}
                options={[
                  { value: "cover", label: "A soft wash of its cover’s colours" },
                  { value: "colours", label: "Its cover’s colours, all through" },
                  { value: "plain", label: "Nothing" },
                ]}
                onChange={(v) => update({ bookBackdrop: v })}
              />
            </Section>

            <Section title="Covers and books" id="covers">
              <Choice
                label="Cover colours"
                hint="Softened, a shelf full of covers is calmer to look at. A cover comes back to its full colours under the pointer, and on the book’s own page."
                value={prefs.coverTone}
                options={[
                  { value: "full", label: "Full colour" },
                  { value: "soft", label: "Softened" },
                ]}
                onChange={(v) => update({ coverTone: v })}
              />
              <Choice
                label="Books without a cover"
                value={prefs.coverArt}
                options={[
                  { value: "drawn", label: "A drawn cover with the title" },
                  { value: "cloth", label: "Clothbound, the title in gilt" },
                  { value: "marbled", label: "Marbled boards and a leather spine, the title on a label" },
                  { value: "plain", label: "A plain grey box" },
                ]}
                onChange={(v) => update({ coverArt: v })}
              />
              <Choice
                label="Reading progress on covers"
                hint="A ribbon hangs from the top of a book you’re reading, down to how far you’ve got."
                value={prefs.progressRibbon}
                options={[
                  { value: "crimson", label: "A crimson bookmark ribbon" },
                  { value: "navy", label: "A navy bookmark ribbon" },
                  { value: "green", label: "A green bookmark ribbon" },
                  { value: "gold", label: "A gold bookmark ribbon" },
                  { value: "bar", label: "A plain bar under the cover" },
                ]}
                onChange={(v) => update({ progressRibbon: v })}
              />
              <Choice
                label="Reading progress on spines"
                hint="In the library’s Spines view, a book you’re reading is in full colour only as far up as you’ve read, and fills up to there as the shelf opens."
                value={prefs.spineFill}
                options={[
                  { value: "on", label: "Fill with colour as I read" },
                  { value: "off", label: "Full colour, with a bookmark" },
                ]}
                onChange={(v) => update({ spineFill: v })}
              />
              <Choice
                label="Up next on Now reading"
                hint="A pile restacks itself when you put your list in another order."
                value={prefs.upNextLook}
                options={[
                  { value: "pile", label: "A pile of books, spines out" },
                  { value: "covers", label: "A row of covers" },
                ]}
                onChange={(v) => update({ upNextLook: v })}
              />
              <Choice
                label="Bookcases"
                hint="The shelves books stand on in the library’s Shelf and Spines views, and a year’s shelf in Year in review."
                value={prefs.shelfWood}
                options={[
                  { value: "theme", label: "In the theme’s colours" },
                  { value: "oak", label: "Oak" },
                  { value: "walnut", label: "Walnut" },
                  { value: "mahogany", label: "Mahogany" },
                  { value: "white", label: "Painted white" },
                ]}
                onChange={(v) => update({ shelfWood: v })}
              />
              <Choice
                label="Shelf wear"
                hint="Books untouched for a year or more gather a little dust, and ones read again and again, or rated 4½ stars or more, look well worn."
                value={prefs.shelfWear}
                options={[
                  { value: "on", label: "Show it" },
                  { value: "off", label: "Keep every book like new" },
                ]}
                onChange={(v) => update({ shelfWear: v })}
              />
              <Choice
                label="Dog-eared corners"
                hint="A book you stopped reading has its top corner folded down, to keep your place for another go. The page you stopped at shows under the pointer."
                value={prefs.dogEars}
                options={[
                  { value: "on", label: "Fold the corner" },
                  { value: "off", label: "Leave the corners flat" },
                ]}
                onChange={(v) => update({ dogEars: v })}
              />
              <Choice
                label="Gilt edges"
                hint="A book you gave five stars has its top and fore-edge in gold leaf, like a fine edition. Not while you don’t use ratings."
                value={prefs.giltEdges}
                options={[
                  { value: "on", label: "Gild my five-star books" },
                  { value: "off", label: "Plain edges" },
                ]}
                onChange={(v) => update({ giltEdges: v })}
              />
              <Choice
                label="Rating stars"
                hint="Stars in gold leaf with a deeper gold edge, which catch the light when you rate a book. Themes drawn in one ink keep their own."
                value={prefs.starFinish}
                options={[
                  { value: "gilt", label: "Gold leaf" },
                  { value: "plain", label: "Plain amber" },
                ]}
                onChange={(v) => update({ starFinish: v })}
              />
              <Choice
                label="Bookplate"
                hint="An “Ex libris” plate under the cover of a printed book you own, with your name and its number in your library, counting in the order you added them."
                value={prefs.bookplate}
                options={[
                  { value: "on", label: "On books I own" },
                  { value: "off", label: "No bookplate" },
                ]}
                onChange={(v) => update({ bookplate: v })}
              />
              {prefs.bookplate === "on" && (
                <BookplateNameField
                  value={prefs.bookplateName}
                  username={username}
                  onSave={(name) => update({ bookplateName: name })}
                />
              )}
              <Choice
                label="Wax seal"
                hint="A book you’ve finished has a wax seal on its reading card, with the year you finished it, stamped on as you finish it."
                value={prefs.waxSeal}
                options={[
                  { value: "red", label: "Red wax" },
                  { value: "green", label: "Green wax" },
                  { value: "blue", label: "Blue wax" },
                  { value: "black", label: "Black wax" },
                  { value: "gold", label: "Gold wax" },
                  { value: "off", label: "No seal" },
                ]}
                onChange={(v) => update({ waxSeal: v })}
              />
              <Choice
                label="Shadows under covers"
                hint="A thin, even shadow under every cover, which lifts a little when the pointer is on one you can open."
                value={prefs.coverShadows}
                options={[
                  { value: "soft", label: "A soft shadow" },
                  { value: "off", label: "Flat on the page" },
                ]}
                onChange={(v) => update({ coverShadows: v })}
              />
            </Section>

            <Section title="Text" id="text">
              <Choice
                label="Text size"
                hint="On every device, unless one has its own reading comfort below."
                value={prefs.textSize}
                options={[
                  { value: "normal", label: "Normal" },
                  { value: "large", label: "Large" },
                  { value: "larger", label: "Larger" },
                ]}
                onChange={(v) => update({ textSize: v })}
              />
              <ComfortSettings accountTextSize={prefs.textSize} />
              <FontChoice
                slot="body"
                label="Font"
                hint="Everything, unless Headings or Long text below picks a face of its own. Some themes have a face of their own, like Terminal’s; a face picked here wins."
                themeLabel="As the theme has it"
                value={prefs.bodyFont}
                onChange={(v) => update({ bodyFont: v })}
              />
              <FontChoice
                slot="heading"
                label="Headings"
                hint="Page titles, book titles and card titles."
                themeLabel="As the theme has them"
                value={prefs.headingFont}
                onChange={(v) => update({ headingFont: v })}
              />
              <FontChoice
                slot="long"
                label="Long text"
                hint="Descriptions, reviews, quotes and notes."
                themeLabel="Same as everything else"
                value={prefs.longTextFont}
                onChange={(v) => update({ longTextFont: v })}
              />
              <FontPreview />
              <Choice
                label="Book typography"
                hint="A drop cap opening each book’s description and an ornament closing it, quotes hung on a large quote mark, and old-style numbers where the font has them. Illuminated paints the drop cap in gold on colour, like a manuscript’s."
                value={prefs.typography}
                options={[
                  { value: "plain", label: "Plain" },
                  { value: "bookish", label: "Like a printed book" },
                  { value: "illuminated", label: "Illuminated, like a manuscript" },
                ]}
                onChange={(v) => update({ typography: v })}
              />
              <Choice
                label="Your own words"
                hint="Your reviews and notes, the notes on a read and why a quote stuck, and the boxes you write them in. Quotes and descriptions stay printed."
                value={prefs.ownWords}
                options={[
                  { value: "printed", label: "Printed, like the rest" },
                  { value: "pencil", label: "Handwritten in pencil" },
                  { value: "ink", label: "Handwritten in ink" },
                ]}
                onChange={(v) => update({ ownWords: v })}
              />
              <Choice
                label="Writing boxes"
                hint="Where you write a review, a note or a quote."
                value={prefs.writingPaper}
                options={[
                  { value: "lined", label: "Ruled with faint lines" },
                  { value: "plain", label: "Plain" },
                ]}
                onChange={(v) => update({ writingPaper: v })}
              />
            </Section>

            <Section title="Your own CSS" id="own-css">
              <OwnCssForm value={prefs.ownCss} onSave={(css) => update({ ownCss: css })} />
            </Section>
          </GroupCard>
        </>
      ),
    },
    {
      id: "motion",
      label: "Motion and sound",
      hint: "Every animation and every sound",
      icon: Sparkles,
      content: (
        <>
          <GroupCard title="Motion and sound" description="Every animation, one by one, and the sounds. A style, under Look, sets them all in one go.">
            <Section title="Motion">
              <Choice
                label="Animations"
                hint="Always off when your device asks for reduced motion."
                value={prefs.motion}
                options={[
                  { value: "on", label: "On" },
                  { value: "off", label: "Off" },
                ]}
                onChange={(v) => update({ motion: v })}
              />
              <Choice
                label="Moving between pages"
                hint="Going to another page from the top bar."
                value={prefs.pageChange}
                options={[
                  { value: "turn", label: "Turn the page, like a book’s" },
                  { value: "fade", label: "Crossfade into the new page" },
                ]}
                onChange={(v) => update({ pageChange: v })}
              />
              <Choice
                label="Switching tabs"
                hint="The library’s status tabs, shelves and saved views, the periods on Stats and the two ways to add a book."
                value={prefs.tabChange}
                options={[
                  { value: "fade", label: "Crossfade into the new tab" },
                  { value: "off", label: "Straight away" },
                ]}
                onChange={(v) => update({ tabChange: v })}
              />
              <Choice
                label="Sorting and filtering"
                hint="The library’s books when you sort, filter or search it, and the quotes when you shuffle them."
                value={prefs.cardGlide}
                options={[
                  { value: "on", label: "Books glide to their new places" },
                  { value: "off", label: "Straight away" },
                ]}
                onChange={(v) => update({ cardGlide: v })}
              />
              <Choice
                label="Logging pages"
                hint="Page counts, percentages and the daily goal’s count as they change, and the progress bar."
                value={prefs.rollingNumbers}
                options={[
                  { value: "on", label: "Numbers roll like a counter" },
                  { value: "off", label: "Straight away" },
                ]}
                onChange={(v) => update({ rollingNumbers: v })}
              />
              <Choice
                label="Reading timer"
                hint="What shows the timer is running, beside the time read."
                value={prefs.timerLook}
                options={[
                  { value: "hourglass", label: "An hourglass, turned each quarter hour" },
                  { value: "dot", label: "A dot that breathes" },
                ]}
                onChange={(v) => update({ timerLook: v })}
              />
              <Choice
                label="Opening a book"
                hint="Tapping a book’s cover in the library, a series or anywhere else covers show."
                value={prefs.bookOpening}
                options={[
                  { value: "open", label: "The cover swings open like a book’s" },
                  { value: "fly", label: "The cover flies to its page" },
                ]}
                onChange={(v) => update({ bookOpening: v })}
              />
              <Choice
                label="Celebrations"
                hint="When you finish a book or reach a goal."
                value={prefs.celebration}
                options={[
                  { value: "confetti", label: "Confetti" },
                  { value: "fireworks", label: "Fireworks" },
                  { value: "sparkles", label: "Gold sparkles" },
                  { value: "petals", label: "Petals falling" },
                  { value: "off", label: "Nothing" },
                ]}
                onChange={(v) => {
                  update({ celebration: v });
                  previewCelebration(v);
                }}
              />
              <Choice
                label="Finishing a book"
                hint="As well as the celebration, a few loose pages can come away from the book and flutter down."
                value={prefs.finishPages}
                options={[
                  { value: "on", label: "Loose pages flutter down" },
                  { value: "off", label: "Just the celebration" },
                ]}
                onChange={(v) => {
                  update({ finishPages: v });
                  if (v === "on") previewLoosePages();
                }}
              />
              <Choice
                label="Moving backgrounds"
                hint="Falling rain and snow, twinkling stars, drifting aurora and ripples, and the forest themes’ fireflies and leaves."
                value={prefs.backgroundMotion}
                options={[
                  { value: "moving", label: "On" },
                  { value: "still", label: "Off, keep them still" },
                ]}
                onChange={(v) => update({ backgroundMotion: v })}
              />
              <Choice
                label="Covers follow the pointer"
                hint="Covers in the library and on a book’s page tilt toward the pointer and catch the light. With a mouse or trackpad."
                value={prefs.coverTilt}
                options={[
                  { value: "on", label: "On" },
                  { value: "off", label: "Off" },
                ]}
                onChange={(v) => update({ coverTilt: v })}
              />
            </Section>

            <Section title="Sound" id="sound">
              <Choice
                label="Sounds"
                hint="Soft sounds when you log pages, put a book on a shelf, finish a book, reach your daily goal, add a book or rate one. Only for what you do, never on their own."
                value={prefs.sounds}
                options={[
                  { value: "off", label: "Off" },
                  { value: "on", label: "On" },
                ]}
                onChange={(v) => update({ sounds: v })}
              />
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[14rem_1fr] sm:items-center sm:gap-4">
                <p className="text-sm font-medium">Volume</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    value={prefs.soundVolume}
                    onValueChange={(v) => update({ soundVolume: v as SoundVolume })}
                  >
                    <SelectTrigger className="w-full sm:w-48" aria-label="Volume">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="quiet">Quiet</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="loud">Loud</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button type="button" variant="outline" onClick={() => playSample(prefs.soundVolume)}>
                    <Volume2 data-slot="icon" />
                    Play a sample
                  </Button>
                </div>
              </div>
              {prefs.sounds === "on" && (
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[14rem_1fr] sm:gap-4">
                  <div>
                    <p className="text-sm font-medium">Which sounds</p>
                    <p className="text-xs text-muted-foreground">Turn one off and the rest still play.</p>
                  </div>
                  <ul className="grid gap-1">
                    {SOUND_EVENTS.map((event) => (
                      <li key={event} className="flex items-center justify-between gap-2 sm:justify-start">
                        <label className="flex items-start gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={!prefs.mutedSounds.includes(event)}
                            onChange={(e) => update({ mutedSounds: toggleIn(prefs.mutedSounds, event, !e.target.checked) })}
                            className="mt-0.5 size-4 shrink-0 accent-primary"
                          />
                          <span>
                            {SOUND_LABELS[event][0]}
                            <span className="text-muted-foreground">: {SOUND_LABELS[event][1]}</span>
                          </span>
                        </label>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Hear it: ${SOUND_LABELS[event][0].toLowerCase()}`}
                          title="Hear it"
                          onClick={() => playSample(prefs.soundVolume, event)}
                        >
                          <Volume2 />
                        </Button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Section>
          </GroupCard>
        </>
      ),
    },
    {
      id: "reading",
      label: "Reading",
      hint: "Logging, goals, ratings, reminders and email",
      icon: BookOpen,
      content: (
        <>
          <GroupCard title="Reading" description="How you log what you read, your daily goal and ratings, and what MyReads sends you.">
            <Section title="Logging and goals" id="reading">
              <Choice
                label="Step buttons"
                hint="The buttons next to the page box, in the book’s own unit: pages, percent or minutes."
                value={prefs.quickLogSteps}
                options={[
                  { value: "10-25", label: "+10 and +25" },
                  { value: "5-10", label: "+5 and +10" },
                  { value: "5pct", label: "+5% of the book" },
                ]}
                onChange={(v) => update({ quickLogSteps: v })}
              />
              <Choice
                label="Ebooks: track by"
                value={prefs.ebookUnit}
                options={[
                  { value: "page", label: "Page" },
                  { value: "percent", label: "Percent" },
                ]}
                onChange={(v) => update({ ebookUnit: v })}
              />
              <Choice
                label="Audiobooks: track by"
                hint="Time needs the book’s length and a page count, both on its Edit page."
                value={prefs.audiobookUnit}
                options={[
                  { value: "page", label: "Page" },
                  { value: "percent", label: "Percent" },
                  { value: "time", label: "Time listened" },
                ]}
                onChange={(v) => update({ audiobookUnit: v })}
              />
              <Choice
                label="Pace from"
                hint="Used for pages a day and the finish forecast while you read."
                value={prefs.paceFrom}
                options={[
                  { value: "read", label: "The whole read" },
                  { value: "7d", label: "The last 7 days" },
                  { value: "14d", label: "The last 14 days" },
                ]}
                onChange={(v) => update({ paceFrom: v })}
              />
              <Choice
                label="Daily goal"
                hint="A ring on Now reading fills as you read each day. Minutes come from the reading timer."
                value={prefs.dailyGoal}
                options={[
                  { value: "off", label: "None" },
                  { value: "pages", label: "Pages a day" },
                  { value: "minutes", label: "Minutes a day" },
                ]}
                onChange={(v) => update({ dailyGoal: v })}
              />
              {prefs.dailyGoal === "pages" && (
                <Choice
                  label="Pages a day"
                  value={String(prefs.dailyGoalPages)}
                  options={DAILY_GOAL_PAGES.map((n) => ({ value: n, label: `${n} pages` }))}
                  onChange={(v) => update({ dailyGoalPages: Number(v) })}
                />
              )}
              {prefs.dailyGoal === "minutes" && (
                <Choice
                  label="Minutes a day"
                  value={String(prefs.dailyGoalMinutes)}
                  options={DAILY_GOAL_MINUTES.map((n) => ({ value: n, label: `${n} minutes` }))}
                  onChange={(v) => update({ dailyGoalMinutes: Number(v) })}
                />
              )}
            </Section>

            <Section title="Ratings" id="ratings">
              <Choice
                label="Rate books with"
                value={prefs.ratingStyle}
                options={[
                  { value: "half", label: "Half stars" },
                  { value: "whole", label: "Whole stars" },
                  { value: "ten", label: "A score out of 10" },
                  { value: "off", label: "Don’t use ratings" },
                ]}
                onChange={(v) => update({ ratingStyle: v })}
              />
              {prefs.ratingStyle !== "off" && (
                <>
                  <Toggle
                    label="Rate the plot, characters and writing too"
                    checked={prefs.ratingBreakdown}
                    onChange={(c) => update({ ratingBreakdown: c })}
                  />
                  <p className="text-xs text-muted-foreground">
                    They go under a book’s rating, each one optional, and Stats
                    shows your averages. Your overall rating stays your own: it
                    isn’t worked out from them.
                  </p>
                </>
              )}
            </Section>

            <Section title="Reading reminders" id="reminders">
              <p className="text-xs text-muted-foreground">
                A notification at the time you choose, to pick your book up again. It names the book
                you read last and what’s left of your daily goal. Turn them on in each browser
                you want them in, such as your phone’s. The time and days are the same for all.
              </p>
              {reminders.available ? (
                <>
                  <ReminderDevices devices={reminders.devices} prefs={prefs} />
                  <Choice
                    label="Time"
                    hint={`In your time zone, ${prefs.timeZone || serverTimeZone}.`}
                    value={prefs.reminderTime}
                    options={REMINDER_TIMES.map((t) => ({ value: t, label: formatClock(t, prefs.dateFormat) }))}
                    onChange={(v) => update({ reminderTime: v })}
                  />
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[14rem_1fr] sm:items-center sm:gap-4">
                    <p className="text-sm font-medium" id="reminder-days">
                      Days
                    </p>
                    <div role="group" aria-labelledby="reminder-days" className="flex flex-wrap gap-1.5">
                      {weekdaysInOrder(prefs.weekStart).map((d) => {
                        const on = prefs.reminderDays.includes(d);
                        const last = on && prefs.reminderDays.length === 1;
                        return (
                          <button
                            key={d}
                            type="button"
                            aria-pressed={on}
                            disabled={last}
                            title={last ? "Reminders need at least one day" : undefined}
                            onClick={() =>
                              update({
                                reminderDays: on
                                  ? prefs.reminderDays.filter((x) => x !== d)
                                  : [...prefs.reminderDays, d].sort((a, b) => a - b),
                              })
                            }
                            className={cn(
                              "h-8 w-10 rounded-full border text-xs font-medium transition-colors disabled:cursor-not-allowed sm:w-12",
                              on
                                ? "border-primary bg-primary text-primary-foreground"
                                : "text-muted-foreground hover:bg-muted hover:text-foreground",
                            )}
                          >
                            {WEEKDAY_SHORT[d]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <Toggle
                    label="Not on a day I’ve already read"
                    checked={prefs.reminderSkipIfRead}
                    onChange={(v) => update({ reminderSkipIfRead: v })}
                  />
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Reading reminders are turned off on this server (READING_REMINDERS=off).
                </p>
              )}
            </Section>

            <Section title="Monthly email" id="monthly-email">
              <p className="text-xs text-muted-foreground">
                On the morning of the 1st, a summary of the month before: the books you finished, your
                pages, time and reading days on a little calendar, your goals, and a quote you saved.
                Off until you turn it on.
              </p>
              {!monthlyEmail.available && (
                <p className="rounded-lg border bg-muted/40 px-3 py-2.5 text-sm text-muted-foreground">
                  Email isn’t set up on this server, so it can’t be sent yet. Whoever runs MyReads can
                  add a mail server with SMTP_HOST and the settings beside it (see .env.example).
                </p>
              )}
              {monthlyEmail.available && (
                <>
                  <EmailAddressField
                    value={prefs.emailAddress}
                    confirmed={monthlyEmailConfirmed(prefs)}
                    onSave={(address) =>
                      update(address ? { emailAddress: address } : { emailAddress: "", monthlyEmail: false })
                    }
                  />
                  <Toggle
                    label="Send me the monthly email"
                    checked={prefs.monthlyEmail && !!prefs.emailAddress}
                    disabled={!prefs.emailAddress}
                    onChange={(v) => update({ monthlyEmail: v })}
                  />
                  <Toggle
                    label="Not for a month with no reading"
                    checked={prefs.monthlyEmailSkipQuiet}
                    onChange={(v) => update({ monthlyEmailSkipQuiet: v })}
                  />
                  <p className="text-sm text-muted-foreground" aria-live="polite">
                    {monthlyEmailStatus(monthlyEmail, prefs)}
                  </p>
                </>
              )}
              <MonthlyEmailActions
                info={monthlyEmail}
                address={prefs.emailAddress}
                confirmed={monthlyEmailConfirmed(prefs)}
              />
            </Section>
          </GroupCard>
        </>
      ),
    },
    {
      id: "library",
      label: "Library",
      hint: "New books, statuses, fields, moods and lending",
      icon: LibraryBig,
      content: (
        <>
          <GroupCard title="Library" description="What a new book starts as and where it’s looked up, and the statuses, fields and moods your books can have.">
            <Section title="New books" id="new-books">
              <Choice
                label="Format"
                value={prefs.newBookFormat}
                options={Object.values(BookFormat).map((f) => ({ value: f, label: FORMAT_LABELS[f] }))}
                onChange={(v) => update({ newBookFormat: v })}
              />
              <Choice
                label="Status"
                value={prefs.newBookStatus}
                options={Object.values(ReadingStatus).map((s) => ({ value: s, label: statusName(s, prefs) }))}
                onChange={(v) => update({ newBookStatus: v })}
              />
              <Choice
                label="Ownership"
                value={prefs.newBookOwnership}
                options={Object.values(BookOwnership).map((o) => ({
                  value: o,
                  label: OWNERSHIP_LABELS[o],
                }))}
                onChange={(v) => update({ newBookOwnership: v })}
              />
              <NewBookLanguageField
                value={prefs.newBookLanguage}
                onSave={(language) => update({ newBookLanguage: language })}
              />
              <Choice
                label="Books I add as Read were finished"
                hint="Bulk edit’s Set status: Read follows this too."
                value={prefs.addedAsReadFinished}
                options={[
                  { value: "today", label: "Today" },
                  { value: "undated", label: "No date, unless I pick one" },
                ]}
                onChange={(v) => update({ addedAsReadFinished: v })}
              />
              <Choice
                label="After adding a book"
                value={prefs.afterAdd}
                options={[
                  { value: "open", label: "Open the book" },
                  { value: "another", label: "Add another" },
                  { value: "library", label: "Go to the library" },
                ]}
                onChange={(v) => update({ afterAdd: v })}
              />
              <Choice
                label="Copy subjects from the catalogue as tags"
                value={prefs.importTagsMode}
                options={[
                  { value: "off", label: "Off" },
                  { value: "known", label: "Only tags I already use" },
                  { value: "all", label: "All of them" },
                ]}
                onChange={(v) => update({ importTagsMode: v })}
              />
              {/* From the server's copy, not this form's state: rules are added
                  elsewhere (Manage tags) and removed through their own action. */}
              <TagRulesList renames={initial.tagRenames} skips={initial.tagSkips} />
            </Section>

            <Section title="Book search" id="book-search">
              <p className="text-xs text-muted-foreground">
                Which catalogues to search when adding a book, and which comes first.
              </p>
              <ul className="grid gap-1.5">
                {catalogueRows.map((c) => {
                  const on = enabled.includes(c);
                  const i = enabled.indexOf(c);
                  return (
                    <li key={c} className="flex items-center gap-2">
                      <Toggle
                        label={CATALOGUE_LABELS[c]}
                        checked={on}
                        // At least one catalogue stays on.
                        disabled={on && enabled.length === 1}
                        onChange={(checked) =>
                          update({
                            catalogues: checked
                              ? [...prefs.catalogues, c]
                              : prefs.catalogues.filter((x) => x !== c),
                          })
                        }
                      />
                      {on && enabled.length > 1 && (
                        <span className="ml-auto flex gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            title="Search earlier"
                            disabled={i === 0}
                            onClick={() => moveCatalogue(c, -1)}
                          >
                            <ArrowUp data-slot="icon" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            title="Search later"
                            disabled={i === enabled.length - 1}
                            onClick={() => moveCatalogue(c, 1)}
                          >
                            <ArrowDown data-slot="icon" />
                          </Button>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Section>

            <Section title="Tabs and search" id="library">
              <div className="grid gap-1.5">
                <div>
                  <p className="text-sm font-medium">Status tabs to show</p>
                  <p className="text-xs text-muted-foreground">The All tab always shows.</p>
                </div>
                {Object.values(ReadingStatus).map((s) => {
                  const shown = !prefs.hiddenStatusTabs.includes(s);
                  return (
                    <Toggle
                      key={s}
                      label={statusName(s, prefs)}
                      checked={shown}
                      // At least one status tab stays.
                      disabled={shown && shownStatusTabs === 1}
                      onChange={(on) =>
                        update({ hiddenStatusTabs: toggleIn(prefs.hiddenStatusTabs, s, !on) })
                      }
                    />
                  );
                })}
              </div>
              <div role="group" aria-labelledby="search-also-in" className="grid gap-1.5">
                <p id="search-also-in" className="text-sm font-medium">
                  Search also looks in
                </p>
                <p className="text-xs text-muted-foreground">
                  Title, author and series are always searched.
                </p>
                {SEARCH_FIELDS.map((field) => (
                  <Toggle
                    key={field}
                    label={SEARCH_FIELD_LABELS[field]}
                    checked={prefs.searchAlsoIn.includes(field)}
                    onChange={(on) => update({ searchAlsoIn: toggleIn(prefs.searchAlsoIn, field, on) })}
                  />
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Order and hide shelf chips from Manage shelves in the library.
              </p>
            </Section>

            <Section title="Reading statuses" id="statuses">
              <StatusSettings prefs={prefs} update={update} />
            </Section>

            <Section title="Book fields" id="fields">
              <FieldSettings prefs={prefs} update={update} />
            </Section>

            <Section title="Moods" id="moods">
              <MoodSettings prefs={prefs} update={update} />
            </Section>

            {savedViews.length > 0 && (
              <SavedViewsList views={views} onReorder={(ids) => update({ savedViewOrder: ids })} />
            )}

            <Section title="Pick for me" id="pick-for-me">
              <Toggle
                label="Only books I have"
                checked={prefs.pickOnlyHave}
                onChange={(c) => update({ pickOnlyHave: c })}
              />
              <Toggle
                label="Only the next book in a series"
                checked={prefs.pickNextInSeries}
                onChange={(c) => update({ pickNextInSeries: c })}
              />
              <p className="text-xs text-muted-foreground">
                Borrowed books count as books you have. Wishlist, given-away and
                lent-out books don’t. A Want to Read book in a series is skipped
                while an earlier one is still unread.
              </p>
            </Section>

            <Section title="Lending" id="lending">
              <Choice
                label="Lend books for"
                hint="Fills in the date a lent book is due back, also when a friend asked to borrow it."
                value={prefs.loanPeriod}
                options={[
                  { value: "none", label: "No set time" },
                  { value: "14", label: "2 weeks" },
                  { value: "30", label: "A month" },
                  { value: "60", label: "2 months" },
                  { value: "90", label: "3 months" },
                ]}
                onChange={(v) => update({ loanPeriod: v })}
              />
              <Toggle
                label="Remind me when a lent book is overdue"
                checked={prefs.overdueReminder}
                onChange={(c) => update({ overdueReminder: c })}
              />
              <p className="text-xs text-muted-foreground">
                The reminder shows on the Library and Now reading pages.
              </p>
            </Section>
          </GroupCard>
        </>
      ),
    },
    {
      id: "pages",
      label: "Pages",
      hint: "Start page, top bar, book page, Stats and the room",
      icon: PanelsTopLeft,
      content: (
        <>
          <GroupCard title="Pages" description="Where MyReads opens, the top bar, and what a book’s page, Stats and the reading room show.">
            <Section title="Pages and navigation" id="navigation">
              <Choice
                label="Start page"
                hint="Where the app opens, and where the logo goes."
                value={prefs.startPage}
                options={[
                  { value: "library", label: "Library" },
                  { value: "stats", label: "Stats" },
                  { value: "add", label: "Add book" },
                  { value: "reading", label: "Now reading" },
                ]}
                onChange={(v) => update({ startPage: v })}
              />
              {savedViews.length > 0 && (
                <Choice
                  label="Library opens on"
                  value={
                    savedViews.some((v) => v.id === prefs.defaultViewId) ? prefs.defaultViewId : "none"
                  }
                  options={[
                    { value: "none", label: "The whole library" },
                    ...views.map((v) => ({ value: v.id, label: `Saved view: ${v.name}` })),
                  ]}
                  onChange={(v) => update({ defaultViewId: v === "none" ? "" : v })}
                />
              )}
              <OrderList
                heading="Top bar links, in order"
                order={prefs.navOrder}
                labels={NAV_ITEM_LABELS}
                shown={(item) => inBar.has(item)}
                locked={(item) =>
                  // The reading room has its own section, below: turning it off
                  // is what takes Room out of the bar.
                  item === "room"
                    ? "Comes and goes with the reading room, below"
                    : isHideableNav(item) || isOptionalNav(item)
                      ? undefined
                      : "Always in the top bar"
                }
                onShow={(item, shown) => {
                  if (isOptionalNav(item)) {
                    update({ shownNav: toggleIn(prefs.shownNav, item, shown) });
                  } else if (isHideableNav(item)) {
                    update({ hiddenNav: toggleIn(prefs.hiddenNav, item, !shown) });
                  }
                }}
                onReorder={(navOrder) => update({ navOrder })}
              >
                <p className="text-xs text-muted-foreground">
                  Library, Add book and Stats always show, and Room shows while the
                  reading room is on. Phones show the same links, in the same order.
                </p>
                {prefs.hiddenNav.includes("quotes") && !prefs.hiddenBookPageCards.includes("quotes") && (
                  <p className="text-xs text-muted-foreground">
                    The Notes &amp; quotes card still shows on book pages. You can hide it under Book page below.
                  </p>
                )}
              </OrderList>
              <div className="grid gap-1">
                <Toggle
                  label="Keyboard shortcuts"
                  checked={prefs.keyboardShortcuts}
                  onChange={(keyboardShortcuts) => update({ keyboardShortcuts })}
                />
                <p className="pl-6 text-xs text-muted-foreground">
                  On a computer: <kbd className="font-mono">/</kbd> searches the library,{" "}
                  <kbd className="font-mono">g</kbd> and a letter goes to a page.{" "}
                  <ShortcutsDialog
                    links={[...inBar]}
                    trigger={
                      <button type="button" className="underline underline-offset-2 hover:text-foreground">
                        See them all, or change their keys
                      </button>
                    }
                  />
                </p>
              </div>
            </Section>

            <Section title="Now reading page" id="home-page">
              <OrderList
                heading="Cards, in order"
                order={prefs.homeCards}
                labels={HOME_CARD_LABELS}
                shown={(card) => !prefs.hiddenHomeCards.includes(card)}
                onShow={(card, shown) => update({ hiddenHomeCards: toggleIn(prefs.hiddenHomeCards, card, !shown) })}
                onReorder={(homeCards) => update({ homeCards })}
                extra={(card) => (
                  <SizeMenu
                    label={HOME_CARD_LABELS[card]}
                    sizes={{
                      options: HOME_SIZE_OPTIONS,
                      chosen: prefs.homeCardSizes,
                      fallback: "full",
                    }}
                    value={prefs.homeCardSizes[card] ?? "full"}
                    onChange={(size) => {
                      const next = { ...prefs.homeCardSizes };
                      if (size === "full") delete next[card];
                      else next[card] = size as (typeof next)[typeof card];
                      update({ homeCardSizes: next });
                    }}
                  />
                )}
              >
                <p className="text-xs text-muted-foreground">
                  The bar sets how wide a card is on a computer; a phone shows them one under another. Or
                  arrange them on the Now reading page itself, with its Arrange button. To open MyReads on
                  it, pick Now reading as the start page above.
                </p>
              </OrderList>
            </Section>

            <Section title="Book page" id="book-page">
              <BookPageCardList prefs={prefs} update={update} />
              <Choice
                label="Long descriptions"
                value={prefs.bookDescription}
                options={[
                  { value: "full", label: "In full" },
                  { value: "clamp", label: "First 4 lines, with More" },
                ]}
                onChange={(v) => update({ bookDescription: v })}
              />
              <Choice
                label="Shelves card"
                hint="What the Shelves card lists on a book."
                value={prefs.shelvesCard}
                options={[
                  { value: "all", label: "Every shelf" },
                  { value: "mine", label: "Only this book’s shelves, plus Add" },
                ]}
                onChange={(v) => update({ shelvesCard: v })}
              />
              <FindLinksEditor prefs={prefs} update={update} />
            </Section>

            <Section title="Stats page" id="stats-page">
              <OrderList
                heading="Cards, in order"
                order={prefs.statsOrder}
                labels={STATS_CARD_LABELS}
                shown={(card) => !prefs.hiddenStats.includes(card)}
                onShow={(card, shown) => update({ hiddenStats: toggleIn(prefs.hiddenStats, card, !shown) })}
                onReorder={(statsOrder) => update({ statsOrder })}
              >
                <p className="text-xs text-muted-foreground">
                  Or arrange them on the Stats page itself: its Arrange button lets you drag them about.
                </p>
              </OrderList>
              <Choice
                label="Calendar shading"
                hint="Pages a day for each shade of the reading calendar. Its Time view goes by minutes instead (15, 30 and 60 on Standard)."
                value={prefs.heatmapScale}
                options={[
                  { value: "standard", label: "Standard (20, 50, 100 pages)" },
                  { value: "gentle", label: "Gentle (10, 25, 50 pages)" },
                  { value: "heavy", label: "Heavy (50, 100, 200 pages)" },
                  { value: "auto", label: "Based on my usual day" },
                ]}
                onChange={(v) => update({ heatmapScale: v })}
              />
              <Choice
                label="Big numbers"
                hint="The big numbers write themselves in as they come into view, like ink from a pen. Not when animations are off."
                value={prefs.inkStats}
                options={[
                  { value: "on", label: "Written in ink" },
                  { value: "off", label: "Simply there" },
                ]}
                onChange={(v) => update({ inkStats: v })}
              />
              <Choice
                label="Stats open on"
                hint="The buttons on the Stats page switch it any time."
                value={prefs.statsPeriod}
                options={STATS_PERIODS.map((p) => ({ value: p, label: PERIOD_LABELS[p] }))}
                onChange={(v) => update({ statsPeriod: v })}
              />
              <Choice
                label="Genres and Formats count"
                value={prefs.statsBreakdown}
                options={[
                  { value: "library", label: "Every book in the library" },
                  { value: "period", label: "Books I read in the period" },
                ]}
                onChange={(v) => update({ statsBreakdown: v })}
              />
              {/* Linked from the goal card's "Change what counts". */}
              <div
                id="what-counts"
                role="group"
                aria-labelledby="what-counts-heading"
                className="grid grid-cols-1 scroll-mt-20 gap-3"
              >
                <div>
                  <p id="what-counts-heading" className="text-sm font-medium">
                    What counts
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Used by the stats cards, your reading goal and the year in review.
                  </p>
                </div>
                <Choice
                  label="Pages read means"
                  hint="Books you finish without logging still add their page count."
                  value={prefs.statsPagesRead}
                  options={[
                    { value: "finished", label: "Whole books when I finish" },
                    { value: "logged", label: "Pages I logged" },
                  ]}
                  onChange={(v) => update({ statsPagesRead: v })}
                />
                <Choice
                  label="Books I stop reading"
                  value={prefs.statsStoppedBooks}
                  options={[
                    { value: "none", label: "Don’t count" },
                    { value: "pages", label: "Count the pages I read" },
                    { value: "book", label: "Count as a book" },
                  ]}
                  onChange={(v) => update({ statsStoppedBooks: v })}
                />
                <Choice
                  label="Audiobooks"
                  value={prefs.statsAudiobooks}
                  options={[
                    { value: "full", label: "Count fully" },
                    { value: "books", label: "Books, not pages" },
                    { value: "out", label: "Leave out" },
                  ]}
                  onChange={(v) => update({ statsAudiobooks: v })}
                />
              </div>
            </Section>

            <Section title="Reading room" id="reading-room">
              <div className="grid gap-1">
                <Toggle
                  label="The reading room"
                  checked={!prefs.hiddenNav.includes("room")}
                  onChange={(on) => update({ hiddenNav: toggleIn(prefs.hiddenNav, "room", !on) })}
                />
                <p className="pl-6 text-xs text-muted-foreground">
                  Your books as a pixel-art house, with an avatar who lives there. Turned off, the Room tab goes away.
                </p>
              </div>
              {!prefs.hiddenNav.includes("room") && (
                <Toggle
                  label="Show my avatar in the room"
                  checked={prefs.avatarShown}
                  onChange={(avatarShown) => update({ avatarShown })}
                />
              )}
              {!prefs.hiddenNav.includes("room") && (
                <div className="grid gap-1">
                  <Toggle
                    label="Light a candle while the reading timer runs"
                    checked={prefs.roomCandle}
                    onChange={(roomCandle) => update({ roomCandle })}
                  />
                  <p className="pl-6 text-xs text-muted-foreground">
                    It stands on the table by the armchair and burns down as you read: over your daily goal when
                    that’s in minutes, otherwise over an hour. Pausing the timer snuffs it out.
                  </p>
                </div>
              )}
            </Section>
          </GroupCard>
        </>
      ),
    },
    {
      id: "dates",
      label: "Dates and sorting",
      hint: "Formats, time zone and alphabet",
      icon: CalendarDays,
      content: (
        <>
          <GroupCard title="Dates and sorting" description="How dates and numbers are written, the time zone your days are counted in, and how titles and names sort.">
            <Section title="Dates and numbers" id="dates-and-numbers">
              <Choice
                label="Dates"
                value={prefs.dateFormat}
                options={DATE_FORMATS.map((f) => ({ value: f, label: formatDayKey("2024-05-12", f) }))}
                onChange={(v) => update({ dateFormat: v })}
              />
              <Choice
                label="Numbers"
                value={prefs.numberFormat}
                options={NUMBER_FORMATS.map((f) => ({
                  value: f,
                  label: formatNumber(12345, { numberFormat: f }),
                }))}
                onChange={(v) => update({ numberFormat: v })}
              />
              <Choice
                label="Weeks start on"
                value={prefs.weekStart}
                options={[
                  { value: "monday", label: "Monday" },
                  { value: "sunday", label: "Sunday" },
                ]}
                onChange={(v) => update({ weekStart: v })}
              />
              <Choice
                label="Time zone"
                hint="Decides which day your reading counts on."
                value={zone}
                options={zoneOptions.map((z) => ({ value: z, label: z.replace(/_/g, " ") }))}
                onChange={(v) => update({ timeZone: v })}
              />
            </Section>

            <Section title="Sorting" id="sorting">
              <Toggle
                label="Ignore “The”, “A” and “An” when sorting titles"
                checked={prefs.ignoreArticles}
                onChange={(c) => update({ ignoreArticles: c })}
              />
              <Choice
                label="Authors"
                value={prefs.authorOrder}
                options={[
                  { value: "surname", label: "By surname (Le Guin under L)" },
                  { value: "as-written", label: "As written (Ursula under U)" },
                ]}
                onChange={(v) => update({ authorOrder: v })}
              />
              <Choice
                label="Alphabet"
                hint="Where letters like Æ, Ø, Å and Ö sort."
                value={prefs.sortAlphabet}
                options={[
                  { value: "en", label: "English" },
                  { value: "nb", label: "Norwegian (Æ, Ø, Å after Z)" },
                  { value: "da", label: "Danish (Æ, Ø, Å after Z)" },
                  { value: "sv", label: "Swedish (Å, Ä, Ö after Z)" },
                  { value: "de", label: "German (Ä with A, Ö with O)" },
                ]}
                onChange={(v) => update({ sortAlphabet: v })}
              />
            </Section>
          </GroupCard>
        </>
      ),
    },
    {
      id: "account",
      label: "Account",
      hint: "Password, passkeys, API keys, backups",
      icon: UserRound,
      content: account,
    },
  ];

  return (
    <SettingsShell
      groups={groups}
      status={
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {status === "saving"
            ? "Saving…"
            : status === "saved"
              ? "Saved."
              : status === "error"
                ? "Couldn’t save that change. Try again."
                : "Changes save as you make them."}
        </p>
      }
    />
  );
}

/** Saved library views: rename, reorder (the chips above the library
 *  follow this order) or delete. Views are saved from the library's filter
 *  bar. */
function SavedViewsList({
  views,
  onReorder,
}: {
  /** In the reader's order. */
  views: { id: string; name: string }[];
  /** Saves a new order, through the form's own save and status line. */
  onReorder: (ids: string[]) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [error, setError] = useState<string | null>(null);
  // A deleted view leaves the list at once, so focus can go to the next.
  const [gone, setGone] = useState<string[]>([]);
  const listRef = useRef<HTMLUListElement>(null);

  const rows = views.filter((v) => !gone.includes(v.id));

  /** Focus the first of `selectors` that is there and enabled, once React
   *  has redrawn the list: a moved or removed row takes the focus with it
   *  otherwise. */
  function focusSoon(...selectors: string[]) {
    requestAnimationFrame(() => {
      for (const selector of selectors) {
        const el = listRef.current?.querySelector<HTMLButtonElement>(selector);
        if (el && !el.disabled) {
          el.focus();
          return;
        }
      }
    });
  }

  function cancel(id: string) {
    setEditing(null);
    setError(null);
    focusSoon(`[data-rename="${id}"]`);
  }

  function submitRename(view: { id: string; name: string }) {
    const to = newName.trim();
    if (!to || to === view.name) {
      cancel(view.id);
      return;
    }
    startTransition(async () => {
      const res = await saved(renameView(view.id, to));
      if (res.error) {
        setError(res.error);
        return;
      }
      cancel(view.id);
      router.refresh();
    });
  }

  function move(view: { id: string }, by: -1 | 1) {
    onReorder(
      moveId(
        rows.map((v) => v.id),
        view.id,
        by,
      ),
    );
    focusSoon(`[data-move="${view.id}:${by}"]`, `[data-move="${view.id}:${-by}"]`);
  }

  function remove(view: { id: string }) {
    const i = rows.findIndex((v) => v.id === view.id);
    const neighbour = rows[i + 1] ?? rows[i - 1];
    startTransition(async () => {
      const failed = await saveError(deleteView(view.id));
      if (failed) return setError(failed);
      setGone((g) => [...g, view.id]);
      if (neighbour) focusSoon(`[data-rename="${neighbour.id}"]`);
      router.refresh();
    });
  }

  return (
    <Section title="Saved views">
      <ul ref={listRef} className="grid gap-1">
        {rows.map((v, i) => (
          <li key={v.id} className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            {editing === v.id ? (
              <form
                className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  submitRename(v);
                }}
              >
                <Input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onFocus={(e) => e.currentTarget.select()}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.preventDefault();
                      cancel(v.id);
                    }
                  }}
                  maxLength={SAVED_VIEW_NAME_MAX}
                  autoFocus
                  aria-label={`New name for “${v.name}”`}
                  className="h-8 min-w-0 flex-1 basis-40"
                />
                <span className="flex gap-1">
                  <Button type="submit" size="sm" disabled={pending}>
                    Save
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => cancel(v.id)}>
                    Cancel
                  </Button>
                </span>
              </form>
            ) : (
              <>
                <span className="min-w-0 flex-1 truncate">{v.name}</span>
                <span className="flex shrink-0 gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    data-rename={v.id}
                    title="Rename"
                    aria-label={`Rename “${v.name}”`}
                    onClick={() => {
                      setEditing(v.id);
                      setNewName(v.name);
                      setError(null);
                    }}
                  >
                    <Pencil data-slot="icon" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    data-move={`${v.id}:-1`}
                    title="Move up"
                    aria-label={`Move “${v.name}” up`}
                    disabled={i === 0}
                    onClick={() => move(v, -1)}
                  >
                    <ArrowUp data-slot="icon" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    data-move={`${v.id}:1`}
                    title="Move down"
                    aria-label={`Move “${v.name}” down`}
                    disabled={i === rows.length - 1}
                    onClick={() => move(v, 1)}
                  >
                    <ArrowDown data-slot="icon" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    title={`Delete “${v.name}”`}
                    aria-label={`Delete “${v.name}”`}
                    disabled={pending}
                    onClick={() => remove(v)}
                  >
                    <Trash2 data-slot="icon" />
                  </Button>
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
      <p aria-live="polite" className="text-sm text-destructive">
        {error}
      </p>
    </Section>
  );
}
