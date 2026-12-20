/**
 * Themes of the reader's own (Look > Theme > Your own themes), made in the
 * theme studio (components/theme-studio.tsx).
 *
 * A theme starts from four colours: the page, the cards, the text and the
 * accent. It can bring more, as the built-in themes do: any of the other
 * colours set by hand (quiet text, headings, lines, menus, a top bar of its
 * own colour, charts...), a picture behind the page (soft glows, a
 * gradient, dots, a grid or ruled lines), cards and menus under glass, its
 * own corners and card shadows, and faces for its headings and text.
 *
 * Only what the reader picked is kept (Preferences.ownThemes). Everything
 * a built-in theme's block in globals.css sets is worked out from it here,
 * the same way each time, and written into the page as CSS (ownThemesCss):
 * a `[data-theme="own-…"]` block like a built-in theme's, with the rules
 * for glass, outlines and the like hung off its `theme-is-own-…` class, so
 * the palette menu, Match system, Only on this device and the themes for
 * parts of the app all take it like any other.
 *
 * How hard the colours are held to being readable is the reader's to say
 * (`contrast`): the easiest (text 7:1 on everything it sits on, as WCAG's
 * AAA asks; the first own themes all are), easy (4.5:1, AA, which any page
 * colour can carry), or exactly the colours picked. A colour that falls
 * short keeps its hue and moves only as far as it must (lib/colour.ts
 * readableOn).
 */

import { contrast, hexOklch, isHex, luminance, mix, oklchHex, over, parseHex, readableOn, withAlpha } from "@/lib/colour";
import { fontById, fontFamily, type FontSlot } from "@/lib/fonts";

/** How readable the theme is held: "aaa" text 7:1 and the rest 4.5:1,
 *  "aa" everything 4.5:1, "off" exactly as picked. */
export const OWN_CONTRASTS = ["aaa", "aa", "off"] as const;
export type OwnContrast = (typeof OWN_CONTRASTS)[number];

/** The colours beyond the four that a reader can set by hand. Left out,
 *  each is worked out from the four. */
export const EXTRA_SLOTS = [
  "muted",
  "headings",
  "border",
  "soft",
  "hover",
  "menu",
  "bar",
  "onAccent",
  "danger",
  "ring",
  "chart1",
  "chart2",
  "chart3",
  "chart4",
  "chart5",
] as const;
export type ExtraSlot = (typeof EXTRA_SLOTS)[number];

/** Pictures behind the page. None is the reader's own Background
 *  (Preferences), which then shows behind the theme as behind any other. */
export const BACKGROUND_KINDS = ["glow", "gradient", "dots", "grid", "lines"] as const;
export type BackgroundKind = (typeof BACKGROUND_KINDS)[number];
export const GRADIENT_DIRECTIONS = ["down", "diagonal", "across", "middle"] as const;
export type GradientDirection = (typeof GRADIENT_DIRECTIONS)[number];

export type OwnBackground = {
  kind: BackgroundKind;
  /** The picture's colour: a glow's light, a gradient's far end, a
   *  pattern's ink. */
  colour: string;
  /** 0-100: how strongly it shows over the page. */
  strength: number;
  /** A gradient's way across the page. */
  direction?: GradientDirection;
};

export type OwnGlass = {
  /** 10-90: how much of what's behind shows through a card. */
  clarity: number;
  /** Blurs what's behind the cards, as frosted glass does. */
  frost: boolean;
  /** Menus, lists and dialogs under blurred glass too. */
  menus: boolean;
  /** The top bar too. */
  bar: boolean;
  /** 0-100: the light caught on each pane's rim. */
  edge: number;
};

/** Card shadows: none is the app's soft one. */
export const CARD_LOOKS = ["flat", "floating", "outlined"] as const;
export type CardLook = (typeof CARD_LOOKS)[number];

/** Corners, in CSS pixels: 0 square to 28 very round. */
export const CORNERS_MAX = 28;
/** The app's own corners (0.625rem). */
export const USUAL_CORNERS = 10;

/** Everything that makes a theme look the way it does: its four colours
 *  and whatever more the reader set. */
export type OwnThemeLook = {
  page: string;
  card: string;
  text: string;
  accent: string;
  /** Left out: "aaa", which every theme made before there was a choice
   *  is. */
  contrast?: OwnContrast;
  more?: Partial<Record<ExtraSlot, string>>;
  background?: OwnBackground;
  glass?: OwnGlass;
  corners?: number;
  cards?: CardLook;
  /** Faces from lib/fonts.ts. The reader's own picks in Preferences ›
   *  Text win over these, as over a built-in theme's. */
  headingFont?: string;
  bodyFont?: string;
};

export type OwnTheme = OwnThemeLook & {
  /** "own-" and eight letters or digits. */
  id: string;
  name: string;
};

export type OwnThemeMode = "light" | "dark";

/** What the pre-paint script and the palette menu need of an own theme:
 *  its id, whether it is light or dark, its page colour, for the
 *  browser's title bar, and whether it brings a picture behind the page
 *  (which then covers the reader's Background, as a built-in theme's
 *  does). */
export type OwnThemeRef = { id: string; mode: OwnThemeMode; page: string; background?: true };

export const MAX_OWN_THEMES = 24;
export const OWN_THEME_NAME_MAX = 40;
export const OWN_THEME_ID = /^own-[a-z0-9]{8}$/;
/** What a theme being made is shown as while it's tried on the whole page,
 *  before it's saved (components/theme-studio.tsx). */
export const DRAFT_THEME_ID = "own-draft000";

/** A new id, from the browser's or server's random numbers. */
export function newOwnThemeId(): string {
  const letters = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return "own-" + [...bytes].map((b) => letters[b % letters.length]).join("");
}

/** A name as kept: single spaces, at most OWN_THEME_NAME_MAX characters,
 *  and never empty. */
export function cleanThemeName(raw: unknown): string {
  const name = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().slice(0, OWN_THEME_NAME_MAX).trim() : "";
  return name || "My theme";
}

const hexOf = (value: unknown): string | null => {
  const hex = typeof value === "string" ? value.toLowerCase() : value;
  return isHex(hex) ? hex : null;
};

const whole = (value: unknown, min: number, max: number): number | null =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : null;

const oneOf = <T extends string>(list: readonly T[], value: unknown): T | null =>
  typeof value === "string" && (list as readonly string[]).includes(value) ? (value as T) : null;

/** A face for a slot, if lib/fonts.ts offers it there. */
const faceFor = (slot: FontSlot, value: unknown): string | null => {
  const font = typeof value === "string" ? fontById(value) : undefined;
  return font && (!font.slots || font.slots.includes(slot)) ? font.id : null;
};

