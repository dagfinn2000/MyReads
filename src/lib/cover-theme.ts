import { isHex, over, readableOn } from "@/lib/colour";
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
 *
 * They also stand down under the whole-app restyles that paint their own
 * surfaces in their own inks: Desktop 95's grey windows, Card Catalogue's
 * oak and index cards, the Terminal and CRT Amber screens. The cover's
 * text was held readable on the cover's page and cards, not on those
 * (2.95:1 on Desktop 95's grey), and those looks are all about their own
 * colours.
 */
const OWN_COLOURS = ["desktop-95", "card-catalogue", "terminal", "terminal-light", "crt-amber"];
const ON =
  ':root:not([data-theme-preview]):not([data-cover-colours="off"])' +
  OWN_COLOURS.map((id) => `:not(.theme-is-${id})`).join("");

/** Gnome's red buttons sit on a solid tint of the page, 14% of its own red
 *  (restyles.css): deeper than the page the cover's red was held on. */
const GNOME_DANGER_TINT = 0.14;

export function coverColoursCss(palette: string[]): string {
  const colours = palette.filter((c) => isHex(c));
  const light = coloursFromPalette(colours, "light");
  const dark = coloursFromPalette(colours, "dark");
  if (!light || !dark) return "";
  const block = (selector: string, c: typeof light) =>
    `${selector}{${Object.entries(ownThemeTokens(c))
      .map(([k, v]) => `${k}:${v}`)
      .join(";")}}`;
  const page = ownThemeTokens(light);
  const danger = readableOn(page["--destructive"], [over(page["--background"], "#c30000", GNOME_DANGER_TINT)], 4.5);
  return [
    block(`html${ON}:not(.dark)`, light),
    block(`html${ON}.dark`, dark),
    ...(danger === page["--destructive"] ? [] : [`html${ON}.theme-is-gnome:not(.dark){--destructive:${danger}}`]),
  ].join("\n");
}
