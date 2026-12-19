import { readableOn } from "@/lib/colour";
import type { Preferences, Wallpaper } from "@/lib/preferences";

/**
 * The reader's own accent colour and photo, as custom properties on
 * <html> (the root layout writes them for the first paint, and the Account
 * page as they change: lib/preferences-html.ts). globals.css picks them up
 * while accent "own" and background "photo" are chosen.
 */

/** The shades of the reader's colour that read as the accent: as dark as
 *  white text on it needs in light themes (4.5:1 on white too), as light
 *  as near-black text on it needs in dark ones, keeping its hue. */
export function ownAccentShades(hex: string): { light: string; dark: string } {
  return { light: readableOn(hex, ["#ffffff"], 4.5), dark: readableOn(hex, ["#111111"], 4.5) };
}

/** The page tone, 0-1 in sRGB, the veiled photo has to stay at least as
 *  light as in light themes (and as dark as in dark ones) for the page's
 *  text to read well over its darkest (lightest) part: about 0.4 and 0.08
 *  in luminance, which keeps near-black text 7:1 and the photo page's
 *  sturdier muted text 4.5:1 (globals.css), and the same in dark. The page
 *  colours are taken a little short of white and black, for themes whose
 *  pages are tinted. */
const LIGHT = { needs: 0.665, page: 0.94 };
const DARK = { needs: 0.32, page: 0.12 };

/** How much of the page colour lies over the photo, 0-1, in light and in
 *  dark themes: what its tones need, and then the reader's `dim` of the
 *  rest. */
export function wallpaperVeils(w: Pick<Wallpaper, "dim" | "low" | "high">): { light: number; dark: number } {
  const low = w.low / 255;
  const high = w.high / 255;
  const floorLight = low >= LIGHT.needs ? 0 : (LIGHT.needs - low) / (LIGHT.page - low);
  const floorDark = high <= DARK.needs ? 0 : (high - DARK.needs) / (high - DARK.page);
  const veil = (floor: number) => {
    const f = Math.min(1, Math.max(0, floor));
    return f + (1 - f) * (w.dim / 100);
  };
  return { light: veil(floorLight), dark: veil(floorDark) };
}

/** A photo's darkest and lightest tones (2nd and 98th percentile of a
 *  small copy, which stands in for the blur), 0-255 as sRGB greys of the
 *  same luminance. */
export function photoTones(data: Uint8ClampedArray): { low: number; high: number } {
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const grey = (y: number) => (y <= 0.0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - 0.055) * 255;
  const tones: number[] = [];
  for (let i = 0; i < data.length; i += 4) {
    tones.push(grey(0.2126 * lin(data[i]) + 0.7152 * lin(data[i + 1]) + 0.0722 * lin(data[i + 2])));
  }
  if (tones.length === 0) return { low: 0, high: 255 };
  tones.sort((a, b) => a - b);
  const at = (q: number) => Math.round(tones[Math.min(tones.length - 1, Math.floor(q * tones.length))]);
  return { low: at(0.02), high: at(0.98) };
}

export function ownLookStyle(
  prefs: Pick<Preferences, "ownAccent" | "wallpaper">,
): Record<string, string> {
  const style: Record<string, string> = {};
  if (prefs.ownAccent) {
    const { light, dark } = ownAccentShades(prefs.ownAccent);
    style["--own-accent-light"] = light;
    style["--own-accent-dark"] = dark;
  }
  const w = prefs.wallpaper;
  if (w.url) {
    // The url is checked against WALLPAPER_URL when read, so nothing in it
    // can end the string.
    style["--wallpaper"] = `url("${w.url}")`;
    style["--wallpaper-blur"] = `${w.blur}px`;
    const { light, dark } = wallpaperVeils(w);
    style["--wallpaper-veil-light"] = `${(light * 100).toFixed(1)}%`;
    style["--wallpaper-veil-dark"] = `${(dark * 100).toFixed(1)}%`;
    style["--wallpaper-position"] = w.position === "center" ? "center" : `center ${w.position}`;
  }
  return style;
}

/** The custom properties ownLookStyle can write, to clear the ones a new
 *  value no longer has. */
export const OWN_LOOK_PROPERTIES = [
  "--own-accent-light",
  "--own-accent-dark",
  "--wallpaper",
  "--wallpaper-blur",
  "--wallpaper-veil-light",
  "--wallpaper-veil-dark",
  "--wallpaper-position",
];
