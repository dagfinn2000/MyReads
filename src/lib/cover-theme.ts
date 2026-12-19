import { isHex } from "@/lib/colour";
import { coloursFromPalette, ownThemeTokens } from "@/lib/own-themes";

/**
 * A book's page in its cover's colours (Behind a book's page: "Its cover's
 * colours, all through"): the cover's palette made into a light and a dark
 * theme the way the theme studio makes one from a cover (page and cards a
 * quiet tint of its main colour, text a deep or pale shade of it, the
 * accent its most colourful one), every token kept readable
 * (lib/own-themes.ts). The page wears whichever matches the reader's theme.
 *
 * The rules outrank the theme blocks and the accent setting, and stand
 * down while the palette menu tries a theme on (data-theme-preview) and
 * once a theme is picked on the page (components/cover-colours.tsx sets
 * data-cover-colours="off").
 */
const ON = ':root:not([data-theme-preview]):not([data-cover-colours="off"])';

export function coverColoursCss(palette: string[]): string {
  const colours = palette.filter((c) => isHex(c));
  const light = coloursFromPalette(colours, "light");
  const dark = coloursFromPalette(colours, "dark");
  if (!light || !dark) return "";
  const block = (selector: string, c: typeof light) =>
    `${selector}{${Object.entries(ownThemeTokens(c))
      .map(([k, v]) => `${k}:${v}`)
      .join(";")}}`;
  return [block(`html${ON}:not(.dark)`, light), block(`html${ON}.dark`, dark)].join("\n");
}
