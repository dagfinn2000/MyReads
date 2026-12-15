/**
 * The faces a reader can pick in Preferences › Text: one for everything
 * (the app's text), one for headings and one for long text (descriptions,
 * reviews, quotes and notes). Each slot also has "theme", which keeps
 * whatever the theme has there.
 *
 * Every face comes with the app, so a pick looks the same on every device,
 * and none costs a page anything until it's used. They come two ways:
 *
 * - Most are files in public/fonts/<id>/ (`google` below), which
 *   scripts/download-fonts.mjs fetches from Google Fonts with their
 *   licences. Their @font-face rules are only on a page that uses them: the
 *   root layout writes the picked ones into the page (lib/font-files.ts),
 *   and the picker loads the rest (public/fonts/all.css) once it's opened.
 * - The faces the themes use too (next/font in app/layout.tsx and
 *   app/fonts.ts, each exposing its CSS variable), whose rules every page
 *   has, but whose files the browser only fetches once something uses them.
 *
 * The one exception is the device's own book serif, which downloads
 * nothing.
 *
 * The root layout puts the picks on <html> as data-body-font,
 * data-heading-font and data-long-font, with the face itself in
 * --body-face, --heading-face and --long-face (fontStyle below), which
 * globals.css ("Reading preferences") hands to the page.
 *
 * This file imports nothing, so scripts/download-fonts.mjs can read it.
 */

export const FONT_SLOTS = ["body", "heading", "long"] as const;
export type FontSlot = (typeof FONT_SLOTS)[number];

export const FONT_KINDS = ["sans", "serif", "slab", "mono", "hand", "script", "display", "fun"] as const;
export type FontKind = (typeof FONT_KINDS)[number];

export const FONT_KIND_LABELS: Record<FontKind, string> = {
  sans: "Sans serif",
  serif: "Serif",
  slab: "Slab serif",
  mono: "Typewriter and code",
  hand: "Handwriting",
  script: "Script and calligraphy",
  display: "Display",
  fun: "Just for fun",
};

/** Kinds made for big words only, offered for headings alone. */
export const HEADING_ONLY_KINDS: readonly FontKind[] = ["script", "display", "fun"];

export interface FontFace {
  id: string;
  /** As the picker lists it. */
  name: string;
  kind: FontKind;
  /** As CSS font-family: the face's family name (a face in public/fonts),
   *  its CSS variable (app/layout.tsx, app/fonts.ts), or a stack of faces
   *  the device has. */
  face: string;
  /** A few words on what it is, after the name in the picker. */
  note?: string;
  /** The slots it's offered in, when not all three: display faces are for
   *  headings only, and faces too fine or too small for the app's own
   *  little words stay out of "everything". */
  slots?: readonly FontSlot[];
  /** For a face whose files are in public/fonts/<id>/: its family at Google
   *  Fonts, which is also the family its @font-face rules declare. */
  google?: string;
  /** Whether its italics come too (serifs and slabs, which set long text
   *  and its quotes; the others lean their upright letters instead). */
  italic?: boolean;
}

/** After a face, for the moment before it has loaded and for any letter it
 *  hasn't got. */
const FALLBACKS: Record<FontKind, string> = {
  sans: "ui-sans-serif, system-ui, sans-serif",
  serif: "ui-serif, Georgia, serif",
  slab: "Rockwell, ui-serif, Georgia, serif",
  mono: "ui-monospace, monospace",
  hand: "ui-rounded, ui-sans-serif, system-ui, sans-serif",
  script: "ui-serif, Georgia, serif",
  display: "ui-serif, Georgia, serif",
  fun: "ui-sans-serif, system-ui, sans-serif",
};

const LONG_AND_HEADINGS: readonly FontSlot[] = ["heading", "long"];
const HEADINGS: readonly FontSlot[] = ["heading"];

/**
 * A face whose files are in public/fonts/<id>/, by its name at Google
 * Fonts. Script, display and fun faces are for headings only, and serifs
 * and slabs bring their italics.
 */
function shipped(
  google: string,
  kind: FontKind,
  more: { id?: string; name?: string; note?: string; slots?: readonly FontSlot[]; italic?: boolean } = {},
): FontFace {
  return {
    id: more.id ?? google.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    name: more.name ?? google,
    kind,
    face: `"${google}"`,
    note: more.note,
    slots: more.slots ?? (HEADING_ONLY_KINDS.includes(kind) ? HEADINGS : undefined),
    google,
    italic: more.italic ?? (kind === "serif" || kind === "slab"),
  };
}