/**
 * Everything beyond the four colours, checked: what isn't one of the
 * choices there are is dropped, numbers are held to their range, and what
 * is the same as leaving it out is left out, so a stored theme says only
 * what was picked.
 */
export function cleanLook(raw: Record<string, unknown>): Omit<OwnThemeLook, "page" | "card" | "text" | "accent"> {
  const out: Omit<OwnThemeLook, "page" | "card" | "text" | "accent"> = {};
  const level = oneOf(OWN_CONTRASTS, raw.contrast);
  if (level && level !== "aaa") out.contrast = level;
  if (raw.more && typeof raw.more === "object" && !Array.isArray(raw.more)) {
    const more: Partial<Record<ExtraSlot, string>> = {};
    for (const slot of EXTRA_SLOTS) {
      const hex = hexOf((raw.more as Record<string, unknown>)[slot]);
      if (hex) more[slot] = hex;
    }
    if (Object.keys(more).length > 0) out.more = more;
  }
  if (raw.background && typeof raw.background === "object") {
    const b = raw.background as Record<string, unknown>;
    const kind = oneOf(BACKGROUND_KINDS, b.kind);
    const colour = hexOf(b.colour);
    const strength = whole(b.strength, 0, 100);
    if (kind && colour && strength !== null) {
      out.background = { kind, colour, strength };
      const direction = oneOf(GRADIENT_DIRECTIONS, b.direction);
      if (kind === "gradient" && direction && direction !== "down") out.background.direction = direction;
    }
  }
  if (raw.glass && typeof raw.glass === "object") {
    const g = raw.glass as Record<string, unknown>;
    out.glass = {
      clarity: whole(g.clarity, 10, 90) ?? 45,
      frost: g.frost === true,
      menus: g.menus !== false,
      bar: g.bar !== false,
      edge: whole(g.edge, 0, 100) ?? 60,
    };
  }
  const corners = whole(raw.corners, 0, CORNERS_MAX);
  if (corners !== null && corners !== USUAL_CORNERS) out.corners = corners;
  const cards = oneOf(CARD_LOOKS, raw.cards);
  if (cards) out.cards = cards;
  const heading = faceFor("heading", raw.headingFont);
  if (heading) out.headingFont = heading;
  const body = faceFor("body", raw.bodyFont);
  if (body) out.bodyFont = body;
  return out;
}

/** A look as kept: the four colours in lower case and the rest checked
 *  (cleanLook), or null when one of the four isn't a colour. */
export function cleanThemeLook(raw: unknown): OwnThemeLook | null {
  if (!raw || typeof raw !== "object") return null;
  const t = raw as Record<string, unknown>;
  const [page, card, text, accent] = [t.page, t.card, t.text, t.accent].map(hexOf);
  if (!page || !card || !text || !accent) return null;
  return { page, card, text, accent, ...cleanLook(t) };
}

/** Stored JSON → the reader's own themes, each checked; at most
 *  MAX_OWN_THEMES, and no id twice. */
export function parseOwnThemes(raw: unknown): OwnTheme[] {
  if (!Array.isArray(raw)) return [];
  const out: OwnTheme[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (out.length >= MAX_OWN_THEMES) break;
    if (!item || typeof item !== "object") continue;
    const t = item as Record<string, unknown>;
    if (typeof t.id !== "string" || !OWN_THEME_ID.test(t.id) || t.id === DRAFT_THEME_ID || seen.has(t.id)) continue;
    const look = cleanThemeLook(t);
    if (!look) continue;
    seen.add(t.id);
    out.push({ id: t.id, name: cleanThemeName(t.name), ...look });
  }
  return out;
}

/** The parts of a theme that make its look, in one order, for telling
 *  whether two themes look the same whatever their names. */
export function lookKey(t: OwnThemeLook): string {
  const { page, card, text, accent } = t;
  return JSON.stringify([page, card, text, accent, cleanLook(t as unknown as Record<string, unknown>)]);
}

/** Whether a theme brings anything beyond its four colours. */
export function hasMore(t: OwnThemeLook): boolean {
  return Object.keys(cleanLook(t as unknown as Record<string, unknown>)).length > 0;
}

/**
 * Light or dark. Held to the easiest reading, by the page: a page at or
 * above the middle of OKLCH lightness is light. Otherwise by the text the
 * reader picked: dark text on the page is a light theme, light text a dark
 * one (by the page again when the two are too close to tell).
 */
export function ownThemeMode(t: Pick<OwnThemeLook, "page"> & Partial<Pick<OwnThemeLook, "text" | "contrast">>): OwnThemeMode {
  const byPage: OwnThemeMode = hexOklch(t.page)[0] >= 0.6 ? "light" : "dark";
  if ((t.contrast ?? "aaa") === "aaa" || !t.text || contrast(t.text, t.page) < 2) return byPage;
  const lum = (hex: string) => luminance(parseHex(hex) ?? [0, 0, 0]);
  return lum(t.text) < lum(t.page) ? "light" : "dark";
}

/** The pages and cards the easiest reading allows: light ones no darker
 *  than this, dark ones no lighter, so text on them can always reach 7:1. */
const LIGHT_PAGE_MIN = 0.88;
const LIGHT_CARD_MIN = 0.86;
const DARK_PAGE_MAX = 0.3;
const DARK_CARD_MAX = 0.36;

/** A colour's lightness held to `min`-`max`, its hue kept. */
function held(hex: string, min: number, max: number): string {
  const [L, C, h] = hexOklch(hex);
  if (L >= min && L <= max) return hex;
  return oklchHex(Math.min(max, Math.max(min, L)), C, h);
}

/** The ratios the theme keeps to (WCAG AAA for text, AA for the rest). */
export const TEXT_RATIO = 7;
export const QUIET_RATIO = 4.5;
/** Lines and outlines a control needs to be seen by (WCAG 1.4.11). */
const EDGE_RATIO = 3;

/**
 * A colour behind text, for "easy" reading: moved, keeping its hue, only
 * as far as black text (on a light theme) or white (on a dark one) needs
 * to reach 4.5:1 on it, with a little to spare. Any colour can be that.
 */
function heldForText(hex: string, light: boolean): string {
  const lum = (h: string) => luminance(parseHex(h) ?? [0, 0, 0]);
  // Black reaches 4.6:1 on 0.18 and lighter; white on 0.178 and darker.
  const ok = (h: string) => (light ? lum(h) >= 0.18 : lum(h) <= 0.178);
  if (ok(hex)) return hex;
  const [L, C, h] = hexOklch(hex);
  const step = light ? 0.005 : -0.005;
  for (let l = L + step; light ? l <= 1 : l >= 0; l += step) {
    const next = oklchHex(l, C, h);
    if (ok(next)) return next;
  }
  return light ? "#ffffff" : "#000000";
}

