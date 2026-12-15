import type { Preferences } from "@/lib/preferences";

/**
 * Styles: one click that sets the app's small touches, animations and
 * sounds together (Preferences > Look > Style). A style never touches the
 * theme, accent, background, fonts, text size or anything that isn't a
 * matter of taste in how lively the app is, and it changes nothing until
 * it's picked: an account keeps whatever it has, and the Style card says
 * which style that is, or that it's a mix of the reader's own.
 *
 * Each style lists a value per setting. A list means any of those values
 * fits the style (a ribbon of any colour is still a ribbon), and picking
 * the style sets the first of them only where the setting has none of
 * them. A setting a style leaves out is left as it is.
 */

export const STYLE_PRESETS = ["simple", "calm", "standard", "cosy", "everything"] as const;
export type StylePreset = (typeof STYLE_PRESETS)[number];

/** The settings a style can change, in the order the Look and the
 *  Motion and sound pages show them. */
export const STYLE_KEYS = [
  "coverArt",
  "coverTone",
  "progressRibbon",
  "spineFill",
  "upNextLook",
  "shelfWear",
  "dogEars",
  "giltEdges",
  "starFinish",
  "bookplate",
  "waxSeal",
  "coverShadows",
  "dividers",
  "rowEdges",
  "timeOfDay",
  "bookBackdrop",
  "typography",
  "ownWords",
  "writingPaper",
  "roomCandle",
  "pageChange",
  "tabChange",
  "cardGlide",
  "rollingNumbers",
  "timerLook",
  "bookOpening",
  "celebration",
  "finishPages",
  "backgroundMotion",
  "coverTilt",
  "inkStats",
  "sounds",
] as const satisfies readonly (keyof Preferences)[];
export type StyleKey = (typeof STYLE_KEYS)[number];

type Fits<K extends StyleKey> = Preferences[K] | readonly [Preferences[K], ...Preferences[K][]];
export type StyleValues = { [K in StyleKey]?: Fits<K> };

const RIBBON = ["crimson", "navy", "green", "gold"] as const;
const CELEBRATE = ["confetti", "fireworks", "sparkles", "petals"] as const;
const WAX = ["red", "green", "blue", "black", "gold"] as const;

/** Every touch on, as MyReads comes. The other styles start from it. */
const TOUCHES = {
  progressRibbon: RIBBON,
  spineFill: "on",
  upNextLook: "pile",
  shelfWear: "on",
  dogEars: "on",
  giltEdges: "on",
  bookplate: "on",
  coverShadows: "soft",
  dividers: "ornament",
  rowEdges: "fade",
  timeOfDay: "on",
  bookBackdrop: "cover",
  writingPaper: "lined",
  roomCandle: true,
} as const satisfies StyleValues;

/** Every animation on, as MyReads comes. */
const MOVING = {
  pageChange: "turn",
  tabChange: "fade",
  cardGlide: "on",
  rollingNumbers: "on",
  timerLook: "hourglass",
  bookOpening: "open",
  celebration: CELEBRATE,
  finishPages: "on",
  backgroundMotion: "moving",
  coverTilt: "on",
  inkStats: "on",
} as const satisfies StyleValues;

