import { BookFormat, BookOwnership, ReadingStatus } from "@/lib/enums";
import { pickFont } from "@/lib/fonts";
import {
  EXTRAS,
  MOVABLE,
  ROOMS,
  STOWABLE,
  type Extra,
  type Placement,
  type RoomKind,
  type Stowable,
} from "@/lib/room";
import {
  ROOM_CEILINGS,
  ROOM_CHAIRS,
  ROOM_CLIMBERS,
  ROOM_FIREPLACES,
  ROOM_LAMPS,
  ROOM_BOOKCASES,
  ROOM_ORNAMENTS,
  ROOM_RUGS,
  ROOM_GARDEN,
  ROOM_SEASONS,
  ROOM_HOLIDAYS,
  ROOM_WINDOWS,
  ROOM_PICTURES,
  ROOM_FABRICS,
  ROOM_FLOORS,
  ROOM_HANGINGS,
  ROOM_PAPERS,
  ROOM_STYLES,
  ROOM_WALLS,
  ROOM_WOODS,
  type RoomCeiling,
  type RoomChair,
  type RoomClimber,
  type RoomFireplace,
  type RoomLamp,
  type RoomBookcase,
  type RoomOrnaments,
  type RoomRug,
  type RoomGarden,
  type RoomSeason,
  type RoomHoliday,
  type RoomWindow,
  type RoomPictures,
  type RoomFabric,
  type RoomFloor,
  type RoomHanging,
  type RoomOwn,
  type RoomPaper,
  type RoomStyle,
  type RoomWalls,
  type RoomWood,
} from "@/lib/room-styles";
import { DEFAULT_AVATAR, parseAvatar, parseSavedLooks, type AvatarLook } from "@/lib/avatar";
import { parseCatCoat, parseDogCoat, parsePet, type CatCoat, type DogCoat, type Pet } from "@/lib/pets";
import { parseOwnCss } from "@/lib/own-css";
import { parseBookplateName } from "@/lib/bookplate";
import { tidyLanguage } from "@/lib/languages";
import { parseBingoCards } from "@/lib/bingo";
import { REMINDER_TIMES, parseReminderDays } from "@/lib/reminders";
import { parseEmailAddress } from "@/lib/email-address";
import { SOUND_EVENTS, SOUND_SETTINGS, SOUND_VOLUMES, type SoundEvent, type SoundSetting, type SoundVolume } from "@/lib/sounds";
import { WEATHER_SETTINGS, parseWeatherPlace, type WeatherPlace, type WeatherSetting } from "@/lib/weather";
import { THEMES, parsePartThemes, parseThemeSetting, serializeThemeSetting, type PartThemes } from "@/lib/themes";
import { ownThemeRefs, parseOwnThemes, type OwnTheme, type OwnThemeRef } from "@/lib/own-themes";
import { LOOK_ID, LOOK_KEYS, MAX_LOOKS, cleanLookName, type LookPrefs, type SavedLook } from "@/lib/looks";
import { parseCustomStatuses, parseStatusNames, type CustomStatus, type StatusNames } from "@/lib/statuses";
import { parseBookFields, type BookField } from "@/lib/book-fields";
import { parseCustomMoods, parseHiddenMoods, type CustomMood } from "@/lib/moods";
import { parseTidySkips } from "@/lib/tidy";
import { parseShortcutKeys, type ShortcutKeys } from "@/lib/shortcut-keys";

/**
 * Per-account preferences — everything on the Account page's Preferences
 * card. Stored as one JSON value on User.preferences and read back through
 * parsePreferences, which fills in a default for anything missing or
 * invalid. That makes adding a setting a change to this file only: old rows
 * simply don't have the new key yet and get its default.
 *
 * The value lists here are the source of truth for the Preferences form's
 * options and for the save action's validation.
 */

export const DATE_FORMATS = [
  "d-mmm-y", // 12 May 2024
  "mmm-d-y", // May 12, 2024
  "dd.mm.y", // 12.05.2024
  "dd/mm/y", // 12/05/2024
  "mm/dd/y", // 05/12/2024
  "iso", // 2024-05-12
] as const;

export const NUMBER_FORMATS = [
  "comma", // 1,234
  "space", // 1 234
  "period", // 1.234
] as const;

export const WEEK_STARTS = ["monday", "sunday"] as const;

/** Alphabets the library can sort by. Each is a locale for Intl.Collator,
 *  which decides where letters like Æ, Ø, Å, Ä and Ö go. */
export const SORT_ALPHABETS = ["en", "nb", "da", "sv", "de"] as const;

export const AUTHOR_ORDERS = ["surname", "as-written"] as const;

/** Book catalogues, as named in lib/metadata/index.ts. */
export const CATALOGUES = ["openlibrary", "google", "nb"] as const;

export const RATING_STYLES = ["half", "whole", "ten", "off"] as const;

export const TEXT_SIZES = ["normal", "large", "larger"] as const;

/** Plain long text, or set like a printed book (globals.css, "Book
 *  typography"): a drop cap and an end ornament on a book's description,
 *  and quotes hung on a large quote mark. Illuminated is the same with the
 *  drop cap painted like a manuscript's initial, in gold on colour
 *  (globals.css "Illuminated capitals"). */
export const TYPOGRAPHY_STYLES = ["plain", "bookish", "illuminated"] as const;

/** How the reader's own words look (globals.css "Pencil and paper"): their
 *  reviews, notes, the notes on a read and why a quote stuck, and the boxes
 *  they write them in. Printed like everything else, or in handwriting, in
 *  a soft graphite pencil or a blue-black fountain-pen ink. Quotes and
 *  descriptions, which are someone else's words, stay printed. */
export const OWN_WORDS = ["printed", "pencil", "ink"] as const;

/** Whether the boxes for writing a review, a note or a quote are ruled
 *  with faint lines, like a notebook's page, or plain (globals.css "Pencil
 *  and paper"). */
export const WRITING_PAPERS = ["lined", "plain"] as const;


/** Animations on or off. Off is also forced whenever the device asks for
 *  reduced motion, whatever this says (see globals.css and lib/motion.ts). */
export const MOTIONS = ["on", "off"] as const;

/** What moving between the app's sections looks like (lib/page-turn.ts):
 *  the page turns like a book's, or the old page crossfades into the new
 *  one. Only while animations are allowed. */
export const PAGE_CHANGES = ["turn", "fade"] as const;

/** Whether a tab that changes what a page shows (the library's status tabs
 *  and shelves, the Stats periods, Add book's two ways) crossfades into its
 *  new look (lib/page-turn.ts crossfadeTo), or switches straight away. Only
 *  while animations are allowed. */
export const TAB_CHANGES = ["fade", "off"] as const;

/** What happens on screen when you finish a book or reach a goal
 *  (lib/celebrate.ts): a burst of confetti, fireworks, gold sparkles,
 *  petals falling, or nothing. Only while animations are allowed. */
export const CELEBRATIONS = ["confetti", "fireworks", "sparkles", "petals", "off"] as const;

/** What a book without a cover image shows: a drawn cover with its title,
 *  the same cover bound in cloth with its title in gilt (globals.css
 *  "Clothbound covers"), half-bound in leather with marbled paper boards
 *  and a printed label (globals.css "Marbled boards"), or the plain grey
 *  box. */
export const COVER_ARTS = ["drawn", "cloth", "marbled", "plain"] as const;

/** Accent colours that can replace a theme's own: buttons, links, focus
 *  rings and progress bars. "theme" keeps the theme's accent. Each has a
 *  deeper shade for light themes and a lighter one for dark themes
 *  (globals.css). "season" changes with the time of year, and "book"
 *  takes its hue from the cover of the book being read (lib/book-accent.ts),
 *  falling back to the season's. */
export const ACCENTS = [
  "theme",
  "season",
  "book",
  "own",
  "rose",
  "orange",
  "amber",
  "emerald",
  "teal",
  "sky",
  "indigo",
  "violet",
  "fuchsia",
] as const;

/** How round corners are, through the --radius token every radius in the
 *  app derives from. */
export const CORNERS = ["square", "rounded", "round"] as const;

/** How cards sit on the page: a hairline outline (the original look), a
 *  soft shadow, or frosted glass that lets the background show through. */
export const CARD_STYLES = ["flat", "raised", "frosted"] as const;

/** Behind the top of a book's page: a soft wash of its cover's colours, or
 *  nothing. */
export const BOOK_BACKDROPS = ["cover", "colours", "plain"] as const;

/** A texture behind the pages (globals.css draws each one). Rain, snow,
 *  stars, aurora and ripples move gently (components/background-scene.tsx);
 *  sky follows the time of day (lib/sky.ts). */
export const BACKGROUNDS = [
  "plain",
  "grain",
  "dots",
  "lines",
  "grid",
  "linen",
  "books",
  "waves",
  "glow",
  "contours",
  "stars",
  "leaves",
  "scallops",
  "parquet",
  "aurora",
  "trellis",
  "quatrefoil",
  "asanoha",
  "terrazzo",
  "marble",
  "leather",
  "ricepaper",
  "letterpress",
  "rain",
  "ripples",
  "snow",
  "sky",
  "photo",
] as const;

/** A photo of the reader's own behind the pages (Background "photo"): an
 *  image uploaded through /api/covers/upload, softened by a blur and a veil
 *  of the theme's page colour so text on the page stays readable. */
