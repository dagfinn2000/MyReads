/**
 * Themes of the reader's own (Look > Theme > Your own themes), made in the
 * theme studio (components/theme-studio.tsx) from four colours: the page,
 * the cards, the text and the accent.
 *
 * Only those four are kept (Preferences.ownThemes). Everything a built-in
 * theme's block in globals.css sets is worked out from them here, the
 * same way each time, and written into the page as CSS (ownThemesCss): a
 * `[data-theme="own-…"]` block like a built-in theme's, so the palette
 * menu, Match system, Only on this device and the themes for parts of the
 * app all take it like any other.
 *
 * Whatever is picked, the theme stays readable: the page and cards are
 * kept light enough (or dark enough) for text, the text reaches 7:1 on
 * both, quieter text and the accent 4.5:1, as WCAG asks. A colour that
 * falls short keeps its hue and moves only as far as it must
 * (lib/colour.ts readableOn).
 */

import { contrast, hexOklch, isHex, mix, oklchHex, readableOn } from "@/lib/colour";

export type OwnTheme = {
  /** "own-" and eight letters or digits. */
  id: string;
  name: string;
  page: string;
  card: string;
  text: string;
  accent: string;
};

export type OwnThemeMode = "light" | "dark";

/** What the pre-paint script and the palette menu need of an own theme:
 *  its id, whether it is light or dark, and its page colour, for the
 *  browser's title bar. */
export type OwnThemeRef = { id: string; mode: OwnThemeMode; page: string };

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
    const colours = [t.page, t.card, t.text, t.accent].map((c) => (typeof c === "string" ? c.toLowerCase() : c));
    if (!colours.every(isHex)) continue;
    const [page, card, text, accent] = colours as string[];
    seen.add(t.id);
    out.push({ id: t.id, name: cleanThemeName(t.name), page, card, text, accent });
  }
  return out;
}

/** Light or dark, by the page: a page at or above the middle of OKLCH
 *  lightness is a light theme. */
export function ownThemeMode(t: Pick<OwnTheme, "page">): OwnThemeMode {
  return hexOklch(t.page)[0] >= 0.6 ? "light" : "dark";
}

/** The pages and cards a mode allows: light ones no darker than this,
 *  dark ones no lighter, so text on them can always reach 7:1. */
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

export type OwnThemeTokens = Record<string, string>;

/**
 * Every colour token of the theme, as globals.css's built-in blocks set
 * them, worked out from its four colours. A card picked for the other
 * mode than the page (a white card on a black page) follows the page's.
 */
export function ownThemeTokens(t: Pick<OwnTheme, "page" | "card" | "text" | "accent">): OwnThemeTokens {
  // Every page the reader opens draws their themes' blocks, so the work is
  // kept: the same four colours always give the same tokens.
  const key = t.page + t.card + t.text + t.accent;
  const known = tokenCache.get(key);
  if (known) return known;
  const tokens = workOutTokens(t);
  if (tokenCache.size >= 500) tokenCache.delete(tokenCache.keys().next().value!);
  tokenCache.set(key, tokens);
  return tokens;
}

const tokenCache = new Map<string, OwnThemeTokens>();