export type OwnThemeTokens = Record<string, string>;

/**
 * Every colour token of the theme, as globals.css's built-in blocks set
 * them, worked out from what was picked. A card picked for the other mode
 * than the page (a white card on a black page) follows the page's unless
 * the colours are kept exactly as picked.
 */
export function ownThemeTokens(t: OwnThemeLook): OwnThemeTokens {
  // Every page the reader opens draws their themes' blocks, so the work is
  // kept: the same look always gives the same tokens.
  const key = hasMore(t) ? lookKey(t) : t.page + t.card + t.text + t.accent;
  const known = tokenCache.get(key);
  if (known) return known;
  const tokens = workOutTokens(t);
  if (tokenCache.size >= 500) tokenCache.delete(tokenCache.keys().next().value!);
  tokenCache.set(key, tokens);
  return tokens;
}

const tokenCache = new Map<string, OwnThemeTokens>();

/** How the theme holds colours to its reading level. */
function readingRules(t: OwnThemeLook) {
  const level = t.contrast ?? "aaa";
  const light = ownThemeMode(t) === "light";
  const exact = level === "off";
  return {
    level,
    light,
    textRatio: level === "aaa" ? TEXT_RATIO : QUIET_RATIO,
    readable: (fg: string, backgrounds: string[], ratio: number) => (exact ? fg : readableOn(fg, backgrounds, ratio)),
    holdPage: (hex: string) =>
      level === "aaa" ? (light ? held(hex, LIGHT_PAGE_MIN, 1) : held(hex, 0, DARK_PAGE_MAX)) : exact ? hex : heldForText(hex, light),
    holdCard: (hex: string) =>
      level === "aaa" ? (light ? held(hex, LIGHT_CARD_MIN, 1) : held(hex, 0, DARK_CARD_MAX)) : exact ? hex : heldForText(hex, light),
  };
}

/**
 * The picture behind the page, worked out: its CSS, the strength it shows
 * at, and the colours it lays under text (a glow's brightest, a gradient's
 * far end and middle), which the text is then made readable on. Held to the
 * reading level like the page: a glow or gradient too strong to read on is
 * turned down. Patterns are fine lines and dots, under text only a hair at
 * a time.
 */
function workOutPicture(
  t: OwnThemeLook,
  page: string,
): { image: string; size: string; under: string[]; strength: number } | null {
  const b = t.background;
  if (!b) return null;
  const { holdPage, level } = readingRules(t);
  const fits = (hex: string) => level === "off" || holdPage(hex) === hex;
  /** The most of `wanted` (0-1) at which every colour `at` gives fits. */
  const fitted = (wanted: number, at: (x: number) => string[]) => {
    let x = wanted;
    while (x > 0 && !at(x).every(fits)) x = Math.max(0, x - 0.02);
    return x;
  };
  if (b.kind === "glow") {
    // The light in the top right corner, the accent's in the bottom left.
    const peaks = (x: number) => [over(page, b.colour, x), over(page, t.accent, x * 0.75)];
    const a = fitted(b.strength / 100, peaks);
    const glow = (hex: string, alpha: number, at: string, size: string) =>
      `radial-gradient(${size} at ${at}, ${withAlpha(hex, alpha)} 0%, ${withAlpha(hex, 0)} 100%)`;
    return {
      image: `${glow(b.colour, a, "100% 0%", "70% 60%")}, ${glow(t.accent, a * 0.75, "0% 100%", "60% 55%")}`,
      size: "100% 100%",
      under: a > 0 ? peaks(a) : [],
      strength: Math.round(a * 100),
    };
  }
  if (b.kind === "gradient") {
    // Shaded in OKLab, so the middle is between the ends in lightness too,
    // not the muddy dip sRGB gives between two colours.
    const ends = (x: number) => {
      const end = over(page, b.colour, x);
      return [end, mix(page, end, 0.5)];
    };
    const a = fitted(b.strength / 100, ends);
    const [end, middle] = ends(a);
    const image =
      b.direction === "middle"
        ? `radial-gradient(120% 90% at 50% 35% in oklab, ${end} 0%, ${page} 100%)`
        : `linear-gradient(${{ down: 180, diagonal: 135, across: 90 }[b.direction ?? "down"]}deg in oklab, ${page} 0%, ${end} 100%)`;
    return { image, size: "100% 100%", under: a > 0 ? [end, middle] : [], strength: Math.round(a * 100) };
  }
  const ink = withAlpha(b.colour, b.strength / 100);
  if (b.kind === "dots") {
    return { image: `radial-gradient(${ink} 1.3px, transparent 1.9px)`, size: "22px 22px", under: [], strength: b.strength };
  }
  if (b.kind === "grid") {
    return {
      image: `linear-gradient(${ink} 1px, transparent 1px), linear-gradient(90deg, ${ink} 1px, transparent 1px)`,
      size: "28px 28px, 28px 28px",
      under: [],
      strength: b.strength,
    };
  }
  return { image: `linear-gradient(transparent 31px, ${ink} 31px)`, size: "100% 32px", under: [], strength: b.strength };
}

/**
 * How see-through glass cards are, 0-1, and the colours a card then
 * shows (the card over the page and over each colour of its picture).
 * Held to the reading level like the cards: a card so clear that text on
 * it would fall short is made a little less so.
 */
function workOutGlass(t: OwnThemeLook, page: string, card: string, picture: string[]): { clarity: number; under: string[] } {
  if (!t.glass) return { clarity: 0, under: [] };
  const { holdCard, level } = readingRules(t);
  const fits = (hex: string) => level === "off" || holdCard(hex) === hex;
  const behind = [page, ...picture];
  const panes = (c: number) => behind.map((bg) => over(card, bg, c));
  let clarity = t.glass.clarity / 100;
  while (clarity > 0 && !panes(clarity).every(fits)) clarity = Math.max(0, clarity - 0.02);
  return { clarity, under: panes(clarity) };
}

/** What the studio says when the picture or glass was turned down to keep
 *  text readable: the strength and see-through they show at, in percent;
 *  null for one that shows as set. */
export function heldBack(t: OwnThemeLook): { strength: number | null; clarity: number | null } {
  const tokens = ownThemeTokens(t);
  const picture = workOutPicture(t, tokens["--background"]);
  const glass = workOutGlass(t, tokens["--background"], tokens["--card"], picture?.under ?? []);
  const clarity = Math.round(glass.clarity * 100);
  return {
    strength: picture && t.background && picture.strength < t.background.strength ? picture.strength : null,
    clarity: t.glass && clarity < t.glass.clarity ? clarity : null,
  };
}