export interface Wallpaper {
  /** "/api/covers/upload-<uuid>.<ext>", or "" for none yet. */
  url: string;
  /** Blur in px, 0-24. */
  blur: number;
  /** How much more of the page colour lies over it, 0-90 %, on top of the
   *  veil its tones need for text to read well (lib/own-look-style.ts). */
  dim: number;
  /** Which part of the photo shows when it's cropped to the window. */
  position: WallpaperPosition;
  /** The photo's darkest and lightest tones, 0-255 (measured when it's
   *  chosen; a photo not measured counts as black and white at once). */
  low: number;
  high: number;
}
export const WALLPAPER_POSITIONS = ["top", "center", "bottom"] as const;
export type WallpaperPosition = (typeof WALLPAPER_POSITIONS)[number];
export const WALLPAPER_URL = /^\/api\/covers\/upload-[0-9a-f-]{36}\.(?:jpg|png|gif|webp)$/;
export const DEFAULT_WALLPAPER: Wallpaper = { url: "", blur: 6, dim: 20, position: "center", low: 0, high: 255 };

function parseWallpaper(raw: unknown): Wallpaper {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ...DEFAULT_WALLPAPER };
  const o = raw as Record<string, unknown>;
  const num = (v: unknown, min: number, max: number, d: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : d;
  return {
    url: typeof o.url === "string" && WALLPAPER_URL.test(o.url) ? o.url : "",
    blur: num(o.blur, 0, 24, DEFAULT_WALLPAPER.blur),
    dim: num(o.dim, 0, 90, DEFAULT_WALLPAPER.dim),
    position: WALLPAPER_POSITIONS.includes(o.position as WallpaperPosition)
      ? (o.position as WallpaperPosition)
      : DEFAULT_WALLPAPER.position,
    low: num(o.low, 0, 255, DEFAULT_WALLPAPER.low),
    high: num(o.high, 0, 255, DEFAULT_WALLPAPER.high),
  };
}

/** Whether the moving backgrounds move, or stay still while the rest of
 *  the app's animations play. */
export const BACKGROUND_MOTIONS = ["moving", "still"] as const;

/** Whether covers in the library and a book's own cover tilt toward the
 *  pointer and catch the light (components/cover-tilt.tsx). Only with a
 *  mouse or trackpad, and never when animations are off. */
export const COVER_TILTS = ["on", "off"] as const;

/** How a book being read shows how far along it is on its cover: a satin
 *  bookmark ribbon hanging from the top of the cover down to where the
 *  reader is, in one of four colours, or the plain bar under the cover it
 *  replaced (components/book-card.tsx, globals.css "Bookmark ribbons"). */
export const PROGRESS_RIBBONS = ["crimson", "navy", "green", "gold", "bar"] as const;

/** Whether books show how they've been treated (lib/shelf-wear.ts): dust on
 *  ones untouched for a year or more, wear on well-read favourites. */
export const SHELF_WEARS = ["on", "off"] as const;

/** Whether a book the reader stopped reading has its top corner folded down,
 *  to keep the place for another go (components/book-card.tsx DogEar,
 *  globals.css "Dog-ears"). */
export const DOG_EARS = ["on", "off"] as const;

/** What the bookcases are made of: the Shelf and Spines views' shelves and
 *  a Year in review's shelf (globals.css "Wooden bookcases"). In the
 *  theme's own colours, or in a wood whatever the theme: oak, walnut or
 *  mahogany with its grain, or wood painted white. */
export const SHELF_WOODS = ["theme", "oak", "walnut", "mahogany", "white"] as const;

/** Covers in their full colours, or softened so a full shelf is calm to
 *  look at, coming back to full colour under the pointer and on the book's
 *  own page (globals.css "Softened covers"). */
export const COVER_TONES = ["full", "soft"] as const;

/** Whether a book rated five stars has gilded edges, its top and fore-edge
 *  in gold leaf like a fine edition's (components/book-card.tsx,
 *  globals.css "Gilt edges"). */
export const GILT_EDGES = ["on", "off"] as const;

/** How rating stars are filled: the app's plain amber, or gold leaf with a
 *  darker gold edge, which catches the light when you rate a book
 *  (components/stars.tsx, globals.css "Gilt stars"). */
export const STAR_FINISHES = ["plain", "gilt"] as const;

/** Whether a book you own has a bookplate on its page, under the cover:
 *  "Ex libris", your name and its number in your library
 *  (components/bookplate.tsx, globals.css "Bookplates"). */
export const BOOKPLATES = ["on", "off"] as const;

/** The wax a finished book's seal is pressed in, on its reading card, with
 *  the year it was finished, or no seal (components/wax-seal.tsx,
 *  globals.css "Wax seals"). */
export const WAX_SEALS = ["red", "green", "blue", "black", "gold", "off"] as const;

/** The rules between sections (globals.css "Fine dividers"): a hairline
 *  that fades at its ends round a small lozenge, or the plain full line. */
export const DIVIDERS = ["ornament", "plain"] as const;

/** Rows that scroll sideways (a series' books, More like this, Up next's
 *  covers, the reading calendar on a phone): they fade out at an end where
 *  there is more to scroll to, or stop at a hard edge that cuts a cover in
 *  two (globals.css "Soft row edges"). */
export const ROW_EDGES = ["fade", "cut"] as const;

/** How book pages and Stats are spaced (globals.css "Calm spacing"): calm,
 *  with more room between the cards and a steady rhythm down the page, or
 *  compact, as they were. */
export const SPACINGS = ["calm", "compact"] as const;

/** Whether covers sit on a thin, soft shadow that deepens as one you can
 *  open lifts under the pointer (globals.css "Cover shadows"), or lie flat
 *  on the page as they used to. */
export const COVER_SHADOWS = ["soft", "off"] as const;

/** Whether the big numbers on Stats write themselves in, like ink from a pen,
 *  as they come into view (components/ink-stats.tsx, globals.css "Ink
 *  stats"), or simply show. Only while animations are allowed. */
export const INK_STATS = ["on", "off"] as const;

/** Whether a book being read fills with its colour in the Spines view as far
 *  up as the reader has got, rising to it as the shelf opens
 *  (components/book-spine.tsx, globals.css "Spines"), or keeps its colour
 *  all the way up with just the bookmark. */
export const SPINE_FILLS = ["on", "off"] as const;

/** Whether finishing a book also sends a few loose pages fluttering down
 *  from it, as well as the celebration (lib/celebrate.ts). Only while
 *  animations are allowed. */
export const FINISH_PAGES = ["on", "off"] as const;

/** How Up next shows on Now reading: as a wobbly pile of books lying spine
 *  out, the reader's list on one pile and the suggestions on another,
 *  which restacks when the list is put in another order
 *  (components/up-next-pile.tsx), or as a row of covers. */
export const UP_NEXT_LOOKS = ["pile", "covers"] as const;

/** Whether the scenes behind the pages and the reading room take the light
 *  of the time of day where the reader is: warm at dawn and dusk, dim at
 *  night (lib/daylight.ts, components/daylight.tsx), or keep to daylight. */
export const TIME_OF_DAY_LIGHTS = ["on", "off"] as const;

/** What a cover does when tapped: swing open like a book as its page loads (lib/book-opening.ts), or fly across to its place on the page (lib/cover-flight.ts). */
export const BOOK_OPENINGS = ["open", "fly"] as const;

/** Whether library cards (and quotes) that stay on the page glide to their
 *  new places when it's sorted, filtered or shuffled (lib/glide.ts), or
 *  jump straight there. Only while animations are allowed. */
export const CARD_GLIDES = ["on", "off"] as const;

/** Whether page counts, percentages and the daily goal's count roll to
 *  their new numbers like a counter's wheels when you log pages, with the
 *  progress bar sliding along (components/rolling-number.tsx), or change
 *  straight away. Only while animations are allowed. */
export const ROLLING_NUMBERS = ["on", "off"] as const;

/** What marks a running reading timer (components/hourglass.tsx): a small
 *  hourglass whose sand runs down and that turns over each quarter hour,
 *  or the dot that breathes. */
export const TIMER_LOOKS = ["hourglass", "dot"] as const;

/** Colour steps for the reading calendar (see lib/heatmap.ts). */
export const HEATMAP_SCALES = ["standard", "gentle", "heavy", "auto"] as const;

export const START_PAGES = ["library", "stats", "add", "reading"] as const;

/** Every top-bar link, in the bar's own order. The reader can put them in
 *  another (Preferences › Pages and navigation); lib/nav.ts has where each
 *  one goes. */
export const NAV_ITEMS = [
  "library",
  "reading",
  "add",
  "check",
  "quotes",
  "stats",
  "room",
  "series",
  "authors",
] as const;

export const NAV_ITEM_LABELS: Record<(typeof NAV_ITEMS)[number], string> = {
  library: "Library",
  reading: "Now reading",
  add: "Add book",
  check: "Check (“Do I own this?”)",
  quotes: "Quotes",
  stats: "Stats",
  room: "Reading room",
  series: "Series",
  authors: "Authors",
};

/** Top-bar links that can be hidden. Library, Add book and Stats are always
 *  shown. */
export const HIDEABLE_NAV = ["reading", "check", "quotes", "room"] as const;

/** Top-bar links that stay out of the bar until they're turned on, so the
 *  bar is what it always was for anyone who never does. */
export const OPTIONAL_NAV = ["series", "authors"] as const;

/** Cards on the stats page that can be hidden. */
export const HIDEABLE_STATS = [
  "goal",
  "challenges",
  "bingo",
  "heatmap",
  "versus",
  "habits",
  "pile",
  "ratings",
  "perYear",
  "tags",
  "moods",
  "languages",
  "recommendations",
  "formats",
  "stopped",
  "quote",
] as const;

/** The Stats page's cards by name, for Account and for arranging them on
 *  the page. */
export const STATS_CARD_LABELS: Record<(typeof HIDEABLE_STATS)[number], string> = {
  goal: "Reading goal",
  challenges: "Challenges",
  bingo: "Reading bingo",
  heatmap: "Reading days calendar",
  versus: "This year against last",
  habits: "Reading habits",
  pile: "Your to-read pile",
  ratings: "Ratings",
  perYear: "Books read per year",
  tags: "Genres & tags",
  moods: "Moods",
  languages: "Languages",
  recommendations: "Recommendations",
  formats: "Formats",
  stopped: "Why you stopped",
  quote: "From your quotes",
};

