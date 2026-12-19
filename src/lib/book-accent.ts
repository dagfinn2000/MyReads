/**
 * The accent colours that follow something (Look > Colours and page >
 * Accent colour): the time of year, or the book being read. The season's
 * shades are fixed in globals.css; a book's are worked out here from its
 * cover's main colour, keeping its hue and tempering it to an accent that
 * reads like the fixed ones: a deeper shade for light themes, with white
 * text on it, and a lighter one for dark themes, with near-black text.
 */

import { seasonOn, type Season } from "@/lib/room-styles";
import { dayKey } from "@/lib/dates";
import { contrast, inGamut, oklch, parseHex, toHex } from "@/lib/colour";

export { contrast };

export type BookAccent = { light: string; dark: string };

/** The season where the reader is, by the months as in the northern half
 *  of the world, the way the reading room's calendar season goes. */
export function seasonIn(date: Date, timeZone: string): Season {
  const [year, month] = dayKey(date, timeZone).split("-").map(Number);
  return seasonOn(new Date(year, month - 1, 15));
}

/** Below this chroma a cover is black, white or grey, with no hue for the
 *  accent to follow. */
const GREY = 0.035;

/** What the shades must reach: the light one against white (its button
 *  text), the dark one against #111111 (its button text). Both with room
 *  to spare, so links in them still pass 4.5:1 on a cream or a dark grey
 *  page. */
export const LIGHT_MIN = 5.5;
export const DARK_MIN = 6.5;

/**
 * The accent for a cover whose main colour is `hex`: its hue, at the
 * chroma of a quiet accent, as light as passes on white for light themes
 * and as dark as passes on near-black for dark ones. Null for a grey
 * cover or a colour that can't be read.
 */
export function bookAccent(hex: string): BookAccent | null {
  const rgb = parseHex(hex);
  if (!rgb) return null;
  const [, C, h] = oklch(rgb);
  if (C < GREY) return null;
  let light = "#000000";
  for (let L = 0.6; L > 0.2; L -= 0.01) {
    light = toHex(inGamut(L, Math.min(Math.max(C, 0.06), 0.13), h));
    if (contrast(light, "#ffffff") >= LIGHT_MIN) break;
  }
  let dark = "#ffffff";
  for (let L = 0.72; L < 1; L += 0.01) {
    dark = toHex(inGamut(L, Math.min(Math.max(C, 0.05), 0.11), h));
    if (contrast(dark, "#111111") >= DARK_MIN) break;
  }
  return { light, dark };
}

/** "#rrggbb" for an HSL colour given in degrees and percentages, as the
 *  drawn covers are (lib/cover-art.ts). */
export function hslHex(hue: number, saturation: number, lightness: number): string {
  const s = saturation / 100;
  const l = lightness / 100;
  const k = (n: number) => (n + hue / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return toHex([f(0), f(8), f(4)]);
}
