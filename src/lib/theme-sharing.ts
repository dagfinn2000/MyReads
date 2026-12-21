/**
 * Sharing the reader's own themes (Look > Theme > Your own themes): as a
 * short code to paste anywhere, a link that opens the theme on this
 * server, or a file; and reading back whatever someone sends: codes (one
 * or many, with chat apps' line breaks in them), links, theme files, the
 * themes a look's code carries, even a backup's settings. Each theme read
 * is checked the way a stored one is (lib/own-themes.ts cleanThemeLook),
 * and whatever couldn't come along is named, so the reader knows.
 *
 * All of it runs in the browser. The server checks the themes again when
 * they're saved (lib/preferences.ts parseOwnThemes).
 *
 * The code (`MYREADS-THEME-3:`) is the theme packed into bytes: the four
 * colours, then each thing the theme brings as a tag, its length and its
 * value, and a check byte at the end, in base64url. A theme of four colours
 * and a name is about 55 characters; one with everything about 180. A tag
 * this version doesn't know is skipped and named as from a newer MyReads.
 * The first codes, `MYREADS-THEME-1:` (a name and four colours) and
 * `MYREADS-THEME-2:` (everything, as JSON), are still read.
 */

import { fontsFor, fontById, type FontSlot } from "@/lib/fonts";
import { readLookShareCode } from "@/lib/looks";
import {
  MAX_OWN_THEMES,
  OWN_THEME_NAME_MAX,
  USUAL_CORNERS,
  cleanThemeLook,
  cleanThemeName,
  lookKey,
  newOwnThemeId,
  type BackgroundKind,
  type CardLook,
  type ExtraSlot,
  type GradientDirection,
  type OwnContrast,
  type OwnTheme,
  type OwnThemeLook,
} from "@/lib/own-themes";

/** A theme as it's shared: its look and its name, no id. */
export type SharedTheme = OwnThemeLook & { name: string };

/* ── The code ───────────────────────────────────────────────────────────── */

/** A theme packed into bytes. `MYREADS-THEME-1:` (a name and four
 *  colours) and `MYREADS-THEME-2:` (everything), both base64url JSON, are
 *  still read (decode). */
export const SHARE_PREFIX = "MYREADS-THEME-3:";

/** What each byte value in a code stands for. Never reorder these: only
 *  add at the end, or codes already shared would read wrong. */
export const SHARE_CODE_TABLES = {
  contrast: ["aaa", "aa", "off"] as const satisfies readonly OwnContrast[],
  slots: [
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
  ] as const satisfies readonly ExtraSlot[],
  kinds: ["glow", "gradient", "dots", "grid", "lines"] as const satisfies readonly BackgroundKind[],
  directions: ["down", "diagonal", "across", "middle"] as const satisfies readonly GradientDirection[],
  cards: ["flat", "floating", "outlined"] as const satisfies readonly CardLook[],
};

/** Each thing a theme can bring, as tagged in a code. Only add new tags. */
const TAG = {
  name: 1,
  contrast: 2,
  more: 3,
  background: 4,
  glass: 5,
  corners: 6,
  cards: 7,
  headingFont: 8,
  bodyFont: 9,
} as const;

/** What a value the code's tables don't have reads as: kept as sent, so
 *  checking the theme drops it and says so. */
const UNKNOWN = "unknown";