function workOutTokens(t: Pick<OwnTheme, "page" | "card" | "text" | "accent">): OwnThemeTokens {
  const light = ownThemeMode(t) === "light";
  const page = light ? held(t.page, LIGHT_PAGE_MIN, 1) : held(t.page, 0, DARK_PAGE_MAX);
  const card = light ? held(t.card, LIGHT_CARD_MIN, 1) : held(t.card, 0, DARK_CARD_MAX);
  const foreground = readableOn(t.text, [page, card], TEXT_RATIO);
  const muted = mix(card, foreground, light ? 0.06 : 0.1);
  const hover = mix(card, foreground, light ? 0.09 : 0.14);
  const mutedForeground = readableOn(mix(foreground, card, 0.38), [page, card, muted], QUIET_RATIO);
  let primary = readableOn(t.accent, [page, card], QUIET_RATIO);
  const onPrimary = contrast(primary, "#ffffff") >= contrast(primary, "#111111") ? "#ffffff" : "#111111";
  primary = readableOn(primary, [onPrimary], QUIET_RATIO);
  const destructive = readableOn(light ? "#c4302b" : "#ff8a80", [page, card], QUIET_RATIO);
  const border = mix(card, foreground, light ? 0.15 : 0.17);
  // Dark inputs are filled with --input at 30% (shadcn), so a mid tone.
  const input = light ? border : mix(card, foreground, 0.4);
  const [, pC, ph] = hexOklch(primary);
  const chart = [0.85, 0.7, 0.55, 0.42, 0.3].map((L) => oklchHex(light ? L : 1.12 - L, Math.min(pC, 0.14), ph));
  return {
    "--background": page,
    "--foreground": foreground,
    "--card": card,
    "--card-foreground": foreground,
    "--popover": card,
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
    "--ring": primary,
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
    "--sidebar-ring": primary,
  };
}

/** Which of the four picked colours had to move to stay readable, for the
 *  studio to say so. */
export function adjustedColours(t: Pick<OwnTheme, "page" | "card" | "text" | "accent">): {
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

/** One theme's block, as in globals.css. */
export function ownThemeBlock(id: string, t: Pick<OwnTheme, "page" | "card" | "text" | "accent">): string {
  const tokens = ownThemeTokens(t);
  return `[data-theme="${id}"]{${Object.entries(tokens)
    .map(([k, v]) => `${k}:${v}`)
    .join(";")}}`;
}

/** The blocks for all the reader's own themes, for a <style> in the page.
 *  Ids and colours are checked (parseOwnThemes), so nothing here can
 *  close the element. */
export function ownThemesCss(themes: OwnTheme[]): string {
  return themes.map((t) => ownThemeBlock(t.id, t)).join("\n");
}

export function ownThemeRefs(themes: OwnTheme[]): OwnThemeRef[] {
  return themes.map((t) => ({ id: t.id, mode: ownThemeMode(t), page: ownThemeTokens(t)["--background"] }));
}

/** The refs as they go on <html> (`data-own-themes`), short: id, "l" or
 *  "d", page colour, comma-separated, a space between themes. */
export function ownThemeRefsAttribute(themes: OwnTheme[]): string {
  return ownThemeRefs(themes)
    .map((r) => `${r.id},${r.mode === "dark" ? "d" : "l"},${r.page}`)
    .join(" ");
}

/** The attribute read back; anything malformed is skipped. */
export function parseOwnThemeRefsAttribute(value: string | null | undefined): OwnThemeRef[] {
  if (!value) return [];
  const out: OwnThemeRef[] = [];
  for (const part of value.split(" ")) {
    const [id, mode, page] = part.split(",");
    if (OWN_THEME_ID.test(id) && (mode === "l" || mode === "d") && isHex(page)) {
      out.push({ id, mode: mode === "d" ? "dark" : "light", page });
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

export const SHARE_PREFIX = "MYREADS-THEME-1:";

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
 *  its name and four colours. */
export function themeShareCode(t: Pick<OwnTheme, "name" | "page" | "card" | "text" | "accent">): string {
  const colours = [t.page, t.card, t.text, t.accent].map((c) => c.slice(1)).join("");
  return SHARE_PREFIX + toBase64Url(JSON.stringify([cleanThemeName(t.name), colours]));
}

/** A pasted code → the theme's name and colours, or null. Spaces and line
 *  breaks a chat app put in are ignored. */
export function readThemeShareCode(raw: string): (Colours & { name: string }) | null {
  const code = raw.replace(/\s+/g, "");
  const at = code.toUpperCase().indexOf(SHARE_PREFIX);
  if (at < 0) return null;
  try {
    const parsed: unknown = JSON.parse(fromBase64Url(code.slice(at + SHARE_PREFIX.length)));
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