function workOutTokens(t: OwnThemeLook): OwnThemeTokens {
  const { light, textRatio, readable, holdPage, holdCard, level } = readingRules(t);
  const more = t.more ?? {};
  const quiet = QUIET_RATIO;
  const page = holdPage(t.page);
  const card = holdCard(t.card);
  const soft = more.soft ? holdCard(more.soft) : null;
  const hoverPicked = more.hover ? holdCard(more.hover) : null;
  const menu = more.menu ? holdCard(more.menu) : null;
  // What text sits on besides the page and the cards: the picture behind
  // the page, and the cards over it when they're glass.
  const picture = workOutPicture(t, page)?.under ?? [];
  const glassy = workOutGlass(t, page, card, picture).under;
  const behind = [...picture, ...glassy];
  const picked = [soft, hoverPicked, menu].filter((c): c is string => !!c);

  const foreground = readable(t.text, [page, card, ...behind, ...picked], textRatio);
  // At easy reading a card may sit right at the edge of what text can
  // read on, and a fill shaded from it would fall past: held the same way.
  const fill = (hex: string) => (level === "aa" ? holdCard(hex) : hex);
  const muted = soft ?? fill(mix(card, foreground, light ? 0.06 : 0.1));
  const hover = hoverPicked ?? fill(mix(card, foreground, light ? 0.09 : 0.14));
  const popover = menu ?? card;
  const mutedForeground = readable(
    more.muted ?? mix(foreground, card, 0.38),
    [page, card, muted, ...behind, ...(menu ? [menu] : []), ...(hoverPicked ? [hover] : [])],
    quiet,
  );
  const onLinks = [page, card, ...behind, ...(menu ? [menu] : [])];
  let primary = readable(t.accent, onLinks, quiet);
  const onPrimary = more.onAccent
    ? readable(more.onAccent, [primary], quiet)
    : contrast(primary, "#ffffff") >= contrast(primary, "#111111")
      ? "#ffffff"
      : "#111111";
  primary = readable(primary, [onPrimary], quiet);
  const destructive = readable(more.danger ?? (light ? "#c4302b" : "#ff8a80"), onLinks, quiet);
  const border = more.border ?? mix(card, foreground, light ? 0.15 : 0.17);
  // Dark inputs are filled with --input at 30% (shadcn), so a mid tone.
  const input = more.border ?? (light ? border : mix(card, foreground, 0.4));
  const ring = more.ring ? readable(more.ring, [page, card], EDGE_RATIO) : primary;
  const [, pC, ph] = hexOklch(primary);
  const chart = [0.85, 0.7, 0.55, 0.42, 0.3].map(
    (L, i) => more[`chart${i + 1}` as ExtraSlot] ?? oklchHex(light ? L : 1.12 - L, Math.min(pC, 0.14), ph),
  );
  const tokens: OwnThemeTokens = {
    "--background": page,
    "--foreground": foreground,
    "--card": card,
    "--card-foreground": foreground,
    "--popover": popover,
    "--popover-foreground": foreground,
    "--primary": primary,
    "--primary-foreground": onPrimary,
    "--secondary": muted,
    "--secondary-foreground": foreground,
    "--muted": muted,
    "--muted-foreground": mutedForeground,
    "--accent": hover,
    "--accent-foreground": foreground,
    "--destructive": destructive,
    "--border": border,
    "--input": input,
    "--ring": ring,
    "--chart-1": chart[0],
    "--chart-2": chart[1],
    "--chart-3": chart[2],
    "--chart-4": chart[3],
    "--chart-5": chart[4],
    "--sidebar": card,
    "--sidebar-foreground": foreground,
    "--sidebar-primary": primary,
    "--sidebar-primary-foreground": onPrimary,
    "--sidebar-accent": hover,
    "--sidebar-accent-foreground": foreground,
    "--sidebar-border": border,
    "--sidebar-ring": ring,
  };
  if (more.headings) {
    tokens["--own-heading"] = readable(more.headings, [page, card, popover, ...behind], level === "off" ? 1 : quiet);
  }
  return tokens;
}

/**
 * A top bar in a colour of its own: the colour as picked, and its text,
 * quiet text, accent, hover and lines worked out for it, as the built-in
 * themes with their own bars set them (globals.css, "Beyond colour").
 */
export function barTokens(t: OwnThemeLook): OwnThemeTokens | null {
  const picked = t.more?.bar;
  if (!picked) return null;
  const tokens = ownThemeTokens(t);
  const { textRatio, readable, level } = readingRules(t);
  // A bar in the middle, where neither black nor white words would read,
  // moves toward the end that reads better, keeping its hue.
  let bar = picked;
  if (level !== "off") {
    const [L, C, h] = hexOklch(picked);
    const lighter = contrast(picked, "#000000") >= contrast(picked, "#ffffff");
    const reads = (hex: string) => Math.max(contrast(hex, "#000000"), contrast(hex, "#ffffff")) >= textRatio;
    for (let l = L; !reads(bar) && l >= 0 && l <= 1; l += lighter ? 0.005 : -0.005) bar = oklchHex(l, C, h);
  }
  // The theme's text if it reads on the bar, or black or white.
  const candidates = [tokens["--foreground"], "#ffffff", "#111111"];
  const best = candidates.find((c) => contrast(c, bar) >= textRatio) ?? candidates.sort((a, b) => contrast(b, bar) - contrast(a, bar))[0];
  const text = readableOn(best, [bar], textRatio);
  const quiet = readable(mix(text, bar, 0.3), [bar], QUIET_RATIO);
  const primary = readableOn(tokens["--primary"], [bar], QUIET_RATIO);
  const onPrimary = contrast(primary, "#ffffff") >= contrast(primary, "#111111") ? "#ffffff" : "#111111";
  return {
    "--background": bar,
    "--foreground": text,
    "--muted-foreground": quiet,
    "--accent": mix(bar, text, 0.12),
    "--accent-foreground": text,
    "--border": mix(bar, text, 0.2),
    "--input": mix(bar, text, 0.3),
    "--primary": readableOn(primary, [onPrimary], QUIET_RATIO),
    "--primary-foreground": onPrimary,
    "--ring": primary,
  };
}

/** The theme's colour for one of the slots a reader can set, as worked
 *  out (what the theme will show). */