export const FONTS: readonly FontFace[] = [
  // Sans serif
  { id: "geist", name: "Geist", kind: "sans", face: "var(--font-geist)", note: "the app’s own" },
  { id: "inter", name: "Inter", kind: "sans", face: "var(--font-inter)" },
  shipped("Lexend", "sans", { note: "made for easy reading" }),
  {
    id: "hyperlegible",
    name: "Atkinson Hyperlegible",
    kind: "sans",
    face: "var(--font-hyperlegible)",
    note: "for low vision",
  },
  shipped("Inclusive Sans", "sans", { note: "made for every reader" }),
  shipped("Andika", "sans", { note: "for those learning to read" }),
  shipped("Source Sans 3", "sans", { id: "source-sans", name: "Source Sans" }),
  { id: "open-sans", name: "Open Sans", kind: "sans", face: "var(--font-open-sans)" },
  { id: "roboto", name: "Roboto", kind: "sans", face: "var(--font-roboto)" },
  { id: "noto-sans", name: "Noto Sans", kind: "sans", face: "var(--font-noto-sans)" },
  { id: "ubuntu", name: "Ubuntu Sans", kind: "sans", face: "var(--font-ubuntu)" },
  shipped("Lato", "sans", { note: "Polish for ‘summer’" }),
  shipped("Arimo", "sans", { note: "like Arial" }),
  shipped("IBM Plex Sans", "sans", { note: "IBM’s" }),
  shipped("Fira Sans", "sans", { note: "made for Firefox" }),
  shipped("Schibsted Grotesk", "sans", { note: "Norwegian newspapers’" }),
  shipped("Libre Franklin", "sans", { note: "after Franklin Gothic" }),
  shipped("Overpass", "sans", { note: "after US highway signs" }),
  shipped("Barlow", "sans", { note: "after Californian number plates" }),
  shipped("Plus Jakarta Sans", "sans", { note: "made for Jakarta" }),
  shipped("Work Sans", "sans"),
  shipped("DM Sans", "sans"),
  { id: "figtree", name: "Figtree", kind: "sans", face: "var(--font-figtree)" },
  shipped("Manrope", "sans"),
  shipped("Karla", "sans"),
  { id: "cabin", name: "Cabin", kind: "sans", face: "var(--font-cabin)", note: "after Johnston’s lettering" },
  shipped("Montserrat", "sans", { note: "after old Buenos Aires signs" }),
  shipped("Outfit", "sans", { note: "geometric" }),
  shipped("Jost", "sans", { note: "after Futura" }),
  shipped("Raleway", "sans", { note: "elegant" }),
  shipped("Josefin Sans", "sans", { id: "josefin", note: "1920s geometric" }),
  shipped("Space Grotesk", "sans", { note: "quirky" }),
  shipped("Bricolage Grotesque", "sans", { note: "full of character" }),
  shipped("Exo 2", "sans", { note: "futuristic" }),
  shipped("Rubik", "sans", { note: "softened corners" }),
  { id: "nunito", name: "Nunito", kind: "sans", face: "var(--font-nunito)", note: "rounded" },
  { id: "quicksand", name: "Quicksand", kind: "sans", face: "var(--font-quicksand)", note: "rounded" },
  shipped("Fredoka", "sans", { note: "round and bubbly" }),

  // Serif
  { id: "literata", name: "Literata", kind: "serif", face: "var(--font-literata)", note: "made for ebooks" },
  {
    id: "device-serif",
    name: "Your device’s book serif",
    kind: "serif",
    face: 'ui-serif, "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, Cambria, "Times New Roman"',
    note: "nothing to download",
  },
  shipped("Lora", "serif"),
  shipped("Merriweather", "serif", { note: "sturdy, for screens" }),
  shipped("Source Serif 4", "serif", { id: "source-serif", name: "Source Serif" }),
  shipped("Spectral", "serif", { note: "light and literary" }),
  shipped("Charis SIL", "serif", { note: "after Bitstream Charter" }),
  shipped("PT Serif", "serif", { note: "for Russian type’s 300th year" }),
  shipped("IBM Plex Serif", "serif", { note: "IBM’s" }),
  shipped("STIX Two Text", "serif", { note: "for science journals" }),
  shipped("Tinos", "serif", { note: "like Times New Roman" }),
  { id: "eb-garamond", name: "EB Garamond", kind: "serif", face: "var(--font-eb-garamond)", note: "Renaissance" },
  { id: "baskerville", name: "Libre Baskerville", kind: "serif", face: "var(--font-baskerville)", note: "18th century" },
  shipped("Libre Caslon Text", "serif", { note: "Caslon, the Declaration’s type" }),
  shipped("Ibarra Real Nova", "serif", { note: "from a 1780 Don Quixote" }),
  shipped("Old Standard TT", "serif", { note: "19th-century schoolbooks" }),
  shipped("Sorts Mill Goudy", "serif", { note: "Goudy Old Style, 1915" }),
  shipped("Brygada 1918", "serif", { note: "Polish, from 1918" }),
  shipped("Cardo", "serif", { note: "for scholars of old texts" }),
  shipped("IM Fell English", "serif", { note: "inky, 1670s Oxford", slots: LONG_AND_HEADINGS }),
  shipped("Crimson Pro", "serif", { id: "crimson" }),
  shipped("Newsreader", "serif"),
  shipped("Piazzolla", "serif", { note: "compact, for books" }),
  { id: "alegreya", name: "Alegreya", kind: "serif", face: "var(--font-alegreya)", note: "calligraphic" },
  shipped("Vollkorn", "serif"),
  shipped("Gelasio", "serif", { note: "like Georgia" }),
  { id: "fraunces", name: "Fraunces", kind: "serif", face: "var(--font-fraunces)", note: "soft and a little wonky" },
  shipped("Cormorant Garamond", "serif", { id: "cormorant", note: "fine, best large", slots: LONG_AND_HEADINGS }),

  // Slab serif
  shipped("Bitter", "slab"),
  shipped("Roboto Slab", "slab", { italic: false }),
  shipped("Zilla Slab", "slab", { note: "made for Mozilla" }),
  shipped("Arvo", "slab", { note: "geometric" }),
  shipped("Crete Round", "slab", { note: "warm and rounded" }),
  shipped("Besley", "slab", { note: "after Clarendon, 1845" }),
  shipped("Josefin Slab", "slab", { note: "thin, 1930s", slots: LONG_AND_HEADINGS }),

  // Typewriter and code
  { id: "typewriter", name: "Courier Prime", kind: "mono", face: "var(--font-typewriter)", note: "typewriter" },
  shipped("Special Elite", "mono", { note: "worn typewriter", slots: LONG_AND_HEADINGS }),
  shipped("Cutive Mono", "mono", { note: "light typewriter", slots: LONG_AND_HEADINGS }),
  { id: "space-mono", name: "Space Mono", kind: "mono", face: "var(--font-space-mono)" },
  { id: "jetbrains", name: "JetBrains Mono", kind: "mono", face: "var(--font-jetbrains)" },
  shipped("Geist Mono", "mono", { note: "the app’s own, in mono" }),
  shipped("IBM Plex Mono", "mono", { note: "IBM’s" }),
  shipped("Fira Code", "mono", { note: "Firefox’s, for code" }),
  shipped("Source Code Pro", "mono", { note: "Adobe’s" }),
  shipped("Roboto Mono", "mono", { note: "Android’s" }),
  shipped("Ubuntu Mono", "mono", { note: "Ubuntu’s terminal" }),
  shipped("Inconsolata", "mono", { note: "narrow and clear" }),
  shipped("B612 Mono", "mono", { note: "made for cockpit screens" }),
  shipped("Martian Mono", "mono", { note: "wide" }),
  shipped("Victor Mono", "mono", { note: "with joined-up italics", italic: true }),
  shipped("Xanh Mono", "mono", { note: "a quirky serif", slots: LONG_AND_HEADINGS }),

  // Handwriting
  { id: "patrick-hand", name: "Patrick Hand", kind: "hand", face: "var(--font-hand)" },
  { id: "architect", name: "Architects Daughter", kind: "hand", face: "var(--font-architect)" },
  shipped("Comic Neue", "hand", { note: "Comic Sans, tidied up" }),
  shipped("Playpen Sans", "hand", { note: "made for school" }),
  shipped("Handlee", "hand", { note: "tidy print" }),
  shipped("Delius", "hand", { note: "friendly" }),
  shipped("Coming Soon", "hand", { note: "a child’s print" }),
  shipped("Kalam", "hand", { note: "felt-tip pen" }),
  { id: "caveat", name: "Caveat", kind: "hand", face: "var(--font-caveat)", note: "quick pen", slots: LONG_AND_HEADINGS },
  shipped("Indie Flower", "hand", { note: "bubbly", slots: LONG_AND_HEADINGS }),
  shipped("Shadows Into Light", "hand", { note: "neat and slanted", slots: LONG_AND_HEADINGS }),
  shipped("Gloria Hallelujah", "hand", { note: "comic-book hand", slots: LONG_AND_HEADINGS }),
  shipped("Gochi Hand", "hand", { note: "marker", slots: LONG_AND_HEADINGS }),
  shipped("Schoolbell", "hand", { note: "chalk on a board", slots: LONG_AND_HEADINGS }),
  shipped("Reenie Beanie", "hand", { note: "scrawled", slots: LONG_AND_HEADINGS }),

  // Script and calligraphy, for headings
  shipped("Dancing Script", "script", { note: "lively" }),
  shipped("Homemade Apple", "script", { note: "real joined-up writing" }),
  shipped("Great Vibes", "script", { note: "formal" }),
  shipped("Pinyon Script", "script", { note: "engraved copperplate" }),
  shipped("Parisienne", "script", { note: "French and light" }),
  shipped("Tangerine", "script", { note: "calligraphy, best large" }),
  shipped("Sacramento", "script", { note: "thin, one line" }),
  shipped("Kaushan Script", "script", { note: "rough brush" }),
  shipped("Yellowtail", "script", { note: "1930s sign painter" }),
  shipped("Pacifico", "script", { note: "surf shop" }),
  shipped("Lobster", "script", { note: "bold and retro" }),

  // Display, for headings
  { id: "playfair", name: "Playfair Display", kind: "display", face: "var(--font-playfair)", slots: HEADINGS },
  shipped("DM Serif Display", "display", { id: "dm-serif" }),
  { id: "bodoni", name: "Bodoni Moda", kind: "display", face: "var(--font-bodoni)", note: "high fashion", slots: HEADINGS },
  shipped("Abril Fatface", "display", { note: "1800s posters" }),
  shipped("Instrument Serif", "display", { note: "narrow and chic" }),
  shipped("Young Serif", "display"),
  shipped("Elsie", "display", { note: "Victorian swashes" }),
  shipped("Marcellus", "display", { note: "carved in stone" }),
  { id: "cinzel", name: "Cinzel", kind: "display", face: "var(--font-cinzel)", note: "Roman capitals", slots: HEADINGS },
  shipped("Uncial Antiqua", "display", { note: "Celtic manuscripts" }),
  shipped("Almendra", "display", { note: "a book of fairy tales" }),
  {
    id: "blackletter",
    name: "UnifrakturMaguntia",
    kind: "display",
    face: "var(--font-fraktur)",
    note: "blackletter",
    slots: HEADINGS,
  },
  shipped("Limelight", "display", { note: "Art Deco" }),
  shipped("Poiret One", "display", { note: "thin Art Deco" }),
  shipped("Oswald", "display", { note: "tall and narrow" }),
  shipped("Bebas Neue", "display", { note: "tall capitals" }),
  shipped("Alfa Slab One", "display", { note: "heavy slab, for posters" }),
  shipped("Shrikhand", "display", { note: "bold and curly" }),
  shipped("Syne", "display", { note: "art gallery" }),
  shipped("Unbounded", "display", { note: "wide and round" }),

  // Just for fun, for headings
  { id: "comic", name: "Bangers", kind: "fun", face: "var(--font-bangers)", note: "comic lettering", slots: HEADINGS },
  shipped("Chewy", "fun", { note: "cartoon" }),
  shipped("Permanent Marker", "fun", { note: "marker pen" }),
  shipped("Amatic SC", "fun", { note: "tall, hand-drawn" }),
  shipped("Fredericka the Great", "fun", { note: "drawn in chalk" }),
  shipped("Henny Penny", "fun", { note: "fairy tale" }),
  shipped("Mountains of Christmas", "fun", { note: "festive" }),
  shipped("Creepster", "fun", { note: "horror films" }),
  shipped("Pirata One", "fun", { note: "pirates" }),
  shipped("Metal Mania", "fun", { note: "heavy metal" }),
  shipped("Rye", "fun", { note: "Wild West posters" }),
  shipped("Righteous", "fun", { note: "1970s" }),
  shipped("Bungee", "fun", { note: "street signs" }),
  shipped("Black Ops One", "fun", { note: "army stencil" }),
  shipped("Orbitron", "fun", { note: "space age" }),
  { id: "vt323", name: "VT323", kind: "fun", face: "var(--font-vt323)", note: "old terminal", slots: HEADINGS },
  shipped("Press Start 2P", "fun", { note: "8-bit arcade" }),
  { id: "pixel", name: "DotGothic16", kind: "fun", face: "var(--font-pixel)", note: "pixels", slots: HEADINGS },
];