/** What "Copy subjects from the catalogue as tags" does: nothing, only the
 *  subjects that match a tag already in the library, or every subject. */
export const IMPORT_TAGS_MODES = ["off", "known", "all"] as const;

/** The finish date a book added as Read gets when none is picked. */
export const ADDED_AS_READ_FINISHED = ["today", "undated"] as const;

/** Where the add form goes after saving a book. */
export const AFTER_ADD = ["open", "another", "library"] as const;

/** The two quick-log buttons on a book being read: +10 and +25 pages, +5
 *  and +10 pages, or +5% of the book. */
export const QUICK_LOG_STEPS = ["10-25", "5-10", "5pct"] as const;

/** How progress is entered and shown for an ebook. Positions are still
 *  stored as pages either way (see lib/progress-units.ts). */
export const EBOOK_UNITS = ["page", "percent"] as const;

/** Same for an audiobook, which can also go by time listened. */
export const AUDIOBOOK_UNITS = ["page", "percent", "time"] as const;

/** Where the "pages a day" pace comes from: the whole current read, or only
 *  the last 7 or 14 days. */
export const PACE_FROM = ["read", "7d", "14d"] as const;

/** A daily reading goal: none, a number of pages, or minutes of reading
 *  (from the reading timer, or time typed in). */
export const DAILY_GOALS = ["off", "pages", "minutes"] as const;

/** The amounts the daily goal offers, as strings for the menus. */
/** The most pages a day Plan ahead can be set to plan at. */
export const PLAN_PACE_MAX = 1000;

export const DAILY_GOAL_PAGES = ["5", "10", "15", "20", "25", "30", "40", "50", "75", "100"] as const;
export const DAILY_GOAL_MINUTES = ["5", "10", "15", "20", "30", "45", "60", "90", "120"] as const;

/** Cards on a book's page, in their default order. */
/** The cards Now reading can show, in the order MyReads comes in: the
 *  reader picks which show, how wide each is and where it goes (Arrange on
 *  the page, or Account › Pages › Now reading page). */
export const HOME_CARDS = [
  "goal",
  "reading",
  "soon",
  "onThisDay",
  "upNext",
  "year",
  "streak",
  "finished",
  "quote",
  "friends",
] as const;

export const HOME_CARD_LABELS: Record<(typeof HOME_CARDS)[number], string> = {
  goal: "Daily goal",
  reading: "Books you’re reading",
  soon: "To start soon",
  onThisDay: "On this day",
  upNext: "Up next",
  year: "This year so far",
  streak: "Reading days",
  finished: "Lately finished",
  quote: "A quote for today",
  friends: "Friends are reading",
};

/** Cards a reader adds when they want them: hidden until then. */
export const HOME_CARDS_OFF = ["year", "streak", "finished", "quote", "friends"] as const;

/** How wide a card is on a computer: a third, half, two thirds or all of
 *  the page. On a tablet the first two share a row, on a phone none do. */
export const HOME_SIZES = ["small", "medium", "large", "full"] as const;

export const HOME_SIZE_LABELS: Record<(typeof HOME_SIZES)[number], string> = {
  small: "Small",
  medium: "Half",
  large: "Large",
  full: "Full width",
};

export const BOOK_PAGE_CARDS = [
  "shelves",
  "reading",
  "history",
  "lending",
  "quotes",
  "characters",
  "words",
  "similar",
] as const;

export const BOOK_PAGE_CARD_LABELS: Record<(typeof BOOK_PAGE_CARDS)[number], string> = {
  shelves: "Shelves",
  reading: "My reading",
  history: "Read history",
  lending: "Lending",
  quotes: "Notes & quotes",
  characters: "Who’s who",
  words: "Words",
  similar: "More like this",
};

/** A long description in full, or its first lines with a More button. */
export const BOOK_DESCRIPTIONS = ["full", "clamp"] as const;

/** The Shelves card on a book: every shelf as a toggle, or only the shelves
 *  the book is on plus an Add button. */
export const SHELVES_CARD_MODES = ["all", "mine"] as const;

/** Extra places the library search looks besides title, author and series. */
export const SEARCH_FIELDS = ["tags", "isbn", "review"] as const;

/** What "pages read" counts on the stats page: whole books when finished,
 *  or the pages logged on the day they were read. */
export const STATS_PAGES_READ = ["finished", "logged"] as const;

/** How a book you stopped reading (DNF) counts: not at all, by the pages
 *  read before stopping, or as a whole book. */
export const STATS_STOPPED_BOOKS = ["none", "pages", "book"] as const;

/** How audiobooks count: fully, as books but not pages, or not at all. */
export const STATS_AUDIOBOOKS = ["full", "books", "out"] as const;

/** The period the stats page opens on. */
export const STATS_PERIODS = ["all", "year", "12m", "30d"] as const;

/** What the Genres & tags and Formats cards count: the whole library, or
 *  only the books read in the chosen period. */
export const STATS_BREAKDOWNS = ["library", "period"] as const;

/** The quotes page's order. */
export const QUOTE_ORDERS = ["newest", "oldest", "book", "shuffle"] as const;

/** A reminder on the account page when the last backup is old. */
export const BACKUP_REMINDERS = ["off", "monthly"] as const;

/** How long a book is lent for, in days: fills in the lend form's due date.
 *  "none" leaves it empty. */
export const LOAN_PERIODS = ["none", "14", "30", "60", "90"] as const;

/** "Find it at" links on a book's page: a name and an https:// address in
 *  which {isbn}, {title} and {author} are filled in. */
export type FindLink = { name: string; url: string };
export const MAX_FIND_LINKS = 6;
export const FIND_LINK_NAME_MAX = 40;
export const FIND_LINK_URL_MAX = 500;

/** A tag rule from imported subjects: always rename `from` to `to`. */
export type TagRename = { from: string; to: string };
/** Rules kept per kind; the oldest go first. They ride along with every
 *  page's preferences, so the list stays short. */
export const MAX_TAG_RULES = 100;
/** Same limit as a tag on a book (actions/tags.ts, bulk.ts). */
export const TAG_RULE_MAX = 50;

/** Ids kept in an order or hidden list. Above this, the rest fall back to
 *  their usual order (by name) after the listed ones. */
export const MAX_ORDERED_IDS = 500;

export type DateFormat = (typeof DATE_FORMATS)[number];
export type NumberFormat = (typeof NUMBER_FORMATS)[number];
export type WeekStart = (typeof WEEK_STARTS)[number];
export type SortAlphabet = (typeof SORT_ALPHABETS)[number];
export type AuthorOrder = (typeof AUTHOR_ORDERS)[number];
export type Catalogue = (typeof CATALOGUES)[number];
export type RatingStyle = (typeof RATING_STYLES)[number];
export type TextSize = (typeof TEXT_SIZES)[number];
export type Typography = (typeof TYPOGRAPHY_STYLES)[number];
export type OwnWords = (typeof OWN_WORDS)[number];
export type WritingPaper = (typeof WRITING_PAPERS)[number];
export type Motion = (typeof MOTIONS)[number];
export type PageChange = (typeof PAGE_CHANGES)[number];
export type Celebration = (typeof CELEBRATIONS)[number];
export type CoverArtStyle = (typeof COVER_ARTS)[number];
export type Accent = (typeof ACCENTS)[number];
export type Corners = (typeof CORNERS)[number];
export type CardStyle = (typeof CARD_STYLES)[number];
export type BookBackdrop = (typeof BOOK_BACKDROPS)[number];
export type Background = (typeof BACKGROUNDS)[number];
export type BackgroundMotion = (typeof BACKGROUND_MOTIONS)[number];
export type CoverTilt = (typeof COVER_TILTS)[number];
export type ProgressRibbon = (typeof PROGRESS_RIBBONS)[number];
export type ShelfWearSetting = (typeof SHELF_WEARS)[number];
export type DogEars = (typeof DOG_EARS)[number];
export type ShelfWood = (typeof SHELF_WOODS)[number];
export type GiltEdges = (typeof GILT_EDGES)[number];
export type StarFinish = (typeof STAR_FINISHES)[number];
export type WaxSeal = (typeof WAX_SEALS)[number];
export type CoverTone = (typeof COVER_TONES)[number];
export type Bookplate = (typeof BOOKPLATES)[number];
export type Dividers = (typeof DIVIDERS)[number];
export type RowEdges = (typeof ROW_EDGES)[number];
export type Spacing = (typeof SPACINGS)[number];
export type TabChange = (typeof TAB_CHANGES)[number];
export type CoverShadows = (typeof COVER_SHADOWS)[number];
export type HeatmapScale = (typeof HEATMAP_SCALES)[number];
export type BookOpening = (typeof BOOK_OPENINGS)[number];
export type CardGlide = (typeof CARD_GLIDES)[number];
export type RollingNumbers = (typeof ROLLING_NUMBERS)[number];
export type TimerLook = (typeof TIMER_LOOKS)[number];
export type TimeOfDayLight = (typeof TIME_OF_DAY_LIGHTS)[number];
export type UpNextLook = (typeof UP_NEXT_LOOKS)[number];
export type FinishPages = (typeof FINISH_PAGES)[number];
export type SpineFill = (typeof SPINE_FILLS)[number];
export type InkStats = (typeof INK_STATS)[number];
export type StartPage = (typeof START_PAGES)[number];
export type NavItem = (typeof NAV_ITEMS)[number];
export type HideableNav = (typeof HIDEABLE_NAV)[number];
export type OptionalNav = (typeof OPTIONAL_NAV)[number];
export type HideableStat = (typeof HIDEABLE_STATS)[number];
export type ImportTagsMode = (typeof IMPORT_TAGS_MODES)[number];
export type AddedAsReadFinished = (typeof ADDED_AS_READ_FINISHED)[number];
export type AfterAdd = (typeof AFTER_ADD)[number];
export type QuickLogSteps = (typeof QUICK_LOG_STEPS)[number];
export type EbookUnit = (typeof EBOOK_UNITS)[number];
export type AudiobookUnit = (typeof AUDIOBOOK_UNITS)[number];
export type PaceFrom = (typeof PACE_FROM)[number];
export type DailyGoal = (typeof DAILY_GOALS)[number];
export type BookPageCard = (typeof BOOK_PAGE_CARDS)[number];
export type HomeCard = (typeof HOME_CARDS)[number];
export type HomeSize = (typeof HOME_SIZES)[number];
export type BookDescriptionMode = (typeof BOOK_DESCRIPTIONS)[number];
export type ShelvesCardMode = (typeof SHELVES_CARD_MODES)[number];
export type SearchField = (typeof SEARCH_FIELDS)[number];
export type StatsPagesRead = (typeof STATS_PAGES_READ)[number];
export type StatsStoppedBooks = (typeof STATS_STOPPED_BOOKS)[number];
export type StatsAudiobooks = (typeof STATS_AUDIOBOOKS)[number];
export type StatsPeriod = (typeof STATS_PERIODS)[number];
export type StatsBreakdown = (typeof STATS_BREAKDOWNS)[number];
export type QuoteOrder = (typeof QUOTE_ORDERS)[number];
export type BackupReminder = (typeof BACKUP_REMINDERS)[number];
export type LoanPeriod = (typeof LOAN_PERIODS)[number];