export function shownColour(t: OwnThemeLook, slot: "page" | "card" | "text" | "accent" | ExtraSlot): string {
  const tokens = ownThemeTokens(t);
  const token: Record<typeof slot, string> = {
    page: "--background",
    card: "--card",
    text: "--foreground",
    accent: "--primary",
    muted: "--muted-foreground",
    headings: "--own-heading",
    border: "--border",
    soft: "--muted",
    hover: "--accent",
    menu: "--popover",
    bar: "--background",
    onAccent: "--primary-foreground",
    danger: "--destructive",
    ring: "--ring",
    chart1: "--chart-1",
    chart2: "--chart-2",
    chart3: "--chart-3",
    chart4: "--chart-4",
    chart5: "--chart-5",
  };
  if (slot === "bar") return barTokens(t)?.["--background"] ?? tokens["--background"];
  return tokens[token[slot]] ?? tokens["--foreground"];
}

/** What the studio's Readability box lists: how well each kind of text
 *  reads on the worst of what it sits on, and what it should reach. With
 *  the colours kept exactly, what it should reach is AA's. */
export function readingChecks(t: OwnThemeLook): { label: string; ratio: number; needed: number }[] {
  const tokens = ownThemeTokens(t);
  const page = tokens["--background"];
  const card = tokens["--card"];
  const picture = workOutPicture(t, page)?.under ?? [];
  const glassy = workOutGlass(t, page, card, picture).under;
  const under = [page, card, tokens["--popover"], ...picture, ...glassy];
  const worst = (fg: string, bgs: string[]) => Math.min(...bgs.map((bg) => contrast(fg, bg)));
  const level = t.contrast ?? "aaa";
  const checks = [
    {
      label: "Text",
      ratio: worst(tokens["--foreground"], [
        ...under,
        ...(t.more?.soft ? [tokens["--muted"]] : []),
        ...(t.more?.hover ? [tokens["--accent"]] : []),
      ]),
      needed: level === "aaa" ? TEXT_RATIO : QUIET_RATIO,
    },
    { label: "Quiet text", ratio: worst(tokens["--muted-foreground"], [...under, tokens["--muted"]]), needed: QUIET_RATIO },
    { label: "Links", ratio: worst(tokens["--primary"], under), needed: QUIET_RATIO },
    { label: "Buttons", ratio: contrast(tokens["--primary"], tokens["--primary-foreground"]), needed: QUIET_RATIO },
  ];
  if (tokens["--own-heading"]) checks.push({ label: "Headings", ratio: worst(tokens["--own-heading"], under), needed: QUIET_RATIO });
  const bar = barTokens(t);
  if (bar) checks.push({ label: "Top bar", ratio: contrast(bar["--foreground"], bar["--background"]), needed: level === "aaa" ? TEXT_RATIO : QUIET_RATIO });
  return checks;
}

/** Which of the four picked colours had to move to stay readable, for the
 *  studio to say so. */
export function adjustedColours(t: OwnThemeLook): {
  page: boolean;
  card: boolean;
  text: boolean;
  accent: boolean;
} {
  const tokens = ownThemeTokens(t);
  return {
    page: tokens["--background"] !== t.page,
    card: tokens["--card"] !== t.card,
    text: tokens["--foreground"] !== t.text,
    accent: tokens["--primary"] !== t.accent,
  };
}

/* ── Beyond colour ──────────────────────────────────────────────────────── */

const css = (decls: Record<string, string>) =>
  Object.entries(decls)
    .map(([k, v]) => `${k}:${v}`)
    .join(";");

/**
 * The theme's custom properties beyond its colours: corners, its headings'
 * face, the picture behind the page (--page-gradient and --page-size, as a
 * built-in theme's picture) and its glass.
 */
export function ownThemeVars(t: OwnThemeLook): Record<string, string> {
  const vars: Record<string, string> = {};
  const tokens = ownThemeTokens(t);
  const light = ownThemeMode(t) === "light";
  if (t.corners !== undefined && t.corners !== USUAL_CORNERS) vars["--radius"] = `${t.corners / 16}rem`;
  const heading = t.headingFont ? fontById(t.headingFont) : undefined;
  if (heading) vars["--heading-font"] = fontFamily(heading);
  const picture = workOutPicture(t, tokens["--background"]);
  if (picture) {
    vars["--page-gradient"] = picture.image;
    vars["--page-size"] = picture.size;
  }
  if (t.glass) {
    const g = t.glass;
    const edge = g.edge / 100;
    const { clarity } = workOutGlass(t, tokens["--background"], tokens["--card"], picture?.under ?? []);
    vars["--glass"] = withAlpha(tokens["--card"], 1 - clarity);
    vars["--glass-edge"] = light
      ? withAlpha("#ffffff", 0.3 + 0.65 * edge)
      : withAlpha(mix(tokens["--card"], "#ffffff", 0.7), 0.05 + 0.2 * edge);
    vars["--glass-menu"] = withAlpha(tokens["--popover"], 0.8);
    vars["--glass-bar"] = withAlpha(t.more?.bar ?? tokens["--background"], 0.62);
  }
  return vars;
}

/** The shadow under cards and tiles, as the theme's look and glass make
 *  it: with Cards set to Flat in Preferences, and with it not. Null keeps
 *  the app's. */
function surfaceShadows(t: OwnThemeLook): { raised: string; flat: string } | null {
  const light = ownThemeMode(t) === "light";
  const ink = ownThemeTokens(t)["--foreground"];
  const edge = (t.glass?.edge ?? 0) / 100;
  // Light caught along a glass pane's top edge and round its rim.
  const rim = t.glass
    ? light
      ? `inset 0 1px 0 rgb(255 255 255 / ${0.95 * edge}), inset 0 0 18px rgb(255 255 255 / ${0.5 * edge})`
      : `inset 0 1px 0 rgb(255 255 255 / ${0.16 * edge})`
    : "";
  const deep = light
    ? "0 2px 4px -2px rgb(0 0 0 / 0.1), 0 24px 48px -22px rgb(0 0 0 / 0.38)"
    : "0 2px 4px -2px rgb(0 0 0 / 0.4), 0 26px 50px -20px rgb(0 0 0 / 0.85)";
  const join = (...parts: string[]) => parts.filter(Boolean).join(", ") || "0 0 #0000";
  switch (t.cards) {
    case "flat":
      return { raised: join(rim), flat: join(rim) };
    case "floating":
      return { raised: join(rim, deep), flat: join(rim) };
    case "outlined":
      return { raised: join(rim, `4px 4px 0 ${ink}`), flat: join(rim) };
    default:
      // The app's soft shadow, unless the cards are glass, whose rims
      // light up over it.
      if (!t.glass) return null;
      return {
        raised: join(rim, light ? "0 1px 2px rgb(0 0 0 / 0.06), 0 14px 32px -18px rgb(0 0 0 / 0.3)" : "0 18px 40px -20px rgb(0 0 0 / 0.75)"),
        flat: join(rim),
      };
  }
}

