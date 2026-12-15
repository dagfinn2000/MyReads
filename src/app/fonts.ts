import {
  Alegreya,
  Bodoni_Moda,
  Caveat,
  Cinzel,
  EB_Garamond,
  Figtree,
  Libre_Baskerville,
  Quicksand,
  Space_Mono,
} from "next/font/google";

/*
 * Faces a reader can pick for the app's text, headings and long text
 * (Preferences › Text, lib/fonts.ts) that other parts of the app use too,
 * besides the ones the restyled themes bring (app/layout.tsx): headings
 * and labels in themes such as ChromeOS, Herbarium, Washi, Observatory,
 * Speakeasy, Library Stamp and Field Guide, and own words in a hand
 * (Caveat). Every other face in the picker comes in public/fonts, whose
 * rules no page carries until it's picked. None of these is preloaded, so
 * a face is only fetched once something on the page uses it.
 *
 * Variable faces, one file for every weight, so each adds as few rules as
 * it can to the CSS every page loads. Only the serifs most likely to set
 * long text bring their italics (a quote's note is in italic); the others
 * lean their upright letters instead. (next/font wants each call's options
 * written out in full.)
 */
const figtree = Figtree({ subsets: ["latin"], preload: false, variable: "--font-figtree" });
const quicksand = Quicksand({ subsets: ["latin"], preload: false, variable: "--font-quicksand" });

const ebGaramond = EB_Garamond({ subsets: ["latin"], style: ["normal", "italic"], preload: false, variable: "--font-eb-garamond" });
const baskerville = Libre_Baskerville({ subsets: ["latin"], style: ["normal", "italic"], preload: false, variable: "--font-baskerville" });
const alegreya = Alegreya({ subsets: ["latin"], preload: false, variable: "--font-alegreya" });

const spaceMono = Space_Mono({ subsets: ["latin"], preload: false, weight: ["400", "700"], variable: "--font-space-mono" });
const caveat = Caveat({ subsets: ["latin"], preload: false, variable: "--font-caveat" });

const bodoni = Bodoni_Moda({ subsets: ["latin"], preload: false, variable: "--font-bodoni" });
const cinzel = Cinzel({ subsets: ["latin"], preload: false, variable: "--font-cinzel" });

/** Their CSS variables, as classes for <html>. */
export const PICKABLE_FONT_VARIABLES = [
  figtree,
  quicksand,
  ebGaramond,
  baskerville,
  alegreya,
  spaceMono,
  caveat,
  bodoni,
  cinzel,
]
  .map((f) => f.variable)
  .join(" ");