// A type alias (not an interface) so it satisfies Prisma's Json input type,
// same as LibraryView.
export type Preferences = {
  // New books
  newBookFormat: BookFormat;
  newBookStatus: ReadingStatus;
  newBookOwnership: BookOwnership;
  /** The language a new book starts with, unless the catalogue knows the
   *  edition's (lib/languages.ts); "" for none. */
  newBookLanguage: string;
  /** Copy the subjects a catalogue returns into the tags field: none, only
   *  ones already used as tags, or all. */
  importTagsMode: ImportTagsMode;
  /** Imported subjects renamed on the way in ("science fiction" → "sci-fi"). */
  tagRenames: TagRename[];
  /** Imported subjects never copied as tags. */
  tagSkips: string[];
  /** What the reader left alone on Tidy up (lib/tidy.ts): "cover:<id>",
   *  "dup:<id>+<id>" and so on. */
  tidySkipped: string[];
  addedAsReadFinished: AddedAsReadFinished;
  afterAdd: AfterAdd;

  // Dates and numbers
  dateFormat: DateFormat;
  numberFormat: NumberFormat;
  weekStart: WeekStart;
  /** IANA zone ("Europe/Oslo"). Empty = not chosen yet, which means the
   *  server's zone; the app fills it in from the browser on first visit. */
  timeZone: string;

  // Sorting
  /** Sort "The Hobbit" under H. */
  ignoreArticles: boolean;
  authorOrder: AuthorOrder;
  sortAlphabet: SortAlphabet;

  /** Catalogues to search, in priority order. Ones left out are off. */
  catalogues: Catalogue[];

  ratingStyle: RatingStyle;
  /** Rate the plot, the characters and the writing too, under a book's
   *  rating, with the averages on Stats (lib/rating-breakdown.ts). */
  ratingBreakdown: boolean;

  textSize: TextSize;
  /** The faces for the app's text, headings, and long text (descriptions,
   *  reviews, quotes and notes): an id from lib/fonts.ts, or "theme" for
   *  what the theme has there. */
  bodyFont: string;
  headingFont: string;
  longTextFont: string;
  typography: Typography;
  ownWords: OwnWords;
  writingPaper: WritingPaper;

  // Appearance
  motion: Motion;
  pageChange: PageChange;
  tabChange: TabChange;
  bookOpening: BookOpening;
  cardGlide: CardGlide;
  rollingNumbers: RollingNumbers;
  timerLook: TimerLook;
  finishPages: FinishPages;
  celebration: Celebration;
  coverArt: CoverArtStyle;
  accent: Accent;
  /** The reader's own accent colour ("#rrggbb", or "" for none yet), worn
   *  with accent "own" in a shade that reads in each mode. */
  ownAccent: string;
  /** The photo behind the pages with background "photo". */
  wallpaper: Wallpaper;
  corners: Corners;
  cardStyle: CardStyle;
  background: Background;
  backgroundMotion: BackgroundMotion;
  timeOfDay: TimeOfDayLight;
  /** Rain or snow over the scenes and round the reading room when it's
   *  raining or snowing at `weatherPlace` (lib/weather.ts). Off unless
   *  turned on. */
  weather: WeatherSetting;
  /** Where the weather is asked for, rounded to about ten kilometres; null
   *  until the reader sets it. */
  weatherPlace: WeatherPlace | null;
  coverTilt: CoverTilt;
  progressRibbon: ProgressRibbon;
  shelfWear: ShelfWearSetting;
  dogEars: DogEars;
  shelfWood: ShelfWood;
  giltEdges: GiltEdges;
  starFinish: StarFinish;
  coverTone: CoverTone;
  bookplate: Bookplate;
  waxSeal: WaxSeal;
  /** The name on bookplates (lib/bookplate.ts); empty for the username. */
  bookplateName: string;
  dividers: Dividers;
  rowEdges: RowEdges;
  spacing: Spacing;
  coverShadows: CoverShadows;
  spineFill: SpineFill;
  upNextLook: UpNextLook;
  bookBackdrop: BookBackdrop;
  /** Themes for parts of the app (lib/themes.ts THEME_PARTS), as stored
   *  theme settings. A part left out shows the theme used everywhere. */
  partThemes: PartThemes;
  /** Themes of the reader's own, made in the theme studio
   *  (lib/own-themes.ts). The theme picked, the part themes and the
   *  automatic pair can name them. */
  ownThemes: OwnTheme[];
  /** Looks of the reader's own: a theme and Look's settings, kept under a
   *  name to wear again (lib/looks.ts). */
  looks: SavedLook[];
  /** Themes starred in the palette menu, shown together at its top: ids of
   *  built-in themes or of the reader's own. */
  favouriteThemes: string[];
  /** CSS of the reader's own, added after the app's (lib/own-css.ts). */
  ownCss: string;
  /** Soft sounds for what the reader does (lib/sounds.ts). Off unless
   *  turned on. */
  sounds: SoundSetting;
  soundVolume: SoundVolume;
  /** Sounds turned off one by one while the rest play. */
  mutedSounds: SoundEvent[];

  heatmapScale: HeatmapScale;
  inkStats: InkStats;
  startPage: StartPage;
  /** Every top-bar link, in the order shown. Always a full list (see
   *  parse); whether a link shows is hiddenNav's and shownNav's say. */
  navOrder: NavItem[];
  hiddenNav: HideableNav[];
  /** The OPTIONAL_NAV links turned on. */
  shownNav: OptionalNav[];
  /** ? for the list, / to search, g and a letter to go places
   *  (lib/shortcuts.ts). On unless turned off: they change nothing on
   *  screen. */
  keyboardShortcuts: boolean;
  /** The reader's own keys for them, only those changed from the usual
   *  (lib/shortcut-keys.ts); "" turns one off. */
  shortcutKeys: Partial<ShortcutKeys>;
  hiddenStats: HideableStat[];
  /** The Stats page's cards in the reader's order, every one of them
   *  (hidden ones too, so they come back where they were). */
  statsOrder: HideableStat[];
  /** SavedView id the library opens on. Empty = the plain library. */
  defaultViewId: string;

  // Pick for me
  /** Pick for me skips wishlist and given-away books (borrowed ones count). */
  pickOnlyHave: boolean;
  /** Pick for me skips a Want to Read book while an earlier book in its
   *  series is unread. */
  pickNextInSeries: boolean;

  // Reading
  quickLogSteps: QuickLogSteps;
  ebookUnit: EbookUnit;
  audiobookUnit: AudiobookUnit;
  paceFrom: PaceFrom;
  /** Pages a day Plan ahead plans at (lib/plan-ahead.ts), 1 to
   *  PLAN_PACE_MAX; 0 plans at the reader's own pace of late. */
  planPace: number;
  /** Reading bingo (lib/bingo.ts): the reader's own card for a year, by
   *  year ("2026"), when they dealt one or swapped a square. A year without
   *  one has the year's own card. */
  bingoCards: Record<string, string[]>;
  /** Off, or what the daily goal counts. */
  dailyGoal: DailyGoal;
  /** Pages a day for a pages goal; one of DAILY_GOAL_PAGES. Kept while the
   *  goal counts minutes, so switching back finds it again. */
  dailyGoalPages: number;
  /** Minutes a day for a time goal; one of DAILY_GOAL_MINUTES. */
  dailyGoalMinutes: number;
  /** Reading reminders (lib/reminders.ts): the time they come, "HH:MM" in
   *  the reader's zone, one of REMINDER_TIMES. They are on for a browser
   *  that has turned them on (a PushDevice), so these are only the when. */
  reminderTime: string;
  /** The weekdays they come on, 0 = Sunday. Never empty. */
  reminderDays: number[];
  /** None on a day the reader has already logged some reading. */
  reminderSkipIfRead: boolean;
  /** The monthly email (lib/monthly-email.ts): a summary of the month
   *  before, on the 1st. Off until the reader turns it on, and only sent
   *  on a server with email set up (lib/mail.ts). */
  monthlyEmail: boolean;
  /** Where it goes; "" until an address is given. */
  emailAddress: string;
  /** The address its reader showed is theirs, by a link sent to it
   *  (lib/monthly-email-confirm.ts): the email goes only when it's this
   *  one. Written by the server, never by the form. */
  emailConfirmed: string;
  /** None for a month with no reading at all. */
  monthlyEmailSkipQuiet: boolean;
  /** Where the reader had MyReads open when they last set the email up
   *  ("https://books.example.com"), for its links when AUTH_URL isn't set.
   *  Written by the server (actions/preferences.ts), never by the form. */
  emailSite: string;

  // Book page
  /** Every card, in the order shown. Always a full list (see parse). */
  bookPageCards: BookPageCard[];
  hiddenBookPageCards: BookPageCard[];
  /** Now reading's cards in the reader's order, the ones hidden, and how
   *  wide each is (a card not listed is full width). */
  homeCards: HomeCard[];
  hiddenHomeCards: HomeCard[];
  homeCardSizes: Partial<Record<HomeCard, HomeSize>>;
  bookDescription: BookDescriptionMode;
  shelvesCard: ShelvesCardMode;
  findLinks: FindLink[];

  // Library
  searchAlsoIn: SearchField[];
  /** Shelf ids in the order their chips show. Shelves not listed follow,
   *  by name. */
  shelfOrder: string[];
  /** Shelf ids left out of the library's chips. */
  hiddenShelves: string[];
  /** SavedView ids in the order their chips show. */
  savedViewOrder: string[];
  /** Status tabs left out of the library. Never all four. */
  hiddenStatusTabs: ReadingStatus[];
  /** The reader's names for the four built-in statuses, and statuses of
   *  their own built on them (lib/statuses.ts). */
  statusNames: StatusNames;
  customStatuses: CustomStatus[];
  /** The reader's own book fields (lib/book-fields.ts). */
  customFields: BookField[];
  /** Built-in moods no longer offered for books or in the library's
   *  filter (lib/moods.ts). A book that has one still shows it. */
  hiddenMoods: string[];
  /** Moods of the reader's own, after the built-in ones. */
  customMoods: CustomMood[];

  // Stats
  statsPagesRead: StatsPagesRead;
  statsStoppedBooks: StatsStoppedBooks;
  statsAudiobooks: StatsAudiobooks;
  statsPeriod: StatsPeriod;
  statsBreakdown: StatsBreakdown;

  // Quotes and backups
  quotesOrder: QuoteOrder;
  quotesGroupByBook: boolean;
  backupReminder: BackupReminder;
  // Lending
  loanPeriod: LoanPeriod;
  /** A note on the Library and Now reading when a lent book is overdue. */
  overdueReminder: boolean;

  // The reading room (Decorate on the Room page; lib/room-styles.ts)
  roomStyle: RoomStyle;
  roomWalls: RoomWalls;
  roomWood: RoomWood;
  roomFabric: RoomFabric;
  roomHanging: RoomHanging;
  roomPaper: RoomPaper;
  roomFloor: RoomFloor;
  /** Fairy lights, bunting and the like along the top of every room. */
  roomCeiling: RoomCeiling;
  /** The fireside: the fireplace, the armchair, the rug and the lamp. */
  roomFireplace: RoomFireplace;
  roomChair: RoomChair;
  roomRug: RoomRug;
  roomLamp: RoomLamp;
  /** The bookcases' design, and how many ornaments share their shelves. */
  roomBookcase: RoomBookcase;
  roomOrnaments: RoomOrnaments;
  /** Added rooms' own walls and floors, by room; a room not here is like
   *  the rest of the house. */
  roomOwn: Partial<Record<RoomKind, RoomOwn>>;
  /** Windows in the rooms' back walls. */
  roomWindows: RoomWindow;
  /** Pictures where the walls are bare. */
  roomPictures: RoomPictures;
  /** Ivy, roses or wisteria up the outside walls. */
  roomClimber: RoomClimber;
  /** Flower beds, bushes, trees and a fence round the house. */
  roomGarden: RoomGarden[];
  /** The time of year in the garden and on the roof. */
  roomSeason: RoomSeason;
  /** Holiday decorations: none, one always, or each in its days. */
  roomHoliday: RoomHoliday;
  /** The coat of every cat in the house, and of the dog in its basket
   *  (lib/pets.ts). */
  roomCat: CatCoat;
  roomDog: DogCoat;
  /** Where furniture has been moved to. Empty = where it goes by itself. */
  roomLayout: Placement[];
  /** Furniture put away. */
  roomAway: Stowable[];
  /** Rooms added over the library (lib/room.ts), from the bottom up. */
  roomRooms: RoomKind[];
  /** Added rooms set beside the one before them rather than on a floor of
   *  their own, so the house grows wider. */
  roomBeside: RoomKind[];
  /** Furniture added from the catalogue (lib/room.ts). */
  roomExtras: Extra[];
  /** A candle on the side table that burns while the reading timer runs
   *  (components/room-candle.ts). */
  roomCandle: boolean;
  // The reader's avatar in the room (lib/avatar.ts)
  /** Whether the avatar is in the room at all. */
  avatarShown: boolean;
  /** How it looks; saved whole. */
  avatar: AvatarLook;
  /** Looks kept to switch between (Decorate › Avatar › Saved looks). */
  avatarLooks: AvatarLook[];
  /** The animal that follows the avatar about (lib/pets.ts). */
  avatarPet: Pet;
};