const BY_ID = new Map(FONTS.map((f) => [f.id, f]));

export function fontById(id: string): FontFace | undefined {
  return BY_ID.get(id);
}

/** The faces offered in a slot, in the picker's order. */
export function fontsFor(slot: FontSlot): FontFace[] {
  return FONTS.filter((f) => !f.slots || f.slots.includes(slot));
}

/** A face with its fallbacks, as CSS font-family. */
export function fontFamily(font: FontFace): string {
  return `${font.face}, ${FALLBACKS[font.kind]}`;
}

/** What the slots held before there were more than three faces: headings
 *  were "sans" (the theme's), "serif" (Literata) or "rounded" (Nunito); long
 *  text "sans" (as everything else) or "serif" (the device's). */
const OLD_CHOICES: Record<FontSlot, Record<string, string>> = {
  body: {},
  heading: { sans: "theme", serif: "literata", rounded: "nunito" },
  long: { sans: "theme", serif: "device-serif" },
};

/** A stored choice for a slot, or "theme" when it isn't one it offers. */
export function pickFont(slot: FontSlot, value: unknown): string {
  if (typeof value !== "string") return "theme";
  const id = OLD_CHOICES[slot][value] ?? value;
  const font = BY_ID.get(id);
  return font && (!font.slots || font.slots.includes(slot)) ? id : "theme";
}

