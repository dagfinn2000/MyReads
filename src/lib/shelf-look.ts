import type { CSSProperties } from "react";

/**
 * A shelf's own look: an emoji before its name and a colour, on shelves of
 * both kinds (Shelf.emoji/colour, SmartShelf.emoji/colour). Both are
 * optional. Chosen in the New shelf dialog and in Manage shelves
 * (components/shelf-look-picker.tsx), and shown wherever the shelf is: its
 * chip, the book page's Shelves card, the library grouped by shelf, quick
 * find, and a friend's view of a shared shelf (components/shelf-mark.tsx).
 *
 * A colour is stored as a key, never as a value: each is a hue and a
 * strength that globals.css (.shelf-look) turns into a darker ink on light
 * pages and a lighter one on dark pages, so it reads on every theme. Text
 * is never drawn in it; it tints a chip, rules a heading and ticks a box.
 */
export interface ShelfLook {
  emoji: string | null;
  colour: string | null;
}

export interface ShelfColour {
  key: string;
  name: string;
  /** OKLCH hue, 0–360. */
  hue: number;
  /** OKLCH chroma: how strong it is. */
  chroma: number;
}

/** Book-cloth colours, in the order of the picker: round the colour wheel,
 *  then the two quiet ones. */
export const SHELF_COLOURS: readonly ShelfColour[] = [
  { key: "rose", name: "Rose", hue: 12, chroma: 0.13 },
  { key: "rust", name: "Rust", hue: 42, chroma: 0.13 },
  { key: "ochre", name: "Ochre", hue: 78, chroma: 0.12 },
  { key: "olive", name: "Olive", hue: 115, chroma: 0.1 },
  { key: "moss", name: "Moss", hue: 150, chroma: 0.11 },
  { key: "teal", name: "Teal", hue: 192, chroma: 0.09 },
  { key: "cornflower", name: "Cornflower", hue: 252, chroma: 0.12 },
  { key: "indigo", name: "Indigo", hue: 280, chroma: 0.14 },
  { key: "plum", name: "Plum", hue: 318, chroma: 0.12 },
  { key: "berry", name: "Berry", hue: 352, chroma: 0.14 },
  { key: "walnut", name: "Walnut", hue: 58, chroma: 0.055 },
  { key: "slate", name: "Slate", hue: 255, chroma: 0.025 },
];

const BY_KEY = new Map(SHELF_COLOURS.map((c) => [c.key, c]));

/** The colour a key names, or null for none or one that's not known. */
export function shelfColour(key: string | null | undefined): ShelfColour | null {
  return (key && BY_KEY.get(key)) || null;
}

/**
 * Emoji the picker offers, for the kinds of shelves people keep. Any other
 * emoji can be typed or pasted in.
 */
export const SHELF_EMOJI: readonly string[] = [
  "📚", "📖", "📕", "📗", "📘", "📙", "🔖", "✨",
  "⭐", "❤️", "🔥", "💎", "🏆", "🌙", "☀️", "🌧️",
  "🌿", "🌸", "🍂", "❄️", "🌊", "🏔️", "🗺️", "🧭",
  "🚀", "🪐", "👽", "🤖", "🐉", "🧙", "🗡️", "🏰",
  "👻", "🕵️", "🔪", "💀", "🧪", "🧠", "💡", "🏛️",
  "🎭", "🎨", "🎵", "🍳", "☕", "🍷", "🌍", "✈️",
  "💼", "💰", "🧘", "🌱", "🐾", "🧸", "🎓", "😂",
  "💔", "🤝", "⏳", "🎁",
];

let segmenter: Intl.Segmenter | null | undefined;

/** How many characters a reader would count in `s`. */
function graphemes(s: string): number {
  if (segmenter === undefined) {
    segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl
      ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
      : null;
  }
  if (segmenter) return Array.from(segmenter.segment(s)).length;
  // No segmenter: joiners, variation selectors, keycaps, skin tones and
  // tags add to the character before them, and a pair of regional
  // indicators is one flag. That covers nearly every emoji.
  const points = Array.from(s);
  let n = 0;
  for (let i = 0; i < points.length; i++) {
    const ch = points[i];
    if (/[\uFE0F\u20E3\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}]/u.test(ch)) continue;
    if (ch === "\u200D") {
      n--;
      continue;
    }
    if (/\p{Regional_Indicator}/u.test(ch) && /\p{Regional_Indicator}/u.test(points[i + 1] ?? "")) i++;
    n++;
  }
  return n;
}

/**
 * One emoji, as typed or pasted (spaces round it dropped), or null for
 * anything else: nothing, words, two emoji, a letter. Flags, keycaps, skin
 * tones and families joined with zero-width joiners all count as one.
 */
export function cleanEmoji(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (!s || s.length > 32) return null;
  if (!/\p{Extended_Pictographic}|\p{Regional_Indicator}{2}|\u20E3/u.test(s)) return null;
  // Nothing but the emoji itself: no letters or digits tagging along
  // (a keycap's digit is part of it, so those are checked as one piece).
  if (graphemes(s) !== 1) return null;
  return s;
}

/**
 * A look as sent from a form or the client, cleaned: an emoji that isn't
 * one, or a colour that isn't known, becomes none. `undefined` fields are
 * kept out, so a change can leave the other half as it is.
 */
export function cleanShelfLook(raw: unknown): Partial<ShelfLook> {
  if (!raw || typeof raw !== "object") return {};
  const { emoji, colour } = raw as Record<string, unknown>;
  const look: Partial<ShelfLook> = {};
  if (emoji !== undefined) look.emoji = cleanEmoji(emoji);
  if (colour !== undefined) look.colour = shelfColour(typeof colour === "string" ? colour : null)?.key ?? null;
  return look;
}

/** The custom properties that colour a `.shelf-look` element, or nothing
 *  for a shelf with no colour. */
export function shelfLookStyle(colour: string | null | undefined): CSSProperties | undefined {
  const c = shelfColour(colour);
  if (!c) return undefined;
  return { "--shelf-h": c.hue, "--shelf-c": c.chroma } as CSSProperties;
}