export const DEFAULT_PREFERENCES: Preferences = {
  newBookFormat: BookFormat.PHYSICAL,
  newBookStatus: ReadingStatus.WANT_TO_READ,
  newBookOwnership: BookOwnership.OWNED,
  newBookLanguage: "",
  importTagsMode: "all",
  tagRenames: [],
  tagSkips: [],
  tidySkipped: [],
  addedAsReadFinished: "today",
  afterAdd: "open",
  dateFormat: "d-mmm-y",
  numberFormat: "comma",
  weekStart: "monday",
  timeZone: "",
  ignoreArticles: false,
  authorOrder: "surname",
  sortAlphabet: "en",
  catalogues: ["openlibrary", "google", "nb"],
  ratingStyle: "half",
  ratingBreakdown: true,
  textSize: "normal",
  bodyFont: "theme",
  headingFont: "theme",
  longTextFont: "theme",
  typography: "plain",
  ownWords: "printed",
  writingPaper: "lined",
  motion: "on",
  pageChange: "turn",
  tabChange: "fade",
  bookOpening: "open",
  cardGlide: "on",
  rollingNumbers: "on",
  timerLook: "hourglass",
  finishPages: "on",
  celebration: "confetti",
  coverArt: "drawn",
  accent: "theme",
  ownAccent: "",
  wallpaper: { ...DEFAULT_WALLPAPER },
  corners: "rounded",
  cardStyle: "raised",
  background: "plain",
  backgroundMotion: "moving",
  timeOfDay: "on",
  weather: "off",
  weatherPlace: null,
  coverTilt: "on",
  progressRibbon: "crimson",
  shelfWear: "on",
  dogEars: "on",
  shelfWood: "theme",
  giltEdges: "on",
  starFinish: "plain",
  coverTone: "full",
  bookplate: "on",
  waxSeal: "off",
  bookplateName: "",
  dividers: "ornament",
  rowEdges: "fade",
  spacing: "calm",
  coverShadows: "soft",
  spineFill: "on",
  upNextLook: "pile",
  bookBackdrop: "cover",
  partThemes: {},
  ownThemes: [],
  looks: [],
  favouriteThemes: [],
  ownCss: "",
  sounds: "off",
  soundVolume: "quiet",
  mutedSounds: [],
  heatmapScale: "standard",
  inkStats: "on",
  startPage: "library",
  navOrder: [...NAV_ITEMS],
  hiddenNav: [],
  shownNav: [],
  keyboardShortcuts: true,
  shortcutKeys: {},
  hiddenStats: [],
  statsOrder: [...HIDEABLE_STATS],
  defaultViewId: "",
  pickOnlyHave: false,
  pickNextInSeries: false,
  quickLogSteps: "10-25",
  ebookUnit: "page",
  audiobookUnit: "page",
  paceFrom: "read",
  planPace: 0,
  bingoCards: {},
  dailyGoal: "off",
  dailyGoalPages: 20,
  dailyGoalMinutes: 30,
  reminderTime: "20:00",
  reminderDays: [0, 1, 2, 3, 4, 5, 6],
  reminderSkipIfRead: true,
  monthlyEmail: false,
  emailAddress: "",
  emailConfirmed: "",
  monthlyEmailSkipQuiet: true,
  emailSite: "",
  bookPageCards: [...BOOK_PAGE_CARDS],
  hiddenBookPageCards: [],
  homeCards: [...HOME_CARDS],
  hiddenHomeCards: [...HOME_CARDS_OFF],
  homeCardSizes: {},
  bookDescription: "full",
  shelvesCard: "all",
  findLinks: [],
  searchAlsoIn: [],
  shelfOrder: [],
  hiddenShelves: [],
  savedViewOrder: [],
  hiddenStatusTabs: [],
  statusNames: {},
  customStatuses: [],
  customFields: [],
  hiddenMoods: [],
  customMoods: [],
  statsPagesRead: "finished",
  statsStoppedBooks: "none",
  statsAudiobooks: "full",
  statsPeriod: "all",
  statsBreakdown: "library",
  quotesOrder: "newest",
  quotesGroupByBook: false,
  backupReminder: "off",
  loanPeriod: "none",
  overdueReminder: true,
  roomStyle: "cottage",
  roomWalls: "style",
  roomWood: "style",
  roomFabric: "style",
  roomHanging: "painting",
  roomPaper: "style",
  roomFloor: "style",
  roomCeiling: "none",
  roomFireplace: "stone",
  roomChair: "wingback",
  roomRug: "fringed",
  roomLamp: "standard",
  roomBookcase: "classic",
  roomOrnaments: "some",
  roomOwn: {},
  roomWindows: "none",
  roomPictures: "none",
  roomClimber: "none",
  roomGarden: [],
  roomSeason: "summer",
  roomHoliday: "off",
  roomCat: "ginger",
  roomDog: "brown",
  roomLayout: [],
  roomAway: [],
  roomRooms: [],
  roomBeside: [],
  roomExtras: [],
  roomCandle: true,
  avatarShown: true,
  avatar: DEFAULT_AVATAR,
  avatarLooks: [],
  avatarPet: "none",
};