export interface FontPicks {
  bodyFont: string;
  headingFont: string;
  longTextFont: string;
}

const SLOT_PREFS: Record<FontSlot, keyof FontPicks> = {
  body: "bodyFont",
  heading: "headingFont",
  long: "longTextFont",
};

/** The <html> attribute and custom property that carry a slot's face. */
export const FONT_ATTRIBUTES: Record<FontSlot, { attribute: string; property: string }> = {
  body: { attribute: "data-body-font", property: "--body-face" },
  heading: { attribute: "data-heading-font", property: "--heading-face" },
  long: { attribute: "data-long-font", property: "--long-face" },
};

/** The custom properties for the faces picked, for <html>'s style: none
 *  for a slot left to the theme. */
export function fontStyle(picks: FontPicks): Record<string, string> {
  const style: Record<string, string> = {};
  for (const slot of FONT_SLOTS) {
    const font = BY_ID.get(picks[SLOT_PREFS[slot]]);
    if (font) style[FONT_ATTRIBUTES[slot].property] = fontFamily(font);
  }
  return style;
}

/** Whether the long text's face is a serif, which sets numbers as
 *  old-style figures (globals.css). */
export function longTextIsSerif(picks: Pick<FontPicks, "bodyFont" | "longTextFont">): boolean {
  const font = BY_ID.get(picks.longTextFont === "theme" ? picks.bodyFont : picks.longTextFont);
  return font?.kind === "serif" || font?.kind === "slab";
}

