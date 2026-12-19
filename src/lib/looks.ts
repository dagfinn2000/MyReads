import type { Preferences } from "@/lib/preferences";

/**
 * Looks: the whole of how MyReads looks, kept together under a name (Look >
 * Looks). A look is a theme setting (one theme, or a light and a dark pair)
 * and the settings of Look's Colours and page, Covers and books and Text
 * sections. Wearing one sets them all at once; a setting the look doesn't
 * name goes back to how MyReads comes.
 *
 * The reader's own are saved from what they wear (Preferences.looks), and
 * the gallery below holds looks made to go together, each a theme with
 * faces, a background and the touches that suit it.
 */

/** The settings a look keeps. Not motion, sound, the reader's own CSS or
 *  the themes for parts of the app, which are about where and how much
 *  rather than how things look. */
export const LOOK_KEYS = [
  "accent",
  // Kept with a look only while its accent is "own" (lookOf), and left as
  // it is by a look without one (lookPatch).
  "ownAccent",
  "background",
  "cardStyle",
  "corners",
  "spacing",
  "dividers",
  "rowEdges",
  "timeOfDay",
  "bookBackdrop",
  "coverTone",
  "coverArt",
  "progressRibbon",
  "spineFill",
  "upNextLook",
  "shelfWood",
  "shelfWear",
  "dogEars",
  "giltEdges",
  "starFinish",
  "bookplate",
  "waxSeal",
  "coverShadows",
  "textSize",
  "bodyFont",
  "headingFont",
  "longTextFont",
  "typography",
  "ownWords",
  "writingPaper",
] as const satisfies readonly (keyof Preferences)[];

export type LookKey = (typeof LOOK_KEYS)[number];
export type LookPrefs = Pick<Preferences, LookKey>;

/** A look of the reader's own. */
export type SavedLook = {
  /** "look-" and eight letters or digits. */
  id: string;
  name: string;
  /** A stored theme setting (lib/themes.ts), maybe one of the reader's own
   *  themes. */
  theme: string;
  prefs: Partial<LookPrefs>;
};

/** A look from the gallery. */
export type GalleryLook = {
  id: string;
  name: string;
  /** A line on what it's like. */
  blurb: string;
  theme: string;
  prefs: Partial<LookPrefs>;
};

export const MAX_LOOKS = 20;
export const LOOK_NAME_MAX = 40;
export const LOOK_ID = /^look-[a-z0-9]{8}$/;

export function newLookId(): string {
  const letters = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return "look-" + [...bytes].map((b) => letters[b % letters.length]).join("");
}

export function cleanLookName(raw: unknown): string {
  const name = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().slice(0, LOOK_NAME_MAX).trim() : "";
  return name || "My look";
}

/**
 * Looks made to go together. Each names only what it changes; wearing one
 * puts everything else in its sections back to how MyReads comes.
 */
export const LOOK_GALLERY: GalleryLook[] = [
  {
    id: "antiquarian",
    name: "Antiquarian",
    blurb: "Leather, gilt and old type, like a rare-books room.",
    theme: "chesterfield",
    prefs: {
      background: "leather",
      coverArt: "marbled",
      shelfWood: "mahogany",
      starFinish: "gilt",
      waxSeal: "red",
      typography: "illuminated",
      headingFont: "cormorant",
      longTextFont: "libre-caslon-text",
    },
  },
  {
    id: "nordic",
    name: "Nordic",
    blurb: "Pale oak, white walls and one quiet blue.",
    theme: "pebble",
    prefs: {
      accent: "sky",
      cardStyle: "flat",
      coverTone: "soft",
      shelfWood: "oak",
      progressRibbon: "navy",
      dividers: "plain",
      bodyFont: "manrope",
      headingFont: "jost",
      bookplate: "off",
    },
  },
  {
    id: "kyoto",
    name: "Kyoto",
    blurb: "Rice paper, brush-black ink and a red seal.",
    theme: "washi",
    prefs: {
      background: "ricepaper",
      coverArt: "cloth",
      waxSeal: "red",
      dividers: "plain",
      headingFont: "spectral",
      longTextFont: "spectral",
      ownWords: "ink",
      writingPaper: "plain",
    },
  },
  {
    id: "midnight-study",
    name: "Midnight study",
    blurb: "A lamp-lit desk, gold on dark wood, late into the night.",
    theme: "lamplight",
    prefs: {
      shelfWood: "walnut",
      progressRibbon: "gold",
      starFinish: "gilt",
      waxSeal: "gold",
      typography: "bookish",
      headingFont: "newsreader",
      longTextFont: "newsreader",
    },
  },
  {
    id: "margins",
    name: "In the margins",
    blurb: "A school notebook, pencil notes and covers drawn by hand.",
    theme: "notebook",
    prefs: {
      dividers: "plain",
      progressRibbon: "navy",
      ownWords: "pencil",
      headingFont: "kalam",
    },
  },
  {
    id: "swiss",
    name: "Swiss",
    blurb: "A strict grid, square corners and one red.",
    theme: "light",
    prefs: {
      accent: "rose",
      corners: "square",
      cardStyle: "flat",
      dividers: "plain",
      rowEdges: "cut",
      coverShadows: "off",
      progressRibbon: "bar",
      shelfWear: "off",
      dogEars: "off",
      bookplate: "off",
      bodyFont: "libre-franklin",
      headingFont: "libre-franklin",
    },
  },
  {
    id: "seaside",
    name: "Seaside",
    blurb: "Sand, sea glass and a book for the beach.",
    theme: "dunes",
    prefs: {
      accent: "teal",
      cardStyle: "frosted",
      corners: "round",
      shelfWood: "white",
      progressRibbon: "navy",
      bodyFont: "outfit",
      headingFont: "dm-serif",
    },
  },
  {
    id: "seventies",
    name: "Seventies den",
    blurb: "Walnut, mustard and soft, round type.",
    theme: "seventies",
    prefs: {
      corners: "round",
      coverArt: "cloth",
      shelfWood: "walnut",
      progressRibbon: "gold",
      waxSeal: "gold",
      headingFont: "young-serif",
    },
  },
  {
    id: "botanist",
    name: "Botanist",
    blurb: "Pressed flowers, copperplate and green ink.",
    theme: "herbarium",
    prefs: {
      coverArt: "cloth",
      shelfWood: "oak",
      progressRibbon: "green",
      waxSeal: "green",
      typography: "bookish",
      headingFont: "cormorant",
      longTextFont: "lora",
      ownWords: "ink",
    },
  },
  {
    id: "jazz-age",
    name: "Jazz age",
    blurb: "Gold on black, fans and sunbursts.",
    theme: "art-deco",
    prefs: {
      corners: "square",
      starFinish: "gilt",
      progressRibbon: "gold",
      waxSeal: "gold",
      headingFont: "poiret-one",
      bodyFont: "josefin",
    },
  },
  {
    id: "cabin",
    name: "Cabin in the woods",
    blurb: "Birch trees by day, fireflies by night.",
    theme: "auto:birchwood:wildwood",
    prefs: {
      coverArt: "cloth",
      shelfWood: "oak",
      progressRibbon: "green",
      typography: "bookish",
      headingFont: "vollkorn",
      longTextFont: "vollkorn",
    },
  },
  {
    id: "green-screen",
    name: "Green screen",
    blurb: "A terminal, and nothing else.",
    theme: "terminal",
    prefs: {
      dividers: "plain",
      coverShadows: "off",
      progressRibbon: "bar",
      shelfWear: "off",
      dogEars: "off",
      bookplate: "off",
    },
  },
  {
    id: "gentle",
    name: "Easy on the eyes",
    blurb: "Warm paper by day, a soft night without blue, bigger letters.",
    theme: "auto:sepia-light:night-light",
    prefs: {
      textSize: "large",
      coverTone: "soft",
      dividers: "plain",
      bodyFont: "hyperlegible",
    },
  },
];