let lastValidZone = "";

/** True for a time zone this runtime knows ("Europe/Oslo", "UTC"). Asking
 *  is slow, and the same zone is asked about over and over (the reader's,
 *  on every page and every minute), so the last good one is remembered:
 *  only the one, as a zone can be anything someone sends. */
export function isValidTimeZone(tz: string): boolean {
  if (!tz || tz.length > 64) return false;
  if (tz === lastValidZone) return true;
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    lastValidZone = tz;
    return true;
  } catch {
    return false;
  }
}

function pick<T extends readonly string[]>(
  allowed: T,
  value: unknown,
  fallback: T[number],
): T[number] {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T[number])
    : fallback;
}

/** Known values only, each once, in the order given. Sets for both checks,
 *  so a restored list of any length takes one pass (see parseTagSkips). */
function pickList<T extends readonly string[]>(allowed: T, value: unknown): T[number][] {
  if (!Array.isArray(value)) return [];
  const known = new Set<string>(allowed);
  const out = new Set<T[number]>();
  for (const v of value) {
    if (typeof v === "string" && known.has(v)) out.add(v as T[number]);
  }
  return [...out];
}

/** A number from a menu of amounts (kept as strings, like every other
 *  menu), or the fallback. */
function pickAmount(allowed: readonly string[], value: unknown, fallback: number): number {
  return typeof value === "number" && allowed.includes(String(value)) ? value : fallback;
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

/** Record ids (cuids), each once, in the order given, at most `max`. Ids of
 *  rows since deleted are kept; whoever uses the list skips them. */
function idList(value: unknown, max: number): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const v of value) {
    if (out.length >= max) break;
    if (typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v) && !out.includes(v)) out.push(v);
  }
  return out;
}

/**
 * Why a "Find it at" link can't be saved, or null when it can. Checked on
 * trimmed values, in the order a person would fix them.
 */
export function findLinkError(rawName: string, rawUrl: string): string | null {
  const name = rawName.trim();
  const url = rawUrl.trim();
  if (!name) return "Give the link a name.";
  if (name.length > FIND_LINK_NAME_MAX) {
    return `Keep the name to ${FIND_LINK_NAME_MAX} characters or fewer.`;
  }
  if (!url) return "Add the link.";
  if (url.length > FIND_LINK_URL_MAX) {
    return `That link is too long (${FIND_LINK_URL_MAX} characters at most).`;
  }
  if (!/^https:\/\//i.test(url)) return "Links must start with https://.";
  if (/[{}]/.test(url.replace(/\{(isbn|title|author)\}/g, ""))) {
    return "Only {isbn}, {title} and {author} can be filled in.";
  }
  try {
    const parsed = new URL(url.replace(/\{(isbn|title|author)\}/g, "x"));
    if (parsed.protocol !== "https:" || !parsed.hostname || parsed.username || parsed.password) {
      return "That isn’t a web address.";
    }
  } catch {
    return "That isn’t a web address.";
  }
  return null;
}

function parseFindLinks(value: unknown): FindLink[] {
  if (!Array.isArray(value)) return [];
  const out: FindLink[] = [];
  for (const item of value) {
    if (out.length >= MAX_FIND_LINKS) break;
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const { name, url } = item as Record<string, unknown>;
    if (typeof name !== "string" || typeof url !== "string") continue;
    if (findLinkError(name, url) !== null) continue;
    out.push({ name: name.trim(), url: url.trim() });
  }
  return out;
}

/** A tag as a tag rule stores it (trimmed, lower case), or null when it
 *  could never be a tag. */
export function normalizeRuleTag(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const tag = value.trim().toLowerCase();
  if (!tag || tag.length > TAG_RULE_MAX || tag.includes(",")) return null;
  return tag;
}

/** One rule per `from`, the newest winning, keeping the newest
 *  MAX_TAG_RULES. */
function parseTagRenames(value: unknown): TagRename[] {
  if (!Array.isArray(value)) return [];
  const byFrom = new Map<string, string>();
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const from = normalizeRuleTag((item as Record<string, unknown>).from);
    const to = normalizeRuleTag((item as Record<string, unknown>).to);
    if (!from || !to || from === to) continue;
    // Re-inserting moves it to the end, so the order stays oldest first.
    byFrom.delete(from);
    byFrom.set(from, to);
  }
  return [...byFrom].map(([from, to]) => ({ from, to })).slice(-MAX_TAG_RULES);
}

function parseTagSkips(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  // A Set for the "seen" check, not out.includes: a hostile or broken
  // backup can carry tens of thousands of skips, and the linear scan made
  // this O(n^2) — enough to freeze the event loop for seconds.
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of value) {
    const tag = normalizeRuleTag(v);
    if (tag && !seen.has(tag)) {
      seen.add(tag);
      out.push(tag);
    }
  }
  return out.slice(-MAX_TAG_RULES);
}

/** Furniture placements: a known piece once each, on a floor and in a
 *  slot no house could be taller or wider than. */
function parseRoomLayout(value: unknown): Placement[] {
  if (!Array.isArray(value)) return [];
  const out: Placement[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const { kind, floor, slot, room } = item as Record<string, unknown>;
    if (typeof kind !== "string" || !(MOVABLE as readonly string[]).includes(kind)) continue;
    if (out.some((p) => p.kind === kind)) continue;
    const whole = (n: unknown, max: number) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= max;
    if (!whole(floor, 100) || !whole(slot, 500)) continue;
    const place: Placement = { kind: kind as Placement["kind"], floor: floor as number, slot: slot as number };
    if (typeof room === "string" && (ROOMS as readonly string[]).includes(room)) place.room = room as RoomKind;
    out.push(place);
  }
  return out;
}

/** Added rooms' own walls and floors: known rooms only, each choice
 *  checked, and rooms just like the house left out. */
function parseRoomOwn(value: unknown): Partial<Record<RoomKind, RoomOwn>> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Partial<Record<RoomKind, RoomOwn>> = {};
  for (const [room, own] of Object.entries(value)) {
    if (!(ROOMS as readonly string[]).includes(room) || !own || typeof own !== "object") continue;
    const o = own as Record<string, unknown>;
    const parsed: RoomOwn = {
      walls: pick(ROOM_WALLS, o.walls, "style"),
      paper: pick(ROOM_PAPERS, o.paper, "style"),
      floor: pick(ROOM_FLOORS, o.floor, "style"),
    };
    if (parsed.walls !== "style" || parsed.paper !== "style" || parsed.floor !== "style") out[room as RoomKind] = parsed;
  }
  return out;
}

/** Every book-page card once: the stored order first, then any card it
 *  leaves out (a card added in a later version, say) in default order. */
function parseBookPageCards(value: unknown): BookPageCard[] {
  const listed = pickList(BOOK_PAGE_CARDS, value);
  return [...listed, ...BOOK_PAGE_CARDS.filter((c) => !listed.includes(c))];
}

/** Every Now reading card once: the stored order, then any left out. */
function parseHomeCards(value: unknown): HomeCard[] {
  const listed = pickList(HOME_CARDS, value);
  return [...listed, ...HOME_CARDS.filter((c) => !listed.includes(c))];
}

/** Known cards at known sizes; full width, the size a card has without
 *  one, isn't kept. */
function parseHomeCardSizes(value: unknown): Partial<Record<HomeCard, HomeSize>> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Partial<Record<HomeCard, HomeSize>> = {};
  for (const card of HOME_CARDS) {
    const size = (value as Record<string, unknown>)[card];
    if (typeof size === "string" && size !== "full" && (HOME_SIZES as readonly string[]).includes(size)) {
      out[card] = size as HomeSize;
    }
  }
  return out;
}

/** Every Stats card once: the stored order, then any left out. */
function parseStatsOrder(value: unknown): HideableStat[] {
  const listed = pickList(HIDEABLE_STATS, value);
  return [...listed, ...HIDEABLE_STATS.filter((c) => !listed.includes(c))];
}

/** Every top-bar link once, the same way: the stored order first, then any
 *  link it leaves out (one added in a later version, say) in default order. */
function parseNavOrder(value: unknown): NavItem[] {
  const listed = pickList(NAV_ITEMS, value);
  return [...listed, ...NAV_ITEMS.filter((item) => !listed.includes(item))];
}