/**
 * Puts a slot's pick on <html> straight away, as the root layout will once
 * the change is saved: the attribute (left off for "theme") and the face.
 */
export function applyFont(html: HTMLElement, slot: FontSlot, id: string, picks: FontPicks) {
  const { attribute, property } = FONT_ATTRIBUTES[slot];
  const font = BY_ID.get(id);
  if (font?.google) loadAllFontRules(html.ownerDocument);
  if (font) {
    html.setAttribute(attribute, id);
    html.style.setProperty(property, fontFamily(font));
  } else {
    html.removeAttribute(attribute);
    html.style.removeProperty(property);
  }
  const next = { ...picks, [SLOT_PREFS[slot]]: id };
  html.toggleAttribute("data-long-serif", longTextIsSerif(next));
}

/** The @font-face rules of every face in public/fonts (not the files they
 *  name), which scripts/download-fonts.mjs writes. */
export const ALL_FONT_RULES = "/fonts/all.css";

/**
 * Puts ALL_FONT_RULES on the page, once: for the picker, which shows each
 * face's name in the face, and for a face picked there, until the page is
 * drawn again with the rules of the faces picked (lib/font-files.ts). A
 * face's files still only come once something on the page is set in it.
 */
export function loadAllFontRules(doc: Document = document): void {
  if (doc.querySelector(`link[href="${ALL_FONT_RULES}"]`)) return;
  const link = doc.createElement("link");
  link.rel = "stylesheet";
  link.href = ALL_FONT_RULES;
  doc.head.append(link);
}