/** What a look's settings are, in a few words each, the ones that change
 *  most first: for the line under a look. */
const HIGHLIGHTS: { [K in LookKey]?: Partial<Record<string, string>> } = {
  coverArt: { marbled: "marbled covers", cloth: "cloth covers", plain: "plain covers" },
  typography: { illuminated: "illuminated capitals", bookish: "book typography" },
  ownWords: { pencil: "pencil notes", ink: "notes in ink" },
  giltEdges: { on: "gilt edges" },
  waxSeal: { red: "red wax seals", green: "green wax seals", blue: "blue wax seals", black: "black wax seals", gold: "gold wax seals" },
  shelfWood: { oak: "oak shelves", walnut: "walnut shelves", mahogany: "mahogany shelves", white: "white shelves" },
  background: {
    leather: "leather behind",
    ricepaper: "rice paper behind",
    linen: "linen behind",
    grain: "paper grain behind",
    stars: "stars behind",
    snow: "falling snow",
    rain: "falling rain",
  },
  textSize: { large: "larger text", larger: "largest text" },
  coverTone: { soft: "softened covers" },
  cardStyle: { frosted: "frosted cards", raised: "raised cards" },
  corners: { square: "square corners", round: "round corners" },
  progressRibbon: { crimson: "crimson ribbons", navy: "navy ribbons", green: "green ribbons", gold: "gold ribbons" },
};

export function lookHighlights(prefs: Partial<LookPrefs>, max = 4): string[] {
  const out: string[] = [];
  for (const key of Object.keys(HIGHLIGHTS) as LookKey[]) {
    const value = prefs[key];
    const words = value !== undefined ? HIGHLIGHTS[key]?.[String(value)] : undefined;
    if (words) out.push(words);
    if (out.length >= max) break;
  }
  return out;
}

/* ── Sharing ────────────────────────────────────────────────────────────── */

export const LOOK_SHARE_PREFIX = "MYREADS-LOOK-1:";

/** What a shared look carries: its name, theme setting and settings, and
 *  the colours of any of the sharer's own themes it wears, so the
 *  reader who pastes it gets those themes too. */
export type SharedLook = {
  name: string;
  theme: string;
  prefs: Record<string, unknown>;
  ownThemes: { id: string; name: string; page: string; card: string; text: string; accent: string }[];
};

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(code: string): string {
  const binary = atob(code.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

export function lookShareCode(look: SharedLook): string {
  return LOOK_SHARE_PREFIX + toBase64Url(JSON.stringify(look));
}

/** A pasted code → the look as sent, not yet checked (the caller makes its
 *  settings and themes safe), or null. */
export function readLookShareCode(raw: string): SharedLook | null {
  const code = raw.replace(/\s+/g, "");
  const at = code.toUpperCase().indexOf(LOOK_SHARE_PREFIX);
  if (at < 0) return null;
  try {
    const parsed: unknown = JSON.parse(fromBase64Url(code.slice(at + LOOK_SHARE_PREFIX.length)));
    if (!parsed || typeof parsed !== "object") return null;
    const o = parsed as Record<string, unknown>;
    if (typeof o.theme !== "string" || !o.prefs || typeof o.prefs !== "object" || Array.isArray(o.prefs)) return null;
    return {
      name: cleanLookName(o.name),
      theme: o.theme.slice(0, 1200),
      prefs: o.prefs as Record<string, unknown>,
      ownThemes: Array.isArray(o.ownThemes) ? (o.ownThemes as SharedLook["ownThemes"]).slice(0, 4) : [],
    };
  } catch {
    return null;
  }
}