/** Stored JSON (or anything else) → a complete, safe Preferences. */
export function parsePreferences(raw: unknown): Preferences {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_PREFERENCES;

  const catalogues = Array.isArray(obj.catalogues)
    ? pickList(CATALOGUES, obj.catalogues)
    : d.catalogues;
  const statuses = Object.values(ReadingStatus);
  const hiddenStatusTabs = pickList(statuses, obj.hiddenStatusTabs);

  return {
    newBookFormat: pick(Object.values(BookFormat), obj.newBookFormat, d.newBookFormat),
    newBookStatus: pick(Object.values(ReadingStatus), obj.newBookStatus, d.newBookStatus),
    newBookOwnership: pick(
      Object.values(BookOwnership),
      obj.newBookOwnership,
      d.newBookOwnership,
    ),
    newBookLanguage:
      typeof obj.newBookLanguage === "string" ? (tidyLanguage(obj.newBookLanguage) ?? "") : d.newBookLanguage,
    importTagsMode: pick(IMPORT_TAGS_MODES, obj.importTagsMode, d.importTagsMode),
    tagRenames: parseTagRenames(obj.tagRenames),
    tagSkips: parseTagSkips(obj.tagSkips),
    tidySkipped: parseTidySkips(obj.tidySkipped),
    addedAsReadFinished: pick(
      ADDED_AS_READ_FINISHED,
      obj.addedAsReadFinished,
      d.addedAsReadFinished,
    ),
    afterAdd: pick(AFTER_ADD, obj.afterAdd, d.afterAdd),
    dateFormat: pick(DATE_FORMATS, obj.dateFormat, d.dateFormat),
    numberFormat: pick(NUMBER_FORMATS, obj.numberFormat, d.numberFormat),
    weekStart: pick(WEEK_STARTS, obj.weekStart, d.weekStart),
    timeZone:
      typeof obj.timeZone === "string" && isValidTimeZone(obj.timeZone)
        ? obj.timeZone
        : d.timeZone,
    ignoreArticles: bool(obj.ignoreArticles, d.ignoreArticles),
    authorOrder: pick(AUTHOR_ORDERS, obj.authorOrder, d.authorOrder),
    sortAlphabet: pick(SORT_ALPHABETS, obj.sortAlphabet, d.sortAlphabet),
    // Searching nothing at all is never what anyone means, so an empty list
    // goes back to the default.
    catalogues: catalogues.length > 0 ? catalogues : d.catalogues,
    ratingStyle: pick(RATING_STYLES, obj.ratingStyle, d.ratingStyle),
    ratingBreakdown: bool(obj.ratingBreakdown, d.ratingBreakdown),
    textSize: pick(TEXT_SIZES, obj.textSize, d.textSize),
    bodyFont: pickFont("body", obj.bodyFont),
    headingFont: pickFont("heading", obj.headingFont),
    longTextFont: pickFont("long", obj.longTextFont),
    typography: pick(TYPOGRAPHY_STYLES, obj.typography, d.typography),
    ownWords: pick(OWN_WORDS, obj.ownWords, d.ownWords),
    writingPaper: pick(WRITING_PAPERS, obj.writingPaper, d.writingPaper),
    motion: pick(MOTIONS, obj.motion, d.motion),
    pageChange: pick(PAGE_CHANGES, obj.pageChange, d.pageChange),
    tabChange: pick(TAB_CHANGES, obj.tabChange, d.tabChange),
    bookOpening: pick(BOOK_OPENINGS, obj.bookOpening, d.bookOpening),
    cardGlide: pick(CARD_GLIDES, obj.cardGlide, d.cardGlide),
    rollingNumbers: pick(ROLLING_NUMBERS, obj.rollingNumbers, d.rollingNumbers),
    timerLook: pick(TIMER_LOOKS, obj.timerLook, d.timerLook),
    finishPages: pick(FINISH_PAGES, obj.finishPages, d.finishPages),
    celebration: pick(CELEBRATIONS, obj.celebration, d.celebration),
    coverArt: pick(COVER_ARTS, obj.coverArt, d.coverArt),
    accent: pick(ACCENTS, obj.accent, d.accent),
    ownAccent: typeof obj.ownAccent === "string" && /^#[0-9a-f]{6}$/i.test(obj.ownAccent) ? obj.ownAccent.toLowerCase() : "",
    wallpaper: parseWallpaper(obj.wallpaper),
    corners: pick(CORNERS, obj.corners, d.corners),
    cardStyle: pick(CARD_STYLES, obj.cardStyle, d.cardStyle),
    background: pick(BACKGROUNDS, obj.background, d.background),
    backgroundMotion: pick(BACKGROUND_MOTIONS, obj.backgroundMotion, d.backgroundMotion),
    timeOfDay: pick(TIME_OF_DAY_LIGHTS, obj.timeOfDay, d.timeOfDay),
    weather: pick(WEATHER_SETTINGS, obj.weather, d.weather),
    weatherPlace: parseWeatherPlace(obj.weatherPlace),
    coverTilt: pick(COVER_TILTS, obj.coverTilt, d.coverTilt),
    progressRibbon: pick(PROGRESS_RIBBONS, obj.progressRibbon, d.progressRibbon),
    shelfWear: pick(SHELF_WEARS, obj.shelfWear, d.shelfWear),
    dogEars: pick(DOG_EARS, obj.dogEars, d.dogEars),
    shelfWood: pick(SHELF_WOODS, obj.shelfWood, d.shelfWood),
    giltEdges: pick(GILT_EDGES, obj.giltEdges, d.giltEdges),
    starFinish: pick(STAR_FINISHES, obj.starFinish, d.starFinish),
    coverTone: pick(COVER_TONES, obj.coverTone, d.coverTone),
    bookplate: pick(BOOKPLATES, obj.bookplate, d.bookplate),
    waxSeal: pick(WAX_SEALS, obj.waxSeal, d.waxSeal),
    bookplateName: parseBookplateName(obj.bookplateName),
    dividers: pick(DIVIDERS, obj.dividers, d.dividers),
    rowEdges: pick(ROW_EDGES, obj.rowEdges, d.rowEdges),
    spacing: pick(SPACINGS, obj.spacing, d.spacing),
    coverShadows: pick(COVER_SHADOWS, obj.coverShadows, d.coverShadows),
    spineFill: pick(SPINE_FILLS, obj.spineFill, d.spineFill),
    upNextLook: pick(UP_NEXT_LOOKS, obj.upNextLook, d.upNextLook),
    bookBackdrop: pick(BOOK_BACKDROPS, obj.bookBackdrop, d.bookBackdrop),
    partThemes: parsePartThemes(obj.partThemes, ownThemeRefs(parseOwnThemes(obj.ownThemes))),
    ownThemes: parseOwnThemes(obj.ownThemes),
    looks: parseLooks(obj.looks, ownThemeRefs(parseOwnThemes(obj.ownThemes))),
    favouriteThemes: parseFavouriteThemes(obj.favouriteThemes, parseOwnThemes(obj.ownThemes)),
    ownCss: parseOwnCss(obj.ownCss),
    sounds: pick(SOUND_SETTINGS, obj.sounds, d.sounds),
    soundVolume: pick(SOUND_VOLUMES, obj.soundVolume, d.soundVolume),
    mutedSounds: pickList(SOUND_EVENTS, obj.mutedSounds),
    heatmapScale: pick(HEATMAP_SCALES, obj.heatmapScale, d.heatmapScale),
    inkStats: pick(INK_STATS, obj.inkStats, d.inkStats),
    startPage: pick(START_PAGES, obj.startPage, d.startPage),
    navOrder: parseNavOrder(obj.navOrder),
    hiddenNav: pickList(HIDEABLE_NAV, obj.hiddenNav),
    shownNav: pickList(OPTIONAL_NAV, obj.shownNav),
    keyboardShortcuts: bool(obj.keyboardShortcuts, d.keyboardShortcuts),
    shortcutKeys: parseShortcutKeys(obj.shortcutKeys),
    hiddenStats: pickList(HIDEABLE_STATS, obj.hiddenStats),
    statsOrder: parseStatsOrder(obj.statsOrder),
    defaultViewId:
      typeof obj.defaultViewId === "string" && obj.defaultViewId.length <= 64
        ? obj.defaultViewId
        : d.defaultViewId,
    pickOnlyHave: bool(obj.pickOnlyHave, d.pickOnlyHave),
    pickNextInSeries: bool(obj.pickNextInSeries, d.pickNextInSeries),
    quickLogSteps: pick(QUICK_LOG_STEPS, obj.quickLogSteps, d.quickLogSteps),
    ebookUnit: pick(EBOOK_UNITS, obj.ebookUnit, d.ebookUnit),
    audiobookUnit: pick(AUDIOBOOK_UNITS, obj.audiobookUnit, d.audiobookUnit),
    paceFrom: pick(PACE_FROM, obj.paceFrom, d.paceFrom),
    bingoCards: parseBingoCards(obj.bingoCards),
    planPace:
      typeof obj.planPace === "number" && Number.isInteger(obj.planPace) && obj.planPace >= 0 && obj.planPace <= PLAN_PACE_MAX
        ? obj.planPace
        : d.planPace,
    dailyGoal: pick(DAILY_GOALS, obj.dailyGoal, d.dailyGoal),
    dailyGoalPages: pickAmount(DAILY_GOAL_PAGES, obj.dailyGoalPages, d.dailyGoalPages),
    dailyGoalMinutes: pickAmount(DAILY_GOAL_MINUTES, obj.dailyGoalMinutes, d.dailyGoalMinutes),
    reminderTime:
      typeof obj.reminderTime === "string" && REMINDER_TIMES.includes(obj.reminderTime)
        ? obj.reminderTime
        : d.reminderTime,
    reminderDays: parseReminderDays(obj.reminderDays),
    reminderSkipIfRead: bool(obj.reminderSkipIfRead, d.reminderSkipIfRead),
    monthlyEmail: bool(obj.monthlyEmail, d.monthlyEmail),
    emailAddress: parseEmailAddress(obj.emailAddress),
    emailConfirmed: parseEmailAddress(obj.emailConfirmed),
    monthlyEmailSkipQuiet: bool(obj.monthlyEmailSkipQuiet, d.monthlyEmailSkipQuiet),
    emailSite: parseSiteOrigin(obj.emailSite),
    bookPageCards: parseBookPageCards(obj.bookPageCards),
    hiddenBookPageCards: pickList(BOOK_PAGE_CARDS, obj.hiddenBookPageCards),
    homeCards: parseHomeCards(obj.homeCards),
    // Never set means the cards a reader adds when they want them stay
    // hidden; an empty list is every card shown.
    hiddenHomeCards: Array.isArray(obj.hiddenHomeCards)
      ? pickList(HOME_CARDS, obj.hiddenHomeCards)
      : [...d.hiddenHomeCards],
    homeCardSizes: parseHomeCardSizes(obj.homeCardSizes),
    bookDescription: pick(BOOK_DESCRIPTIONS, obj.bookDescription, d.bookDescription),
    shelvesCard: pick(SHELVES_CARD_MODES, obj.shelvesCard, d.shelvesCard),
    findLinks: parseFindLinks(obj.findLinks),
    searchAlsoIn: pickList(SEARCH_FIELDS, obj.searchAlsoIn),
    shelfOrder: idList(obj.shelfOrder, MAX_ORDERED_IDS),
    hiddenShelves: idList(obj.hiddenShelves, MAX_ORDERED_IDS),
    savedViewOrder: idList(obj.savedViewOrder, MAX_ORDERED_IDS),
    // Hiding every status would leave the library with no tabs at all, so
    // that reads as hiding none.
    hiddenStatusTabs: hiddenStatusTabs.length < statuses.length ? hiddenStatusTabs : [],
    statusNames: parseStatusNames(obj.statusNames),
    customStatuses: parseCustomStatuses(obj.customStatuses),
    customFields: parseBookFields(obj.customFields),
    hiddenMoods: parseHiddenMoods(obj.hiddenMoods),
    customMoods: parseCustomMoods(obj.customMoods),
    statsPagesRead: pick(STATS_PAGES_READ, obj.statsPagesRead, d.statsPagesRead),
    statsStoppedBooks: pick(STATS_STOPPED_BOOKS, obj.statsStoppedBooks, d.statsStoppedBooks),
    statsAudiobooks: pick(STATS_AUDIOBOOKS, obj.statsAudiobooks, d.statsAudiobooks),
    statsPeriod: pick(STATS_PERIODS, obj.statsPeriod, d.statsPeriod),
    statsBreakdown: pick(STATS_BREAKDOWNS, obj.statsBreakdown, d.statsBreakdown),
    quotesOrder: pick(QUOTE_ORDERS, obj.quotesOrder, d.quotesOrder),
    quotesGroupByBook: bool(obj.quotesGroupByBook, d.quotesGroupByBook),
    backupReminder: pick(BACKUP_REMINDERS, obj.backupReminder, d.backupReminder),
    loanPeriod: pick(LOAN_PERIODS, obj.loanPeriod, d.loanPeriod),
    overdueReminder: bool(obj.overdueReminder, d.overdueReminder),
    roomStyle: pick(ROOM_STYLES, obj.roomStyle, d.roomStyle),
    roomWalls: pick(ROOM_WALLS, obj.roomWalls, d.roomWalls),
    roomWood: pick(ROOM_WOODS, obj.roomWood, d.roomWood),
    roomFabric: pick(ROOM_FABRICS, obj.roomFabric, d.roomFabric),
    roomHanging: pick(ROOM_HANGINGS, obj.roomHanging, d.roomHanging),
    roomPaper: pick(ROOM_PAPERS, obj.roomPaper, d.roomPaper),
    roomFloor: pick(ROOM_FLOORS, obj.roomFloor, d.roomFloor),
    roomCeiling: pick(ROOM_CEILINGS, obj.roomCeiling, d.roomCeiling),
    roomFireplace: pick(ROOM_FIREPLACES, obj.roomFireplace, d.roomFireplace),
    roomChair: pick(ROOM_CHAIRS, obj.roomChair, d.roomChair),
    roomRug: pick(ROOM_RUGS, obj.roomRug, d.roomRug),
    roomLamp: pick(ROOM_LAMPS, obj.roomLamp, d.roomLamp),
    roomBookcase: pick(ROOM_BOOKCASES, obj.roomBookcase, d.roomBookcase),
    roomOrnaments: pick(ROOM_ORNAMENTS, obj.roomOrnaments, d.roomOrnaments),
    roomOwn: parseRoomOwn(obj.roomOwn),
    roomWindows: pick(ROOM_WINDOWS, obj.roomWindows, d.roomWindows),
    roomPictures: pick(ROOM_PICTURES, obj.roomPictures, d.roomPictures),
    roomClimber: pick(ROOM_CLIMBERS, obj.roomClimber, d.roomClimber),
    roomGarden: pickList(ROOM_GARDEN, obj.roomGarden),
    roomSeason: pick(ROOM_SEASONS, obj.roomSeason, d.roomSeason),
    roomHoliday: pick(ROOM_HOLIDAYS, obj.roomHoliday, d.roomHoliday),
    roomCat: parseCatCoat(obj.roomCat),
    roomDog: parseDogCoat(obj.roomDog),
    roomLayout: parseRoomLayout(obj.roomLayout),
    roomAway: pickList(STOWABLE, obj.roomAway),
    roomRooms: pickList(ROOMS, obj.roomRooms),
    roomBeside: pickList(ROOMS, obj.roomBeside),
    roomExtras: pickList(EXTRAS, obj.roomExtras),
    roomCandle: bool(obj.roomCandle, d.roomCandle),
    avatarShown: bool(obj.avatarShown, d.avatarShown),
    avatar: parseAvatar(obj.avatar),
    avatarLooks: parseSavedLooks(obj.avatarLooks),
    avatarPet: parsePet(obj.avatarPet),
  };
}