export const STYLE_VALUES: Record<StylePreset, StyleValues> = {
  simple: {
    coverArt: ["drawn", "plain"],
    coverTone: "full",
    progressRibbon: "bar",
    spineFill: "off",
    upNextLook: "covers",
    shelfWear: "off",
    dogEars: "off",
    giltEdges: "off",
    starFinish: "plain",
    bookplate: "off",
    waxSeal: "off",
    coverShadows: "off",
    dividers: "plain",
    rowEdges: "cut",
    timeOfDay: "off",
    bookBackdrop: "plain",
    typography: "plain",
    ownWords: "printed",
    writingPaper: "plain",
    roomCandle: false,
    pageChange: "fade",
    tabChange: "off",
    cardGlide: "off",
    rollingNumbers: "off",
    timerLook: "dot",
    bookOpening: "fly",
    celebration: "off",
    finishPages: "off",
    backgroundMotion: "still",
    coverTilt: "off",
    inkStats: "off",
    sounds: "off",
  },
  calm: {
    coverArt: ["drawn", "cloth", "marbled"],
    coverTone: "soft",
    ...TOUCHES,
    pageChange: "fade",
    tabChange: "fade",
    cardGlide: "on",
    rollingNumbers: "off",
    timerLook: "dot",
    bookOpening: "fly",
    celebration: ["sparkles", "petals"],
    finishPages: "off",
    backgroundMotion: "still",
    coverTilt: "off",
    inkStats: "off",
    sounds: "off",
  },
  standard: {
    coverArt: ["drawn", "cloth", "marbled"],
    coverTone: "full",
    ...TOUCHES,
    starFinish: "plain",
    waxSeal: "off",
    typography: "plain",
    ownWords: "printed",
    ...MOVING,
    sounds: "off",
  },
  cosy: {
    coverArt: ["cloth", "marbled"],
    coverTone: "full",
    ...TOUCHES,
    starFinish: "gilt",
    waxSeal: WAX,
    typography: ["bookish", "illuminated"],
    ownWords: ["pencil", "ink"],
    ...MOVING,
    celebration: ["sparkles", "petals", "confetti", "fireworks"],
    coverTilt: "off",
    sounds: "on",
  },
  everything: {
    coverArt: ["cloth", "drawn", "marbled"],
    coverTone: "full",
    ...TOUCHES,
    starFinish: "gilt",
    waxSeal: WAX,
    typography: ["bookish", "illuminated"],
    ownWords: ["ink", "pencil"],
    ...MOVING,
    sounds: "on",
  },
};

export const STYLE_LABELS: Record<StylePreset, { name: string; blurb: string }> = {
  simple: {
    name: "Simple",
    blurb: "Just the books: no touches, no sound, and only a quick fade between pages.",
  },
  calm: {
    name: "Calm",
    blurb: "Every touch, but nothing jumps: softened covers, soft fades, still backgrounds, no sound.",
  },
  standard: {
    name: "Standard",
    blurb: "How MyReads comes: every touch and animation, and no sound.",
  },
  cosy: {
    name: "Cosy",
    blurb: "Like a printed book: clothbound covers, set type, notes in pencil, page turns and soft sounds.",
  },
  everything: {
    name: "Everything on",
    blurb: "Every touch, every animation and every sound.",
  },
};

function fits<K extends StyleKey>(value: Preferences[K], want: Fits<K>): boolean {
  return Array.isArray(want) ? want.includes(value) : value === want;
}

function first<K extends StyleKey>(want: Fits<K>): Preferences[K] {
  return (Array.isArray(want) ? want[0] : want) as Preferences[K];
}

/** What picking `style` changes: only the settings that don't already fit
 *  it. Empty when the account has that style already. */
export function stylePatch(prefs: Preferences, style: StylePreset): Partial<Preferences> {
  const values = STYLE_VALUES[style];
  const patch: Partial<Preferences> = {};
  for (const key of STYLE_KEYS) {
    const want = values[key] as Fits<typeof key> | undefined;
    if (want === undefined || fits(prefs[key], want)) continue;
    (patch as Record<string, unknown>)[key] = first(want);
  }
  return patch;
}

/** The style the account's settings fit, or null for a mix of its own. */
export function currentStyle(prefs: Preferences): StylePreset | null {
  return STYLE_PRESETS.find((s) => Object.keys(stylePatch(prefs, s)).length === 0) ?? null;
}

/** For a mix of the reader's own: the style it's nearest, and how many
 *  settings away. The earlier style wins a tie. */