/** Where a theme's rules land: on the page (under its `theme-is-` class),
 *  or in the studio's little copy of the app (its own class names, so the
 *  page's theme can't reach in). */
export type RulePlaces = {
  /** Before every rule: ".theme-is-own-…", or the preview's class. */
  at: string;
  /** For what's set on <html>: ":root.theme-is-own-…"; null in a
   *  preview, which takes those values inline. */
  root: string | null;
  surface: string;
  tile: string;
  card: string;
  menus: string;
  bar: string;
  headings: string;
};

export const PAGE_PLACES = (id: string): RulePlaces => ({
  at: `.theme-is-${id}`,
  root: `:root.theme-is-${id}`,
  surface: ".surface",
  tile: "a.surface:hover",
  card: '[data-slot="card"]',
  menus:
    ':is([data-slot="popover-content"],[data-slot="dropdown-menu-content"],[data-slot="dropdown-menu-sub-content"],[data-slot="select-content"],[data-slot="dialog-content"])',
  bar: ".top-bar",
  headings: ':is(h1,h2,h3,[data-slot="card-title"],[data-slot="dialog-title"])',
});

/**
 * The rules a theme brings beyond its block: glass on cards, menus and
 * the top bar, a top bar in its own colour, outlined cards, its shadows,
 * its headings' colour and the face for all its text. Each only when the
 * theme has it, so a theme of four colours brings none.
 */
export function ownThemeRules(t: OwnThemeLook, places: RulePlaces): string {
  const { at } = places;
  const rules: string[] = [];
  const g = t.glass;
  if (g) {
    rules.push(
      `${at} ${places.surface}{background-color:var(--glass);border-color:var(--glass-edge)${g.frost ? ";backdrop-filter:blur(14px) saturate(1.4)" : ""}}`,
      // Set outside Tailwind's layers, the rim above would take away a
      // library tile's own hover rim: given back.
      `${at} ${places.tile}{border-color:color-mix(in oklab,var(--ring) 60%,transparent)}`,
      `${at} ${places.card}{--tw-ring-color:var(--glass-edge)}`,
    );
    if (g.menus) rules.push(`${at} ${places.menus}{background-color:var(--glass-menu);backdrop-filter:blur(22px) saturate(1.5)}`);
  }
  const bar = barTokens(t);
  if (bar) {
    const fill = g?.bar ? withAlpha(bar["--background"], 0.7) : bar["--background"];
    rules.push(`${at} ${places.bar}{${css(bar)};background-color:${fill};color:var(--foreground);border-bottom-color:var(--border)}`);
  } else if (g?.bar) {
    rules.push(`${at} ${places.bar}{background-color:var(--glass-bar);border-bottom-color:var(--glass-edge)}`);
  }
  if (t.cards === "outlined") {
    rules.push(
      `${at} ${places.surface}{outline:2px solid ${ownThemeTokens(t)["--foreground"]};outline-offset:-1px}`,
      `${at} ${places.surface}:focus-visible{outline:3px solid var(--primary);outline-offset:3px}`,
    );
  }
  const shadows = surfaceShadows(t);
  if (shadows && places.root) {
    rules.push(
      `${places.root}:not([data-cards="flat"]){--surface-shadow:${shadows.raised}}`,
      `${places.root}[data-cards="flat"]{--surface-shadow:${shadows.flat}}`,
    );
  }
  // Headings in a colour of their own: in Tailwind's base layer, so a
  // heading the app colours itself (white words on a picture) keeps it.
  if (t.more?.headings) rules.push(`@layer base{${at} ${places.headings}{color:var(--own-heading)}}`);
  // One face for all the theme's text, unless the reader picked one for
  // everything (Preferences › Text), which wins as over any theme's.
  const body = t.bodyFont ? fontById(t.bodyFont) : undefined;
  if (body && places.root) rules.push(`html${at}:not([data-body-font]){--font-sans:${fontFamily(body)}}`);
  return rules.join("");
}

/** The surface shadow the studio's preview wears (it can't hang off
 *  <html>), as the page would with the reader's cards raised. */
export function previewShadow(t: OwnThemeLook): string | null {
  return surfaceShadows(t)?.raised ?? null;
}

/** One theme's block, as in globals.css: its colours and its other
 *  custom properties. */
export function ownThemeBlock(id: string, t: OwnThemeLook): string {
  return `[data-theme="${id}"]{${css({ ...ownThemeTokens(t), ...ownThemeVars(t) })}}`;
}

/** One theme's block and its rules. */
export function ownThemeCss(id: string, t: OwnThemeLook): string {
  return ownThemeBlock(id, t) + ownThemeRules(t, PAGE_PLACES(id));
}

/** The blocks and rules for all the reader's own themes, for a <style> in
 *  the page. Ids and every value are checked (parseOwnThemes), so nothing
 *  here can close the element. */
export function ownThemesCss(themes: OwnTheme[]): string {
  return themes.map((t) => ownThemeCss(t.id, t)).join("\n");
}

/** The faces the reader's own themes use, for the page to carry their
 *  @font-face rules (lib/font-files.ts). */
export function ownThemeFonts(themes: OwnThemeLook[]): string[] {
  return [...new Set(themes.flatMap((t) => [t.headingFont, t.bodyFont]).filter((f): f is string => !!f))];
}

export function ownThemeRefs(themes: OwnTheme[]): OwnThemeRef[] {
  return themes.map((t) => ({
    id: t.id,
    mode: ownThemeMode(t),
    page: ownThemeTokens(t)["--background"],
    ...(t.background ? { background: true as const } : {}),
  }));
}

/** The refs as they go on <html> (`data-own-themes`), short: id, "l" or
 *  "d", page colour and "b" for a picture behind the page,
 *  comma-separated, a space between themes. */
export function ownThemeRefsAttribute(themes: OwnTheme[]): string {
  return ownThemeRefs(themes)
    .map((r) => `${r.id},${r.mode === "dark" ? "d" : "l"},${r.page}${r.background ? ",b" : ""}`)
    .join(" ");
}

