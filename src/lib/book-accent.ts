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

export type BookAccent = { light: string; dark: string };

/** The season where the reader is, by the months as in the northern half
 *  of the world, the way the reading room's calendar season goes. */
export function seasonIn(date: Date, timeZone: string): Season {
  const [year, month] = dayKey(date, timeZone).split("-").map(Number);
  return seasonOn(new Date(year, month - 1, 15));
}

type Rgb = [number, number, number];

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

function parseHex(hex: string): Rgb | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => c / 255) as Rgb;
}

function toHex(rgb: Rgb): string {
  return (
    "#" +
    rgb
      .map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, "0"))
      .join("")
  );
}

/** sRGB (0-1) to OKLCH, hue in degrees. */
function oklch([r, g, b]: Rgb): [number, number, number] {
  const [lr, lg, lb] = [r, g, b].map(toLinear);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360];
}

/** OKLCH to linear sRGB, which may fall outside 0-1 (out of gamut). */
function linearFromOklch(L: number, C: number, h: number): Rgb {
  const A = C * Math.cos((h * Math.PI) / 180);
  const B = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** The colour at this lightness and hue, its chroma lowered until it fits
 *  in sRGB. */
function inGamut(L: number, C: number, h: number): Rgb {
  for (let c = C; c > 0; c -= 0.005) {
    const lin = linearFromOklch(L, c, h);
    if (lin.every((v) => v >= -0.0005 && v <= 1.0005)) return lin.map(fromLinear) as Rgb;
  }
  return linearFromOklch(L, 0, h).map(fromLinear) as Rgb;
}

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast between two "#rrggbb" colours. */
export function contrast(a: string, b: string): number {
  const [x, y] = [a, b].map((h) => luminance(parseHex(h) ?? [0, 0, 0])).sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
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
