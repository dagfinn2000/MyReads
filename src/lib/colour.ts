/**
 * Colour arithmetic shared by the accents that follow a book's cover
 * (lib/book-accent.ts) and the reader's own themes (lib/own-themes.ts):
 * "#rrggbb" in and out, OKLCH for changing a colour's lightness while
 * keeping its hue, and WCAG contrast for checking text stays readable.
 */

/** sRGB channels, each 0-1. */
export type Rgb = [number, number, number];

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

/** "#rrggbb" (the # optional, any case) to channels, or null. */
export function parseHex(hex: string): Rgb | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => c / 255) as Rgb;
}

/** Channels to "#rrggbb", each held to 0-1 first. */
export function toHex(rgb: Rgb): string {
  return (
    "#" +
    rgb
      .map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, "0"))
      .join("")
  );
}

/** Whether a value is a "#rrggbb" colour, lower case, as stored. */
export function isHex(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/.test(value);
}

/** sRGB (0-1) to OKLCH: lightness 0-1, chroma, hue in degrees. */
export function oklch([r, g, b]: Rgb): [number, number, number] {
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
export function inGamut(L: number, C: number, h: number): Rgb {
  for (let c = C; c > 0; c -= 0.005) {
    const lin = linearFromOklch(L, c, h);
    if (lin.every((v) => v >= -0.0005 && v <= 1.0005)) return lin.map(fromLinear) as Rgb;
  }
  return linearFromOklch(L, 0, h).map(fromLinear) as Rgb;
}

/** "#rrggbb" for an OKLCH colour, brought into sRGB by lowering its
 *  chroma. */
export function oklchHex(L: number, C: number, h: number): string {
  return toHex(inGamut(Math.min(1, Math.max(0, L)), Math.max(0, C), h));
}

/** A "#rrggbb" colour's OKLCH, or black's for anything else. */
export function hexOklch(hex: string): [number, number, number] {
  return oklch(parseHex(hex) ?? [0, 0, 0]);
}

/** WCAG relative luminance, 0 (black) to 1 (white). */
export function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast between two "#rrggbb" colours. */
export function contrast(a: string, b: string): number {
  const [x, y] = [a, b].map((h) => luminance(parseHex(h) ?? [0, 0, 0])).sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** Two "#rrggbb" colours mixed in OKLab, `t` of the way from `a` to `b`. */
export function mix(a: string, b: string, t: number): string {
  const lab = (hex: string) => {
    const [L, C, h] = hexOklch(hex);
    return [L, C * Math.cos((h * Math.PI) / 180), C * Math.sin((h * Math.PI) / 180)];
  };
  const [L1, A1, B1] = lab(a);
  const [L2, A2, B2] = lab(b);
  const L = L1 + (L2 - L1) * t;
  const A = A1 + (A2 - A1) * t;
  const B = B1 + (B2 - B1) * t;
  return oklchHex(L, Math.hypot(A, B), ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360);
}

/**
 * `fg` made readable on every colour in `backgrounds`: its lightness moved
 * away from theirs, keeping its hue, until each pair reaches `ratio`.
 * Darker when the backgrounds are light, lighter when they're dark. A
 * colour that already passes comes back as it was. If even the far end
 * can't reach the ratio, the far end it is: black or white.
 */
export function readableOn(fg: string, backgrounds: string[], ratio: number): string {
  const passes = (hex: string) => backgrounds.every((bg) => contrast(hex, bg) >= ratio);
  if (passes(fg)) return fg;
  const light =
    backgrounds.reduce((sum, bg) => sum + luminance(parseHex(bg) ?? [0, 0, 0]), 0) / backgrounds.length > 0.18;
  const [L, C, h] = hexOklch(fg);
  const step = light ? -0.005 : 0.005;
  for (let l = L + step; light ? l >= 0 : l <= 1; l += step) {
    const hex = oklchHex(l, C, h);
    if (passes(hex)) return hex;
  }
  return light ? "#000000" : "#ffffff";
}

/** What a colour would be called, in a word or two, for finding a theme by
 *  colour ("green", "navy blue", "cream"): its OKLCH hue, and its lightness
 *  for the shades with names of their own. "" for what isn't "#rrggbb". */
export function colourWords(hex: string): string {
  const rgb = parseHex(hex);
  if (!rgb) return "";
  const [L, C, h] = oklch(rgb);
  if (C < 0.035) {
    if (C >= 0.012 && L >= 0.85 && h >= 50 && h <= 115) return "cream white";
    if (L >= 0.93) return "white";
    if (L <= 0.25) return "black";
    return "grey gray";
  }
  if (h >= 30 && h < 75 && C < 0.12 && L < 0.62) return "brown";
  if (h >= 345 || h < 35) return L >= 0.72 ? "pink" : L < 0.4 ? "red maroon wine" : "red";
  if (h < 70) return L < 0.55 ? "brown" : L >= 0.85 ? "peach orange" : "orange";
  if (h < 115) return L < 0.55 ? "olive brown" : "yellow gold";
  if (h < 165) return "green";
  if (h < 215) return "teal turquoise";
  if (h < 270) return L < 0.38 ? "navy blue" : "blue";
  if (h < 315) return L >= 0.8 ? "lilac lavender purple" : "purple violet";
  return L >= 0.78 ? "pink" : "magenta pink";
}

/** `top` laid over `base` at `alpha` (0-1), as the browser paints a
 *  see-through colour: each sRGB channel `alpha` of the way across. */
export function over(base: string, top: string, alpha: number): string {
  const a = parseHex(base) ?? [0, 0, 0];
  const b = parseHex(top) ?? [0, 0, 0];
  const t = Math.min(1, Math.max(0, alpha));
  return toHex(a.map((c, i) => c + (b[i] - c) * t) as Rgb);
}

/** A "#rrggbb" colour at an opacity (0-1), as CSS: "rgb(r g b / a)". */
export function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = (parseHex(hex) ?? [0, 0, 0]).map((c) => Math.round(c * 255));
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 1000) / 1000;
  return `rgb(${r} ${g} ${b} / ${a})`;
}

/** A "#rrggbb" colour as hue (0-360), saturation and value (0-1), the
 *  way a colour picker's square and hue strip lay colours out. */
export function hexHsv(hex: string): [number, number, number] {
  const [r, g, b] = parseHex(hex) ?? [0, 0, 0];
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  return [((h * 60) + 360) % 360, max === 0 ? 0 : d / max, max];
}

/** Hue (0-360), saturation and value (0-1) to "#rrggbb". */
export function hsvHex(h: number, s: number, v: number): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return toHex([f(5), f(3), f(1)]);
}