/** The attribute read back; anything malformed is skipped. */
export function parseOwnThemeRefsAttribute(value: string | null | undefined): OwnThemeRef[] {
  if (!value) return [];
  const out: OwnThemeRef[] = [];
  for (const part of value.split(" ")) {
    const [id, mode, page, background, ...rest] = part.split(",");
    if (OWN_THEME_ID.test(id) && (mode === "l" || mode === "d") && isHex(page) && rest.length === 0 && (background === undefined || background === "b")) {
      out.push({ id, mode: mode === "d" ? "dark" : "light", page, ...(background ? { background: true as const } : {}) });
    }
  }
  return out;
}

/* ── Making themes ──────────────────────────────────────────────────────── */

type Colours = Pick<OwnTheme, "page" | "card" | "text" | "accent">;

/**
 * The same theme for the other mode: a light theme's dark twin, or a dark
 * one's light twin. Each colour keeps its hue; the page and cards trade
 * their lightness for the other end, the text too, and the accent moves to
 * where accents sit in that mode.
 */
export function twinColours(t: Colours): Colours {
  const [, pC, ph] = hexOklch(t.page);
  const [, cC, ch] = hexOklch(t.card);
  const [, tC, th] = hexOklch(t.text);
  const [, aC, ah] = hexOklch(t.accent);
  if (ownThemeMode(t) === "light") {
    return {
      page: oklchHex(0.2, Math.min(pC, 0.035), ph),
      card: oklchHex(0.245, Math.min(cC, 0.035), ch),
      text: oklchHex(0.93, Math.min(tC, 0.02), th),
      accent: oklchHex(0.78, Math.min(Math.max(aC, 0.06), 0.15), ah),
    };
  }
  return {
    page: oklchHex(0.965, Math.min(pC, 0.025), ph),
    card: oklchHex(0.99, Math.min(cC, 0.012), ch),
    text: oklchHex(0.25, Math.min(tC, 0.04), th),
    accent: oklchHex(0.5, Math.min(Math.max(aC, 0.08), 0.16), ah),
  };
}

/**
 * The whole theme for the other mode (twinColours), keeping what it brings
 * beyond colour: its glass, corners, cards, faces, reading level and the
 * kind of picture behind the page. Colours set by hand move to the other
 * end as the four do, each by what it is: a surface like the cards, words
 * like the text, a colour like the accent. Lines and the text on buttons go
 * back to being worked out.
 */
export function twinTheme(t: OwnThemeLook): OwnThemeLook {
  const colours = twinColours(t);
  const toDark = ownThemeMode(t) === "light";
  const like = (hex: string, role: "surface" | "words" | "colour"): string => {
    const [, C, h] = hexOklch(hex);
    if (role === "surface") return toDark ? oklchHex(0.27, Math.min(C, 0.04), h) : oklchHex(0.95, Math.min(C, 0.03), h);
    if (role === "words") return toDark ? oklchHex(0.88, Math.min(C, 0.06), h) : oklchHex(0.32, Math.min(C, 0.08), h);
    return toDark ? oklchHex(0.78, Math.min(Math.max(C, 0.06), 0.15), h) : oklchHex(0.5, Math.min(Math.max(C, 0.08), 0.16), h);
  };
  const roles: Partial<Record<ExtraSlot, "surface" | "words" | "colour">> = {
    muted: "words",
    headings: "words",
    soft: "surface",
    hover: "surface",
    menu: "surface",
    bar: "surface",
    danger: "colour",
    ring: "colour",
    chart1: "colour",
    chart2: "colour",
    chart3: "colour",
    chart4: "colour",
    chart5: "colour",
  };
  const more: Partial<Record<ExtraSlot, string>> = {};
  for (const [slot, hex] of Object.entries(t.more ?? {}) as [ExtraSlot, string][]) {
    const role = roles[slot];
    if (role) more[slot] = like(hex, role);
  }
  const out: OwnThemeLook = { ...t, ...colours };
  delete out.more;
  if (Object.keys(more).length > 0) out.more = more;
  if (t.background) {
    const b = t.background;
    const role = b.kind === "glow" ? "colour" : b.kind === "gradient" ? "surface" : "words";
    out.background = { ...b, colour: like(b.colour, role) };
  }
  return out;
}

/** A twin's name: "Harbour" ↔ "Harbour Dark", "Harbour Light" ↔
 *  "Harbour Dark". */
export function twinName(name: string, mode: OwnThemeMode): string {
  const base = name.replace(/\s+(light|dark)$/i, "");
  return cleanThemeName(`${base} ${mode === "light" ? "Dark" : "Light"}`);
}

/**
 * A theme from the colours of a picture, most used first
 * (lib/own-theme-image.ts finds them): the page and cards a quiet tint
 * of the main colour, the text a deep (or pale) shade of it, and the
 * accent the most colourful of the rest, so a cover's red title or a
 * photo's blue door carries over.
 */
export function coloursFromPalette(palette: string[], mode: OwnThemeMode): Colours | null {
  if (palette.length === 0) return null;
  const [, C, h] = hexOklch(palette[0]);
  const vivid = [...palette].sort((a, b) => hexOklch(b)[1] - hexOklch(a)[1])[0];
  const [, aC, ah] = hexOklch(vivid);
  // A grey picture has no hue to carry: the accent then takes the main
  // colour's (or a calm blue).
  const accentHue = aC > 0.03 ? ah : C > 0.02 ? h : 250;
  const accentChroma = Math.min(Math.max(aC, 0.08), 0.16);
  if (mode === "light") {
    return {
      page: oklchHex(0.965, Math.min(C * 0.3, 0.03), h),
      card: oklchHex(0.99, Math.min(C * 0.12, 0.012), h),
      text: oklchHex(0.25, Math.min(C * 0.5, 0.05), h),
      accent: oklchHex(0.5, accentChroma, accentHue),
    };
  }
  return {
    page: oklchHex(0.2, Math.min(C * 0.35, 0.04), h),
    card: oklchHex(0.25, Math.min(C * 0.35, 0.04), h),
    text: oklchHex(0.93, Math.min(C * 0.2, 0.02), h),
    accent: oklchHex(0.78, accentChroma, accentHue),
  };
}

/** Words for a theme made at random, by its hue and by chance. */
const HUE_WORDS: [number, string[]][] = [
  [20, ["Rosehip", "Claret", "Madder"]],
  [50, ["Terracotta", "Persimmon", "Copper"]],
  [80, ["Saffron", "Honey", "Marigold"]],
  [110, ["Quince", "Lichen", "Chartreuse"]],
  [150, ["Fern", "Moss", "Sage"]],
  [190, ["Jade", "Celadon", "Verdigris"]],
  [230, ["Lagoon", "Fjord", "Teal"]],
  [265, ["Harbour", "Cornflower", "Ink"]],
  [300, ["Iris", "Lavender", "Indigo"]],
  [335, ["Plum", "Heather", "Orchid"]],
  [361, ["Rosehip", "Peony", "Cherry"]],
];
const NOUNS = ["Study", "Reading Nook", "Library", "Window Seat", "Afternoon", "Evening", "Bookshop", "Margins", "Chapter", "Folio"];