function rgbBytes(hex: string): number[] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function hexAt(bytes: Uint8Array, at: number): string {
  return "#" + [bytes[at], bytes[at + 1], bytes[at + 2]].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** CRC-8 (polynomial 0x07): a code cut short or changed fails it. */
function crc8(bytes: ArrayLike<number>, end = bytes.length): number {
  let crc = 0;
  for (let i = 0; i < end; i++) {
    crc ^= bytes[i];
    for (let k = 0; k < 8; k++) crc = crc & 0x80 ? ((crc << 1) ^ 0x07) & 0xff : (crc << 1) & 0xff;
  }
  return crc;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(code: string): Uint8Array {
  const binary = atob(code.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

/** A code for a theme that anyone can paste into their own MyReads. */
export function themeShareCode(t: SharedTheme): string {
  const look = cleanThemeLook(t);
  if (!look) throw new Error("Not a theme");
  const out: number[] = [];
  for (const hex of [look.page, look.card, look.text, look.accent]) out.push(...rgbBytes(hex));
  const field = (tag: number, value: number[]) => out.push(tag, value.length, ...value);
  const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0) & 0x7f);
  const T = SHARE_CODE_TABLES;

  field(TAG.name, [...new TextEncoder().encode(cleanThemeName(t.name))]);
  if (look.contrast) field(TAG.contrast, [T.contrast.indexOf(look.contrast)]);
  const more = look.more;
  if (more) field(TAG.more, T.slots.filter((s) => more[s]).flatMap((s) => [T.slots.indexOf(s), ...rgbBytes(more[s]!)]));
  if (look.background) {
    const b = look.background;
    field(TAG.background, [T.kinds.indexOf(b.kind), ...rgbBytes(b.colour), b.strength, T.directions.indexOf(b.direction ?? "down")]);
  }
  if (look.glass) {
    const g = look.glass;
    field(TAG.glass, [g.clarity, g.edge, (g.frost ? 1 : 0) | (g.menus ? 2 : 0) | (g.bar ? 4 : 0)]);
  }
  if (look.corners !== undefined) field(TAG.corners, [look.corners]);
  if (look.cards) field(TAG.cards, [T.cards.indexOf(look.cards)]);
  if (look.headingFont) field(TAG.headingFont, ascii(look.headingFont));
  if (look.bodyFont) field(TAG.bodyFont, ascii(look.bodyFont));
  out.push(crc8(out));
  return SHARE_PREFIX + bytesToBase64Url(Uint8Array.from(out));
}

/** A packed code's bytes → the theme as sent (not yet checked), and
 *  whether it brought something this version doesn't know; null when the
 *  bytes are cut short or changed. */
function unpack(bytes: Uint8Array): { raw: Record<string, unknown>; newer: boolean } | null {
  const end = bytes.length - 1;
  if (end < 12 || crc8(bytes, end) !== bytes[end]) return null;
  const T = SHARE_CODE_TABLES;
  const raw: Record<string, unknown> = { page: hexAt(bytes, 0), card: hexAt(bytes, 3), text: hexAt(bytes, 6), accent: hexAt(bytes, 9) };
  let newer = false;
  let at = 12;
  const pick = <V extends string>(list: readonly V[], i: number): V | typeof UNKNOWN => list[i] ?? UNKNOWN;
  try {
    while (at < end) {
      if (at + 2 > end) return null;
      const tag = bytes[at];
      const length = bytes[at + 1];
      if (at + 2 + length > end) return null;
      const v = bytes.subarray(at + 2, at + 2 + length);
      at += 2 + length;
      switch (tag) {
        case TAG.name:
          raw.name = new TextDecoder("utf-8", { fatal: true }).decode(v);
          break;
        case TAG.contrast:
          raw.contrast = pick(T.contrast, v[0]);
          break;
        case TAG.more: {
          if (length % 4) return null;
          const more: Record<string, string> = {};
          for (let i = 0; i < length; i += 4) more[T.slots[v[i]] ?? `${UNKNOWN}${v[i]}`] = hexAt(v, i + 1);
          raw.more = more;
          break;
        }
        case TAG.background:
          if (length < 6) return null;
          raw.background = { kind: pick(T.kinds, v[0]), colour: hexAt(v, 1), strength: v[4], direction: pick(T.directions, v[5]) };
          break;
        case TAG.glass:
          if (length < 3) return null;
          raw.glass = { clarity: v[0], edge: v[1], frost: (v[2] & 1) > 0, menus: (v[2] & 2) > 0, bar: (v[2] & 4) > 0 };
          break;
        case TAG.corners:
          raw.corners = v[0];
          break;
        case TAG.cards:
          raw.cards = pick(T.cards, v[0]);
          break;
        case TAG.headingFont:
        case TAG.bodyFont:
          raw[tag === TAG.headingFont ? "headingFont" : "bodyFont"] = String.fromCharCode(...v);
          break;
        default:
          newer = true;
      }
    }
  } catch {
    return null;
  }
  return { raw, newer };
}

/** One code's base64url text → the theme as sent, or null. */
function decode(version: string, text: string): { raw: Record<string, unknown>; newer: boolean } | null {
  try {
    if (version === "3") return unpack(base64UrlToBytes(text));
    const parsed: unknown = JSON.parse(new TextDecoder().decode(base64UrlToBytes(text)));
    if (version === "2") return isObject(parsed) ? { raw: parsed, newer: false } : null;
    if (!Array.isArray(parsed) || parsed.length !== 2 || typeof parsed[1] !== "string") return null;
    const hex = parsed[1].toLowerCase();
    if (!/^[0-9a-f]{24}$/.test(hex)) return null;
    const [page, card, text4, accent] = [0, 6, 12, 18].map((i) => "#" + hex.slice(i, i + 6));
    return { raw: { name: parsed[0], page, card, text: text4, accent }, newer: false };
  } catch {
    return null;
  }
}

/* ── Links and files ────────────────────────────────────────────────────── */

/** The address parameter a share link carries its code in; the Account
 *  page's own themes open it (components/own-themes-form.tsx). */
export const ADD_THEME_PARAM = "add-theme";

/** A link that opens the theme on this server, ready to add. Anywhere
 *  else, the link pasted into Add from a code or file works too. */
export function themeShareLink(t: SharedTheme, origin: string): string {
  return `${origin}/account?${ADD_THEME_PARAM}=${themeShareCode(t)}#own-themes`;
}

/** What a theme file says it is. */
export const THEME_FILE_KIND = "myreads-themes";
export const THEME_FILE_VERSION = 1;

/** A file of themes: JSON anyone can read, keep or write by hand. */
export function themeFile(themes: SharedTheme[]): string {
  const out = themes.map((t) => ({ name: cleanThemeName(t.name), ...cleanThemeLook(t) }));
  return JSON.stringify({ kind: THEME_FILE_KIND, version: THEME_FILE_VERSION, themes: out }, null, 2) + "\n";
}

/** What a theme file is called: after the theme, or for all of them. */
export function themeFileName(themes: SharedTheme[]): string {
  if (themes.length !== 1) return "myreads-themes.json";
  const slug = themes[0].name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return `${slug || "theme"}.myreads-theme.json`;
}

/* ── Reading what someone sent ──────────────────────────────────────────── */

/** The most text (a file or a paste) read for themes. */
export const MAX_SHARED_TEXT = 1_000_000;
/** The most themes read from one go. */
export const MAX_FOUND = 48;

/** A theme read from a code, a link or a file, checked and ready to add. */
export type FoundTheme = {
  theme: SharedTheme;
  /** Where it came from when that's worth saying: a file's name, or the
   *  look whose code it came in. */
  from: string | null;
  /** What it brought that couldn't come along, in words. */
  dropped: string[];
};

export type ThemeReading = {
  found: FoundTheme[];
  /** What couldn't be read, in words, one each. */
  problems: string[];
};

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Everything a stored own theme can say. */
const KNOWN_KEYS = new Set([
  "id",
  "name",
  "page",
  "card",
  "text",
  "accent",
  "contrast",
  "more",
  "background",
  "glass",
  "corners",
  "cards",
  "headingFont",
  "bodyFont",
]);
const FOUR = ["page", "card", "text", "accent"] as const;
const COLOUR_WORDS: Record<(typeof FOUR)[number], string> = { page: "page", card: "card", text: "text", accent: "accent" };

/** "#ABC" or "abcdef" as "#aabbcc"; anything else as it was. */
function fullHex(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
  if (!m) return value;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return "#" + h.toLowerCase();
}

/** A face named by its id, or by its name as the font menu shows it. */
function faceId(slot: FontSlot, value: unknown): unknown {
  if (typeof value !== "string" || fontById(value)) return value;
  const wanted = value.trim().toLowerCase();
  return fontsFor(slot).find((f) => f.name.toLowerCase() === wanted)?.id ?? value;
}

/** A theme as sent, with what people write by hand made the way it's
 *  stored: short or upper-case colours, faces by their names. */
function tidied(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...raw };
  for (const k of FOUR) out[k] = fullHex(raw[k]);
  if (isObject(raw.more)) out.more = Object.fromEntries(Object.entries(raw.more).map(([k, v]) => [k, fullHex(v)]));
  if (isObject(raw.background)) out.background = { ...raw.background, colour: fullHex(raw.background.colour) };
  if ("headingFont" in raw) out.headingFont = faceId("heading", raw.headingFont);
  if ("bodyFont" in raw) out.bodyFont = faceId("body", raw.bodyFont);
  return out;
}

/** What a theme as sent brought that its checked look lost, in words. */
function leftBehind(raw: Record<string, unknown>, look: OwnThemeLook, newer: boolean): string[] {
  const out: string[] = [];
  const sent = (k: string) => raw[k] !== undefined && raw[k] !== null;
  if (sent("contrast") && raw.contrast !== "aaa" && !look.contrast) out.push("how readable it’s kept");
  if (sent("more")) {
    const count = isObject(raw.more) ? Object.keys(raw.more).length : 1;
    const lost = count - Object.keys(look.more ?? {}).length;
    if (lost > 0) out.push(lost === 1 ? "one of its colours" : `${lost} of its colours`);
  }
  if (sent("background") && !look.background) out.push("its background");
  if (sent("glass") && !look.glass) out.push("its glass");
  if (sent("corners") && look.corners === undefined && raw.corners !== USUAL_CORNERS) out.push("its corners");
  if (sent("cards") && !look.cards) out.push("its card shadows");
  for (const [key, words] of [
    ["headingFont", "heading face"],
    ["bodyFont", "text face"],
  ] as const) {
    if (!sent(key) || look[key]) continue;
    const named = typeof raw[key] === "string" && (raw[key] as string).trim() ? (raw[key] as string).trim().slice(0, 30) : null;
    out.push(named ? `its ${words} (${named} isn’t on this server)` : `its ${words}`);
  }
  const unknown = Object.keys(raw).filter((k) => !KNOWN_KEYS.has(k));
  if (newer || unknown.length > 0) out.push("something from a newer MyReads");
  return out;
}

/** "a", "a and b", "a, b and c". */
export function wordList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

type Reader = {
  found: FoundTheme[];
  problems: string[];
  /** Says a problem once, after the source's name when there is one. */
  say: (problem: string) => void;
  full: boolean;
};

/** One theme as sent → found, or a problem said. */
function take(raw: Record<string, unknown>, r: Reader, from: string | null, newer = false): void {
  if (r.found.length >= MAX_FOUND) {
    if (!r.full) r.say(`Only the first ${MAX_FOUND} themes were read.`);
    r.full = true;
    return;
  }
  const name = cleanThemeName(raw.name);
  const sent = tidied(raw);
  const look = cleanThemeLook(sent);
  if (!look) {
    const missing = FOUR.filter((k) => typeof sent[k] !== "string" || !/^#[0-9a-f]{6}$/.test(sent[k] as string));
    const words = wordList(missing.map((k) => COLOUR_WORDS[k]));
    r.say(
      `“${name}” can’t be added: its ${words} ${missing.length === 1 ? "colour is" : "colours are"} missing or not like #f6f1e7.`,
    );
    return;
  }
  r.found.push({ theme: { name, ...look }, from, dropped: leftBehind(sent, look, newer) });
}

/** Where a code starts: a theme's or a look's, its version, and the colon
 *  (or %3A, from a link someone's app escaped). */
const CODE_START = /MYREADS-(THEME|LOOK)-(\d+)\s*(?::|%3A)/gi;

/** Every code in some text, in order: themes, and the themes a look's
 *  code carries. A code broken over lines by a chat app is joined up. */
function readCodes(text: string, r: Reader, from: string | null): number {
  const starts = [...text.matchAll(CODE_START)];
  let codes = 0;
  starts.forEach((m, i) => {
    codes++;
    const what = m[1].toUpperCase();
    const version = m[2];
    const tail = text.slice(m.index + m[0].length, starts[i + 1]?.index ?? text.length);
    // The code, then maybe more of it after a line break, up to the first
    // thing a code can't have in it.
    const pieces = (/^[\sA-Za-z0-9_-]*/.exec(tail)?.[0] ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 24);
    if (what === "LOOK") {
      const look = pieces.length ? readLookShareCode(`MYREADS-LOOK-${version}:${pieces.join("")}`) : null;
      if (!look) {
        r.say("A look’s code there is cut short or changed. Copy all of it again.");
      } else if (look.ownThemes.length === 0) {
        r.say(`That’s the code for a look, “${look.name}”, and it wears no themes of its own. Paste it into Looks.`);
      } else {
        for (const t of look.ownThemes) if (isObject(t)) take(t, r, from ?? `the look “${look.name}”`);
      }
      return;
    }
    if (!["1", "2", "3"].includes(version)) {
      r.say("A theme’s code from a newer MyReads. This server needs updating to read it.");
      return;
    }
    // The shortest run of pieces that reads, so words after a code don't
    // spoil it and a code split over lines comes back whole.
    for (let n = 1; n <= pieces.length; n++) {
      const read = decode(version, pieces.slice(0, n).join(""));
      if (read) {
        take(read.raw, r, from, read.newer);
        return;
      }
    }
    r.say("A theme’s code there is cut short or changed. Copy all of it again.");
  });
  return codes;
}

/** Themes in a parsed JSON file, or null when it isn't one of the shapes
 *  themes come in: a theme file, a list of themes, one theme, or the
 *  settings in a backup or the preferences, which hold the reader's. */
function themesInJson(parsed: unknown): unknown[] | null {
  if (Array.isArray(parsed)) return parsed;
  if (!isObject(parsed)) return null;
  if (parsed.kind === THEME_FILE_KIND) return Array.isArray(parsed.themes) ? parsed.themes : [];
  if (FOUR.some((k) => k in parsed)) return [parsed];
  if (Array.isArray(parsed.ownThemes)) return parsed.ownThemes;
  if (isObject(parsed.preferences)) return themesInJson(parsed.preferences);
  if (isObject(parsed.settings)) return themesInJson(parsed.settings);
  return null;
}

/**
 * Text someone sent (a paste, or a file's text) → the themes in it,
 * checked, and what couldn't be read. `source` names a file, for its
 * problems and its themes.
 */
export function readSharedThemes(text: string, source: string | null = null): ThemeReading {
  const r: Reader = {
    found: [],
    problems: [],
    say: (p) => {
      const line = source ? `${source}: ${p}` : p;
      if (!r.problems.includes(line)) r.problems.push(line);
    },
    full: false,
  };
  const done = (): ThemeReading => ({ found: r.found, problems: r.problems });
  if (text.length > MAX_SHARED_TEXT) {
    r.say("That’s too big to be themes.");
    return done();
  }
  const trimmed = text.replace(/^\uFEFF/, "").trim();
  if (!trimmed) return done();

  if (/^[[{]/.test(trimmed)) {
    let parsed: unknown;
    let json = true;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      json = false;
    }
    if (json) {
      const items = themesInJson(parsed);
      if (items === null) r.say("That isn’t a file of MyReads themes.");
      else if (items.length === 0) r.say("There are no themes in it.");
      items?.forEach((item, i) => {
        if (typeof item === "string") readCodes(item, r, source);
        else if (isObject(item)) take(item, r, source);
        else r.say(`Theme ${i + 1} in it isn’t a theme.`);
      });
      return done();
    }
  }

  if (readCodes(trimmed, r, source) === 0) {
    r.say(
      source
        ? "There’s no MyReads theme in it."
        : "There’s no MyReads theme in that. A theme’s code starts with MYREADS-THEME, and a theme file ends in .json.",
    );
  }
  return done();
}

/** The first theme in some text, for the studio's Paste a code. */
export function readThemeShareCode(text: string): SharedTheme | null {
  return readSharedThemes(text).found[0]?.theme ?? null;
}

/* ── Adding them ────────────────────────────────────────────────────────── */

/** A theme read, as it would be added beside the reader's own. */
export type ImportChoice = FoundTheme & {
  /** The name it gets: its own, or with a number after it when the reader
   *  has a theme of that name already. */
  name: string;
  /** The reader's theme that looks just the same, by name. */
  already: string | null;
  /** The same look came earlier in what was read. */
  repeat: boolean;
};

/** `name`, or `name 2`, `name 3`… : the first not in `taken` (lower case). */
function freeName(name: string, taken: Set<string>): string {
  if (!taken.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) {
    const suffix = ` ${n}`;
    const candidate = name.slice(0, OWN_THEME_NAME_MAX - suffix.length).trimEnd() + suffix;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

/**
 * What was read, beside the reader's own themes: which look just like one
 * they have, which came twice, and the name each would get, renamed when
 * a theme of theirs (or one picked before it) has that name.
 */
export function planImport(found: FoundTheme[], mine: OwnTheme[], picked: ReadonlySet<number> | null = null): ImportChoice[] {
  const theirs = new Map(mine.map((t) => [lookKey(t), t.name]));
  const taken = new Set(mine.map((t) => t.name.toLowerCase()));
  const seen = new Set<string>();
  return found.map((f, i) => {
    const key = lookKey(f.theme);
    const already = theirs.get(key) ?? null;
    const repeat = !already && seen.has(key);
    seen.add(key);
    const name = already || repeat ? f.theme.name : freeName(f.theme.name, taken);
    if (!already && !repeat && (!picked || picked.has(i))) taken.add(name.toLowerCase());
    return { ...f, name, already, repeat };
  });
}

/** Whether a theme read can be added: not one the reader has, not twice. */
export const canAdd = (c: ImportChoice): boolean => !c.already && !c.repeat;

/** The reader's themes with the picked ones added after them, each with an
 *  id of its own, as many as there's room for. */
export function addSharedThemes(mine: OwnTheme[], picked: ImportChoice[]): { themes: OwnTheme[]; added: OwnTheme[] } {
  const room = Math.max(0, MAX_OWN_THEMES - mine.length);
  const added = picked
    .filter(canAdd)
    .slice(0, room)
    .map((c): OwnTheme => ({ ...cleanThemeLook(c.theme)!, id: newOwnThemeId(), name: cleanThemeName(c.name) }));
  return { themes: [...mine, ...added], added };
}