export function nearestStyle(prefs: Preferences): { style: StylePreset; away: number } {
  let best = { style: STYLE_PRESETS[0] as StylePreset, away: Infinity };
  for (const style of STYLE_PRESETS) {
    const away = Object.keys(stylePatch(prefs, style)).length;
    if (away < best.away) best = { style, away };
  }
  return best;
}

/** The values a patch is about to replace, to put them back (Undo). */
export function undoPatch(prefs: Preferences, patch: Partial<Preferences>): Partial<Preferences> {
  const undo: Partial<Preferences> = {};
  for (const key of Object.keys(patch) as (keyof Preferences)[]) {
    (undo as Record<string, unknown>)[key] = prefs[key];
  }
  return undo;
}

/** The value each setting has when it's doing nothing extra. */
const QUIET: { [K in StyleKey]: Preferences[K] } = {
  coverArt: "drawn",
  coverTone: "full",
  progressRibbon: "bar",
  spineFill: "off",
  upNextLook: "covers",
  shelfWear: "off",
  dogEars: "off",
  giltEdges: "off",
  starFinish: "plain",
  bookplate: "off",
  waxSeal: "off",
  coverShadows: "off",
  dividers: "plain",
  rowEdges: "cut",
  timeOfDay: "off",
  bookBackdrop: "plain",
  typography: "plain",
  ownWords: "printed",
  writingPaper: "plain",
  roomCandle: false,
  pageChange: "fade",
  tabChange: "off",
  cardGlide: "off",
  rollingNumbers: "off",
  timerLook: "dot",
  bookOpening: "fly",
  celebration: "off",
  finishPages: "off",
  backgroundMotion: "still",
  coverTilt: "off",
  inkStats: "off",
  sounds: "off",
};

/** Which of the three gauges on a style's card each setting fills. Cover
 *  colours fills none: softened covers make a style quieter, not livelier. */
const GAUGE_OF: Record<StyleKey, "touches" | "motion" | "sound" | null> = {
  coverArt: "touches",
  coverTone: null,
  progressRibbon: "touches",
  spineFill: "touches",
  upNextLook: "touches",
  shelfWear: "touches",
  dogEars: "touches",
  giltEdges: "touches",
  starFinish: "touches",
  bookplate: "touches",
  waxSeal: "touches",
  coverShadows: "touches",
  dividers: "touches",
  rowEdges: "touches",
  timeOfDay: "touches",
  bookBackdrop: "touches",
  typography: "touches",
  ownWords: "touches",
  writingPaper: "touches",
  roomCandle: "touches",
  pageChange: "motion",
  tabChange: "motion",
  cardGlide: "motion",
  rollingNumbers: "motion",
  timerLook: "motion",
  bookOpening: "motion",
  celebration: "motion",
  finishPages: "motion",
  backgroundMotion: "motion",
  coverTilt: "motion",
  inkStats: "motion",
  sounds: "sound",
};

export const GAUGE_STEPS = 4;

/** How much of each kind a style turns on, in steps of 0 to GAUGE_STEPS:
 *  the share of its settings that do something extra, rounded down, so
 *  only a style with every one of them on fills a gauge. Worked out from
 *  the style itself, so the card can't say more than it does. */
export function styleGauges(style: StylePreset): Record<"touches" | "motion" | "sound", number> {
  const values = STYLE_VALUES[style];
  const on = { touches: 0, motion: 0, sound: 0 };
  const all = { touches: 0, motion: 0, sound: 0 };
  for (const key of STYLE_KEYS) {
    const gauge = GAUGE_OF[key];
    if (gauge === null) continue;
    all[gauge] += 1;
    const want = values[key];
    if (want !== undefined && first(want as Fits<typeof key>) !== QUIET[key]) on[gauge] += 1;
  }
  const step = (g: keyof typeof on) => Math.floor((on[g] / all[g]) * GAUGE_STEPS);
  return { touches: step("touches"), motion: step("motion"), sound: step("sound") };
}