/**
 * A theme at random that still looks made: a page in one hue, an accent
 * in a hue that goes with it (beside it on the colour wheel, opposite, or
 * a third of the way round), light or dark as asked. `random` gives
 * numbers 0-1 (Math.random, or a seeded one in tests).
 */
export function randomTheme(mode: OwnThemeMode, random: () => number = Math.random): Colours & { name: string } {
  const h = random() * 360;
  const offsets = [30, -30, 180, 150, -150, 120, -120];
  const ah = (h + offsets[Math.floor(random() * offsets.length)] + 360) % 360;
  const pageChroma = 0.01 + random() * 0.035;
  const accentChroma = 0.09 + random() * 0.08;
  const colours: Colours =
    mode === "light"
      ? {
          page: oklchHex(0.95 + random() * 0.035, pageChroma, h),
          card: oklchHex(0.985 + random() * 0.015, pageChroma * 0.4, h),
          text: oklchHex(0.2 + random() * 0.08, 0.02 + random() * 0.04, h),
          accent: oklchHex(0.48 + random() * 0.08, accentChroma, ah),
        }
      : {
          page: oklchHex(0.16 + random() * 0.07, pageChroma, h),
          card: oklchHex(0.22 + random() * 0.06, pageChroma, h),
          text: oklchHex(0.9 + random() * 0.06, 0.01 + random() * 0.02, h),
          accent: oklchHex(0.74 + random() * 0.08, accentChroma, ah),
        };
  const words = HUE_WORDS.find(([max]) => ah < max)![1];
  const name = `${words[Math.floor(random() * words.length)]} ${NOUNS[Math.floor(random() * NOUNS.length)]}`;
  return { ...colours, name };
}

/* ── Sharing ────────────────────────────────────────────────────────────── */

/** A theme of four colours only: its name and the colours. */
export const SHARE_PREFIX = "MYREADS-THEME-1:";
/** A theme with more than four colours: everything it is. */
export const SHARE_PREFIX_MORE = "MYREADS-THEME-2:";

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

/** A code for a theme that someone else can paste into their own studio:
 *  its name and four colours, short, when that's all it is; its name and
 *  everything else it brings when it brings more. */
export function themeShareCode(t: OwnThemeLook & { name: string }): string {
  if (!hasMore(t)) {
    const colours = [t.page, t.card, t.text, t.accent].map((c) => c.slice(1)).join("");
    return SHARE_PREFIX + toBase64Url(JSON.stringify([cleanThemeName(t.name), colours]));
  }
  const look = cleanThemeLook(t)!;
  return SHARE_PREFIX_MORE + toBase64Url(JSON.stringify({ name: cleanThemeName(t.name), ...look }));
}

/** A pasted code → the theme's name and look, or null. Spaces and line
 *  breaks a chat app put in are ignored. */
export function readThemeShareCode(raw: string): (OwnThemeLook & { name: string }) | null {
  const code = raw.replace(/\s+/g, "");
  const upper = code.toUpperCase();
  const more = upper.indexOf(SHARE_PREFIX_MORE);
  const at = more >= 0 ? more : upper.indexOf(SHARE_PREFIX);
  if (at < 0) return null;
  try {
    const parsed: unknown = JSON.parse(fromBase64Url(code.slice(at + SHARE_PREFIX.length)));
    if (more >= 0) {
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
      const look = cleanThemeLook(parsed);
      return look ? { name: cleanThemeName((parsed as Record<string, unknown>).name), ...look } : null;
    }
    if (!Array.isArray(parsed) || parsed.length !== 2 || typeof parsed[1] !== "string") return null;
    const hex = parsed[1].toLowerCase();
    if (!/^[0-9a-f]{24}$/.test(hex)) return null;
    const [page, card, text, accent] = [0, 6, 12, 18].map((i) => "#" + hex.slice(i, i + 6));
    return { name: cleanThemeName(parsed[0]), page, card, text, accent };
  } catch {
    return null;
  }
}

/* ── Suggestions ────────────────────────────────────────────────────────── */

export type ColourSlot = "page" | "card" | "text" | "accent";

const LIGHT_PAGES = ["#ffffff", "#fbf7ef", "#f4efe4", "#eef3ec", "#edf2f8", "#f8eef0", "#f1eef7", "#f3f1ec"];
const DARK_PAGES = ["#121212", "#1b1d22", "#13201a", "#1b1626", "#121a27", "#221a15", "#0f1e20", "#241418"];

/**
 * A few colours that go with the rest, for one of the four: pages people
 * like reading on, cards lighter or darker than the page, inks for the
 * text, and accents that sit well beside the page on the colour wheel
 * (or across it). Never more than eight, none twice.
 */
export function colourSuggestions(slot: ColourSlot, t: Colours): string[] {
  const light = ownThemeMode(t) === "light";
  const [pL, pC, ph] = hexOklch(t.page);
  let out: string[];
  if (slot === "page") out = light ? LIGHT_PAGES : DARK_PAGES;
  else if (slot === "card") {
    out = light
      ? ["#ffffff", mix(t.page, "#ffffff", 0.6), t.page, oklchHex(pL - 0.03, pC, ph), mix(t.page, t.accent, 0.06)]
      : [oklchHex(pL + 0.04, pC, ph), oklchHex(pL + 0.07, pC, ph), t.page, oklchHex(pL - 0.03, pC, ph), mix(t.page, t.accent, 0.1)];
  } else if (slot === "text") {
    out = light
      ? [oklchHex(0.22, Math.min(pC * 2, 0.04), ph), "#1f2937", "#2b2118", "#1c2a4a", "#111111", "#2d2a3e"]
      : [oklchHex(0.93, Math.min(pC, 0.02), ph), "#f2f2f2", "#efe6d6", "#dfe7f2", "#e8e3f3", "#d9eadf"];
  } else {
    // Accents round the page's hue, or round the wheel for a grey page.
    const hues =
      pC < 0.015
        ? [25, 60, 150, 200, 250, 290, 330, 100]
        : [ph + 30, ph - 30, ph + 180, ph + 150, ph - 150, ph + 120, ph - 120, ph];
    out = hues.map((h) => oklchHex(light ? 0.52 : 0.78, 0.13, ((h % 360) + 360) % 360));
  }
  return [...new Set(out)].slice(0, 8);
}