/** A look's settings, each made valid; only the look's own keys, and only
 *  those it names. */
export function cleanLookPrefs(raw: unknown): Partial<LookPrefs> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const given = raw as Record<string, unknown>;
  const keys = LOOK_KEYS.filter((k) => k in given);
  // Only the look's keys go through, so a look can't carry looks.
  const parsed = parsePreferences(Object.fromEntries(keys.map((k) => [k, given[k]])));
  return Object.fromEntries(keys.map((k) => [k, parsed[k]])) as Partial<LookPrefs>;
}

/** Every setting a look sets when worn: its own, and how MyReads comes for
 *  the rest. */
export function lookPatch(prefs: Partial<LookPrefs>): Omit<LookPrefs, "ownAccent"> & Partial<LookPrefs> {
  // The reader's own colour stays theirs unless the look brings one.
  const base = Object.fromEntries(
    LOOK_KEYS.filter((k) => k !== "ownAccent").map((k) => [k, DEFAULT_PREFERENCES[k]]),
  ) as Omit<LookPrefs, "ownAccent">;
  return { ...base, ...cleanLookPrefs(prefs) };
}

/** The look settings set otherwise than MyReads comes: what a saved or
 *  shared look keeps (wearing it puts the rest back with lookPatch). */
export function lookOf(prefs: Omit<LookPrefs, "ownAccent"> & Partial<LookPrefs>): Partial<LookPrefs> {
  return Object.fromEntries(
    LOOK_KEYS.filter(
      (k) =>
        prefs[k] !== undefined &&
        prefs[k] !== DEFAULT_PREFERENCES[k] &&
        (k !== "ownAccent" || prefs.accent === "own"),
    ).map((k) => [k, prefs[k]]),
  ) as Partial<LookPrefs>;
}

export const MAX_FAVOURITE_THEMES = 40;

/** Starred themes, checked: themes that exist (built in, or the reader's
 *  own), each once, at most MAX_FAVOURITE_THEMES. */
function parseFavouriteThemes(raw: unknown, own: OwnTheme[]): string[] {
  if (!Array.isArray(raw)) return [];
  const known = new Set([...THEMES.map((t) => t.id), ...own.map((t) => t.id)]);
  const out: string[] = [];
  for (const id of raw) {
    if (typeof id === "string" && known.has(id) && !out.includes(id)) out.push(id);
    if (out.length >= MAX_FAVOURITE_THEMES) break;
  }
  return out;
}

/** The reader's looks, checked: at most MAX_LOOKS, no id twice. A look whose
 *  theme is gone (an own theme deleted) keeps its settings and loses only
 *  the theme (""), so wearing it leaves the theme as it is. */
function parseLooks(raw: unknown, own: OwnThemeRef[]): SavedLook[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedLook[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (out.length >= MAX_LOOKS) break;
    if (!item || typeof item !== "object") continue;
    const l = item as Record<string, unknown>;
    if (typeof l.id !== "string" || !LOOK_ID.test(l.id) || seen.has(l.id)) continue;
    seen.add(l.id);
    const theme = typeof l.theme === "string" ? parseThemeSetting(l.theme, own) : null;
    out.push({
      id: l.id,
      name: cleanLookName(l.name),
      theme: theme ? serializeThemeSetting(theme) : "",
      prefs: cleanLookPrefs(l.prefs),
    });
  }
  return out;
}

/** An http(s) origin, "https://books.example.com", or "". */
export function parseSiteOrigin(raw: unknown): string {
  if (typeof raw !== "string" || !raw) return "";
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : "";
  } catch {
    return "";
  }
}

/** Where each start page lives. */
export const START_PAGE_PATHS: Record<StartPage, string> = {
  library: "/books",
  stats: "/stats",
  add: "/books/new",
  reading: "/reading",
};

/** The zone this server runs in — what reading days used to be counted in,
 *  and still are until the reader's own zone is known. */
export function serverTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

/** The fields of `patch` that are real preferences, each made valid the same
 *  way parsePreferences would. Unknown keys are dropped, so a save can only
 *  ever write keys this file knows about. */
export function cleanPreferencesPatch(
  patch: unknown,
  /** What the account has stored, for a setting that is checked against
   *  another: part themes naming one of the reader's own themes. */
  stored?: Partial<Pick<Preferences, "ownThemes">>,
): Partial<Preferences> {
  if (!patch || typeof patch !== "object") return {};
  const keys = Object.keys(patch).filter((k) => k in DEFAULT_PREFERENCES) as (keyof Preferences)[];
  const parsed = parsePreferences({ ...DEFAULT_PREFERENCES, ...stored, ...patch });
  const out: Partial<Preferences> = {};
  for (const k of keys) (out as Record<string, unknown>)[k] = parsed[k];
  return out;
}
