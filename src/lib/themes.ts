/**
 * Theme registry for the picker. The actual palettes live in globals.css as
 * `[data-theme="…"]` CSS-variable blocks; this module only carries the
 * metadata the UI needs (names, light/dark mode, swatch colors).
 *
 * Three palettes (Dracula, Everforest, Solarized Light) are ported from
 * dagfinn2000/dashify; the rest are MyReads' own, and each one claims a
 * look no other theme has. Some put the accent across the colour wheel
 * from the page (wine with sea-glass, olive with lavender, chartreuse with
 * aubergine). Some are a kind of theme rather than a colour: duotones,
 * monochromes, high contrast in both modes, greyscale with one red, mixed
 * pastels, brown paper, blue-ink text. The newest are set apart by more
 * than colour: a picture behind the page, cards in a second colour,
 * outlined cards with hard shadows, cards under glass, a top bar of its
 * own (see "Beyond colour" in globals.css). Last is the Silly set, absurd
 * on purpose, which the palette menu lists apart. The palette menu sorts
 * the rest by kind (THEME_CATEGORIES). Several come as a light and a dark
 * pair, the second sharing the first's rules: Terminal and Terminal
 * Light, Blueprint and Whiteprint, Newsprint, Notebook, E-Paper and
 * Letterpress and their Dark sides. Themes that turned out
 * to be lookalikes of another, or too busy to live with, were retired: a
 * migration moved saved choices of them to the closest one left
 * (prisma/migrations/20261209153000_update_old_settings).
 * Dark-mode themes additionally get the `dark` class on <html> so Tailwind
 * `dark:` variants (status badges etc.) follow along.
 */
import {
  ownThemeMode,
  ownThemeTokens,
  ownThemeVars,
  parseOwnThemeRefsAttribute,
  type OwnTheme,
  type OwnThemeRef,
} from "@/lib/own-themes";

/** The kinds of theme the palette menu sorts them into, in its order.
 *  Within a kind the light themes come first, then the dark ones. */
export const THEME_CATEGORIES = [
  { id: "plain", label: "Plain" },
  { id: "reading", label: "Easy reading" },
  { id: "glass", label: "Glass" },
  { id: "pairs", label: "Colour pairs" },
  { id: "craft", label: "Design and craft" },
  { id: "paper", label: "Paper and print" },
  { id: "scenes", label: "Scenes" },
  { id: "screens", label: "Desktops and screens" },
  { id: "silly", label: "Silly", hint: "not recommended" },
] as const;
export type ThemeCategory = (typeof THEME_CATEGORIES)[number]["id"];

export interface ThemeDef {
  id: string;
  name: string;
  mode: "light" | "dark";
  /** Which kind of theme it is, for the palette menu (THEME_CATEGORIES).
   *  The Silly set is "silly", and only it. */
  category: ThemeCategory | "own";
  /** A few words on what the theme is for, or which theme it's the light
   *  or dark side of, shown on hover after "Light theme" or "Dark theme". */
  note?: string;
  /** [background, accent] — used to draw the picker swatch. */
  swatch: [string, string];
  /** For a theme that is more than two colours: a CSS background drawn
   *  over the swatch's page colour (its page picture, its cards' second
   *  colour, its outlines or rules), so the swatch shows that too. */
  pattern?: string;
  /** Only on the Silly set: a line about the theme, shown on hover. */
  silly?: string;
  /** Brings its own picture behind the page (--page-gradient in its CSS
   *  block), which shows instead of the Background chosen in Preferences
   *  while this theme is on. */
  ownBackground?: true;
  /** Brings things that move over its picture too (fireflies in Wildwood,
   *  falling leaves in Birchwood), drawn by components/background-scene.tsx
   *  in place of the Background's scene; they hold still while motion is
   *  off. */
  scene?: "fireflies" | "leaves";
}

/** A kind's themes in the order the menu shows them: the light ones
 *  first, then the dark, each in the order THEMES lists them. */
export function themesOfCategory(themes: ThemeDef[], category: ThemeCategory): ThemeDef[] {
  const members = themes.filter((t) => t.category === category);
  return [...members.filter((t) => t.mode === "light"), ...members.filter((t) => t.mode === "dark")];
}

/** What the second line says about a theme under the pointer: a silly
 *  one's joke, or whether it's light or dark and its note, if it has one. */
export function themeLine(t: ThemeDef): string {
  if (t.silly) return t.silly;
  const mode = `${t.mode === "light" ? "Light" : "Dark"} theme`;
  return t.note ? `${mode} · ${t.note}` : mode;
}

/** The reader's own themes as the palette menu shows themes: under "Your
 *  own", by their worked-out page and accent colours. */
export function ownThemeDefs(own: OwnTheme[]): ThemeDef[] {
  return own.map((t) => {
    const tokens = ownThemeTokens(t);
    const vars = ownThemeVars(t);
    // A glow or gradient behind the page shows on the swatch too; a
    // pattern's dots and lines are too fine for it.
    const picture = t.background && (t.background.kind === "glow" || t.background.kind === "gradient") ? vars["--page-gradient"] : undefined;
    return {
      id: t.id,
      name: t.name,
      mode: ownThemeMode(t),
      category: "own",
      note: t.glass ? "one of your own, under glass" : "one of your own",
      swatch: [tokens["--background"], tokens["--primary"]],
      ...(picture ? { pattern: picture } : {}),
      ...(t.background ? { ownBackground: true as const } : {}),
    };
  });
}

export const THEME_STORAGE_KEY = "myreads-theme";

/** A theme for this browser only ("Only on this device" in the picker):
 *  while one is stored it wins over the account's theme here, and the
 *  account's theme, which other devices keep, is left alone. */
export const DEVICE_THEME_STORAGE_KEY = "myreads-device-theme";

export const THEMES: ThemeDef[] = [
  // Built-in shadcn bases (no data-theme CSS block needed).
  { id: "light", name: "Light", mode: "light", category: "plain", swatch: ["#ffffff", "#343434"] },
  { id: "dark", name: "Dark", mode: "dark", category: "plain", swatch: ["#252525", "#ebebeb"] },

  // Dark palettes
  { id: "dracula", name: "Dracula", mode: "dark", category: "plain", swatch: ["#282a36", "#bd93f9"] },
  { id: "everforest", name: "Everforest", mode: "dark", category: "plain", swatch: ["#2d353b", "#83c092"] },
  { id: "synthwave", name: "Synthwave", mode: "dark", category: "plain", swatch: ["#171122", "#ff5ed0"] },
  { id: "abyss", name: "Abyss", mode: "dark", category: "plain", swatch: ["#05202b", "#2ad4c4"] },
  { id: "sepia", name: "Sepia", mode: "dark", category: "reading", swatch: ["#3b2c21", "#e3b27a"] },
  { id: "bordeaux", name: "Bordeaux", mode: "dark", category: "pairs", note: "wine red and sea-glass green", swatch: ["#2c0d14", "#6fd6c6"] },
  { id: "riviera", name: "Riviera", mode: "dark", category: "pairs", note: "ultramarine and peach", swatch: ["#0f1640", "#ffb38a"] },
  { id: "provence", name: "Provence", mode: "dark", category: "pairs", note: "olive and lavender", swatch: ["#21250d", "#c9b6ff"] },
  { id: "terracotta", name: "Terracotta", mode: "dark", category: "pairs", note: "clay and sky blue", swatch: ["#3d1a0c", "#8fd3ff"] },
  { id: "dragonfruit", name: "Dragonfruit", mode: "dark", category: "pairs", note: "magenta and lime", swatch: ["#3a0a31", "#bff25c"] },
  { id: "iris", name: "Iris", mode: "dark", category: "pairs", note: "royal purple and saffron", swatch: ["#2a0c47", "#ffd24d"] },
  { id: "camellia", name: "Camellia", mode: "dark", category: "pairs", note: "moss green and camellia pink", swatch: ["#10240f", "#ffa6c3"] },
  { id: "faience", name: "Faience", mode: "dark", category: "pairs", note: "bronze and turquoise", swatch: ["#2a210d", "#48d1c4"] },
  { id: "woodblock", name: "Woodblock", mode: "dark", category: "pairs", note: "Prussian blue and vermilion", swatch: ["#072a45", "#ff6b4a"] },
  { id: "peacock", name: "Peacock", mode: "dark", category: "pairs", note: "peacock green-blue and mustard", swatch: ["#06302f", "#f2b631"] },
  { id: "mulberry", name: "Mulberry", mode: "dark", category: "pairs", note: "mulberry and sky blue", swatch: ["#26122a", "#8ccfff"] },
  { id: "chestnut", name: "Chestnut", mode: "dark", category: "pairs", note: "chestnut brown and rose", swatch: ["#462900", "#ffadc0"] },
  { id: "cranberry", name: "Cranberry", mode: "dark", category: "pairs", note: "cranberry and periwinkle", swatch: ["#571a28", "#b4bcff"] },
  { id: "quince", name: "Quince", mode: "dark", category: "pairs", note: "rosewood and lemon", swatch: ["#3e2a2d", "#f2e46b"] },
  { id: "thistle", name: "Thistle", mode: "dark", category: "pairs", note: "dusky violet and mint", swatch: ["#36274e", "#8eeec4"] },
  { id: "orchard", name: "Orchard", mode: "dark", category: "pairs", note: "forest green and apricot", swatch: ["#103a1c", "#ffbe8a"] },
  { id: "anemone", name: "Anemone", mode: "dark", category: "pairs", note: "petrol blue and orchid", swatch: ["#103545", "#f2a9e6"] },
  { id: "indigo", name: "Indigo", mode: "dark", category: "pairs", note: "indigo and chartreuse", swatch: ["#232d54", "#d0ec6a"] },
  { id: "fig", name: "Fig", mode: "dark", category: "pairs", note: "plum and coral", swatch: ["#412638", "#ff9e80"] },
  {
    id: "blueprint",
    name: "Blueprint",
    mode: "dark",
    category: "paper",
    swatch: ["#143668", "#ffffff"],
    pattern:
      "repeating-linear-gradient(rgb(255 255 255 / 0.3) 0 1px, transparent 1px 6px), repeating-linear-gradient(90deg, rgb(255 255 255 / 0.3) 0 1px, transparent 1px 6px)",
    ownBackground: true,
  },
  {
    id: "terminal",
    name: "Terminal",
    mode: "dark",
    category: "screens",
    swatch: ["#040d07", "#b6ffc8"],
    pattern: "repeating-linear-gradient(rgb(134 245 162 / 0.22) 0 1px, transparent 1px 3px)",
    ownBackground: true,
  },
  {
    id: "high-contrast-dark",
    name: "High Contrast Dark",
    mode: "dark",
    category: "reading",
    swatch: ["#000000", "#ffe500"],
    pattern: "radial-gradient(circle, transparent 0 56%, #ffffff 58% 66%, transparent 68%)",
  },
  {
    id: "art-deco",
    name: "Art Deco",
    mode: "dark",
    category: "craft",
    swatch: ["#0b1020", "#e6be5a"],
    pattern:
      "radial-gradient(circle, transparent 0 50%, #e6be5a 52% 55%, transparent 57% 62%, #e6be5a 64% 67%, transparent 69%)",
  },
  { id: "chalkboard", name: "Chalkboard", mode: "dark", category: "paper", swatch: ["#223a2e", "#f4e07a"] },
  {
    id: "ember",
    name: "Ember",
    mode: "dark",
    category: "scenes",
    swatch: ["#1d0a07", "#ff8c42"],
    pattern: "radial-gradient(130% 70% at 50% 108%, #8a2a0a, #3a0d08 50%, #140806 85%)",
    ownBackground: true,
  },
  {
    id: "northern-lights",
    name: "Northern Lights",
    mode: "dark",
    category: "scenes",
    swatch: ["#070b14", "#5ef0a8"],
    pattern:
      "radial-gradient(80% 60% at 25% 10%, rgb(46 204 140 / 0.55), transparent 70%), radial-gradient(70% 55% at 80% 15%, rgb(150 90 220 / 0.6), transparent 70%), linear-gradient(#0a1424, #05070d)",
    ownBackground: true,
  },
  {
    id: "lacquer",
    name: "Lacquer",
    mode: "dark",
    category: "craft",
    swatch: ["#0b0605", "#e8b964"],
    pattern: "radial-gradient(circle, #6b150f 0 50%, transparent 52%)",
  },
  {
    id: "arcade",
    name: "Arcade",
    mode: "dark",
    category: "screens",
    swatch: ["#16161d", "#00e5ff"],
    pattern:
      "radial-gradient(circle, transparent 0 38%, #00e5ff 40% 47%, transparent 49%), radial-gradient(circle at 58% 58%, transparent 0 38%, #ff2bd6 40% 47%, transparent 49%)",
  },
  { id: "darkroom", name: "Darkroom", mode: "dark", category: "reading", swatch: ["#0a0202", "#ff6a52"] },
  {
    id: "hyprland",
    name: "Hyprland",
    mode: "dark",
    category: "screens",
    swatch: ["#1e1e2e", "#74c7ec"],
    pattern:
      "radial-gradient(circle, #1e1e2e 0 49%, transparent 51% 65%, #0b1120 67%), linear-gradient(157deg, #33ccff, #00ff99)",
    ownBackground: true,
  },
  {
    id: "fluent",
    name: "Fluent",
    mode: "dark",
    category: "screens",
    swatch: ["#1d1b22", "#c9a8ff"],
    pattern:
      "radial-gradient(circle at 62% 56%, #fff4fd 0 6%, transparent 18%), conic-gradient(from 20deg at 62% 56%, #5a2fd6, #e05cc8, #4b45e6, #b04ff0, #5a2fd6), linear-gradient(#1d1b22, #1d1b22)",
    ownBackground: true,
  },
  {
    id: "vision",
    name: "visionOS",
    mode: "dark",
    category: "screens",
    swatch: ["#252e2c", "#f5f5f7"],
    pattern:
      "linear-gradient(transparent 22%, rgb(60 70 68 / 0.85) 22% 78%, transparent 78%), linear-gradient(#7fb0e0 0 40%, #8ea3b8 40% 55%, #2f5240 55% 78%, #5f8fa6 78%)",
    ownBackground: true,
  },
  {
    id: "mojave",
    name: "Mojave",
    mode: "dark",
    category: "screens",
    swatch: ["#1f2024", "#409cff"],
    pattern:
      "radial-gradient(120% 60% at 25% 100%, #3d4f88 0 45%, transparent 46%), radial-gradient(110% 55% at 90% 100%, #2b3c74 0 50%, transparent 51%), linear-gradient(#0d1838, #3a4a7e)",
    ownBackground: true,
  },
  {
    id: "metro",
    name: "Metro",
    mode: "dark",
    category: "screens",
    swatch: ["#1d1d1d", "#1ba1e2"],
    pattern:
      "linear-gradient(90deg, transparent 46%, #1d1d1d 46% 54%, transparent 54%), linear-gradient(transparent 46%, #1d1d1d 46% 54%, transparent 54%), conic-gradient(#008a00 0 25%, #d80073 0 50%, #a20025 0 75%, #0050ef 0)",
  },
  {
    id: "noir",
    name: "Noir",
    mode: "dark",
    category: "scenes",
    swatch: ["#0d0e11", "#e9dfc9"],
    pattern:
      "radial-gradient(circle at 100% 0%, transparent 18%, #0d0e11 74%), repeating-linear-gradient(-22deg, rgb(241 228 198 / 0.5) 0 2.5px, transparent 2.5px 4.5px)",
    ownBackground: true,
  },
  {
    id: "fernery",
    name: "Fernery",
    mode: "dark",
    category: "scenes",
    swatch: ["#0b1712", "#f3a9a0"],
    pattern:
      "radial-gradient(circle at 0% 100%, transparent 0 46%, #0b1712 70%), repeating-linear-gradient(55deg, #2c5a45 0 1.5px, transparent 1.5px 3.5px), repeating-linear-gradient(-35deg, #1d4031 0 1.5px, transparent 1.5px 3.5px)",
    ownBackground: true,
  },
  {
    id: "gallery",
    name: "Gallery",
    mode: "dark",
    category: "scenes",
    swatch: ["#0f2a2e", "#e3c48a"],
    pattern:
      "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Crect x='6' y='4' width='12' height='16' fill='%23c9a352'/%3E%3Crect x='7.5' y='5.5' width='9' height='13' fill='%23efe7d6'/%3E%3Crect x='9' y='7' width='6' height='10' fill='%238c3b2a'/%3E%3C/svg%3E\")",
    ownBackground: true,
  },
  {
    id: "editor",
    name: "Editor",
    mode: "dark",
    category: "screens",
    swatch: ["#1e1f22", "#4ec9b0"],
    pattern:
      "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Crect width='7' height='24' fill='%232b2d30'/%3E%3Crect x='9' y='6' width='7' height='2' fill='%23569cd6'/%3E%3Crect x='11' y='10' width='9' height='2' fill='%23dcdcaa'/%3E%3Crect x='11' y='14' width='6' height='2' fill='%23ce9178'/%3E%3Crect x='9' y='18' width='5' height='2' fill='%234ec9b0'/%3E%3C/svg%3E\")",
  },
  {
    id: "ubuntu",
    name: "Ubuntu",
    mode: "dark",
    category: "screens",
    swatch: ["#2c2c2c", "#f2814b"],
    pattern:
      "linear-gradient(90deg, #161616 0 24%, transparent 24%), linear-gradient(transparent 0 16%, #2c2c2c 16% 84%, transparent 84%), radial-gradient(130% 100% at 95% 100%, #f47a3a, #e95420 22%, #77216f 62%, #2c001e)",
    ownBackground: true,
  },
  {
    id: "eclipse",
    name: "Eclipse",
    mode: "dark",
    category: "scenes",
    swatch: ["#06070b", "#d3def5"],
    pattern:
      "radial-gradient(circle at 62% 40%, #06070b 0 22%, #f4f7ff 24%, rgb(186 202 245 / 0.4) 32%, rgb(140 160 220 / 0.12) 44%, transparent 58%)",
    ownBackground: true,
  },
  {
    id: "rooftops",
    name: "Rooftops",
    mode: "dark",
    category: "scenes",
    swatch: ["#151b28", "#ffd27a"],
    pattern:
      "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M0 24V15l4-3 4 3v-2h3v-3l5 4v2h4l4-3v11z' fill='%230b0f18'/%3E%3Crect x='5' y='17' width='1.6' height='2' fill='%23ffd27a'/%3E%3Crect x='17' y='19' width='1.6' height='2' fill='%23ffd27a'/%3E%3C/svg%3E\")",
    ownBackground: true,
  },
  {
    id: "transit",
    name: "Transit",
    mode: "dark",
    category: "craft",
    swatch: ["#14171c", "#ff8f3f"],
    pattern:
      "radial-gradient(circle, #ffffff 0 13%, #ff8f3f 14% 24%, transparent 25%), linear-gradient(transparent 44%, #ff8f3f 44% 56%, transparent 56%), linear-gradient(90deg, transparent 44%, #3ecf8e 44% 56%, transparent 56%)",
  },
  {
    id: "sashiko",
    name: "Sashiko",
    mode: "dark",
    category: "craft",
    swatch: ["#16203a", "#ece3d0"],
    pattern:
      "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Crect x='4' y='4' width='16' height='16' fill='%231d2845'/%3E%3Crect x='6' y='6' width='12' height='12' fill='none' stroke='%23ece3d0' stroke-width='.8' stroke-dasharray='2.2 1.3'/%3E%3C/svg%3E\")",
  },
  {
    id: "halo",
    name: "Halo",
    mode: "dark",
    category: "craft",
    swatch: ["#0c0d14", "#b3b8ff"],
    pattern: "radial-gradient(circle, #161823 0 32%, rgb(150 156 255 / 0.6) 38%, rgb(150 156 255 / 0.15) 52%, transparent 64%)",
  },
  {
    id: "lamplight",
    name: "Lamplight",
    mode: "dark",
    category: "scenes",
    swatch: ["#15100c", "#7ad6a3"],
    pattern:
      "radial-gradient(45% 22% at 24% 0%, rgb(120 214 160 / 0.55), transparent), radial-gradient(100% 90% at 20% 0%, rgb(255 196 128 / 0.5), transparent 72%)",
    ownBackground: true,
  },
  {
    id: "fireflies",
    name: "Fireflies",
    mode: "dark",
    category: "scenes",
    swatch: ["#0b1a1b", "#d4f06a"],
    pattern:
      "radial-gradient(circle at 30% 62%, #f0ffaa 0 5%, rgb(214 240 106 / 0.35) 12%, transparent 22%), radial-gradient(circle at 70% 44%, #f0ffaa 0 4%, rgb(214 240 106 / 0.3) 10%, transparent 18%), radial-gradient(circle at 58% 80%, #f0ffaa 0 3%, rgb(214 240 106 / 0.3) 8%, transparent 15%)",
    ownBackground: true,
  },
  {
    id: "graphite",
    name: "Graphite",
    mode: "dark",
    category: "screens",
    swatch: ["#2a2d33", "#ff8fae"],
    pattern:
      "radial-gradient(circle at 36% 34%, #3b3f47 0 22%, transparent 48%), radial-gradient(circle at 66% 68%, #15171b 0 18%, transparent 46%)",
  },
  {
    id: "midnight",
    name: "Midnight",
    mode: "dark",
    category: "glass",
    swatch: ["#0c1828", "#a6dcff"],
    pattern:
      "radial-gradient(circle at 15% 10%, rgb(48 96 180 / 0.75), transparent 62%), radial-gradient(circle at 90% 90%, rgb(104 72 184 / 0.65), transparent 62%)",
    ownBackground: true,
  },
  {
    id: "smoke",
    name: "Smoke",
    mode: "dark",
    category: "glass",
    swatch: ["#1c1a19", "#ecc9a8"],
    pattern:
      "radial-gradient(circle at 90% 90%, rgb(196 116 48 / 0.6), transparent 62%), radial-gradient(circle at 10% 10%, rgb(140 128 116 / 0.3), transparent 55%)",
    ownBackground: true,
  },
  {
    id: "dusk",
    name: "Dusk",
    mode: "dark",
    category: "glass",
    swatch: ["#1b1830", "#f4b6a6"],
    pattern:
      "linear-gradient(180deg, #17152b 0%, #2a1b3a 55%, #6a2c3a 100%)",
    ownBackground: true,
  },
  {
    id: "emerald",
    name: "Emerald",
    mode: "dark",
    category: "glass",
    swatch: ["#0a1f19", "#c8f2dc"],
    pattern:
      "radial-gradient(circle at 85% 10%, rgb(30 150 100 / 0.65), transparent 62%), radial-gradient(circle at 10% 90%, rgb(16 112 96 / 0.6), transparent 62%)",
    ownBackground: true,
  },
  {
    id: "velvet",
    name: "Velvet",
    mode: "dark",
    category: "craft",
    swatch: ["#24121c", "#f2b8c6"],
    pattern:
      "radial-gradient(circle at 30% 22%, rgb(255 200 222 / 0.2), transparent 55%), linear-gradient(180deg, transparent 50%, rgb(0 0 0 / 0.25))",
  },
  {
    id: "copper",
    name: "Copper",
    mode: "dark",
    category: "craft",
    swatch: ["#17242a", "#e8a07a"],
    pattern:
      "radial-gradient(circle, transparent 0 60%, #e8a07a 63% 68%, transparent 71%)",
  },
  {
    id: "carbon",
    name: "Carbon",
    mode: "dark",
    category: "craft",
    swatch: ["#0e0f10", "#ff9b85"],
    pattern:
      "radial-gradient(circle at 50% 35%, transparent 0 58%, rgb(255 255 255 / 0.4) 61% 64%, transparent 67%)",
  },
  {
    id: "cocoa",
    name: "Cocoa",
    mode: "dark",
    category: "plain",
    swatch: ["#231814", "#a9d3ee"],
    pattern:
      "radial-gradient(120% 70% at 50% 0%, #3d2c23, transparent 75%)",
    ownBackground: true,
  },
  {
    id: "night-light",
    name: "Night Light",
    mode: "dark",
    category: "reading",
    note: "no blue light at all, for reading in bed",
    swatch: ["#120a00", "#ff8c00"],
    pattern: "radial-gradient(circle at 50% 0%, #3a2200, transparent 70%)",
    ownBackground: true,
  },
  {
    id: "colour-safe-dark",
    name: "Colour Safe Dark",
    mode: "dark",
    category: "reading",
    note: "for colour blindness: blue and orange, never red against green",
    swatch: ["#14171b", "#56b4e9"],
    pattern: "linear-gradient(135deg, transparent 0 58%, #e69f00 58% 68%, transparent 68%)",
  },
  {
    id: "e-paper-dark",
    name: "E-Paper Dark",
    mode: "dark",
    category: "paper",
    note: "the dark side of E-Paper",
    swatch: ["#191917", "#dcd9cf"],
    pattern:
      "linear-gradient(90deg, transparent 22%, #191917 22% 78%, transparent 78%), linear-gradient(transparent 28%, #b5b2a8 28% 32%, transparent 32% 42%, #b5b2a8 42% 46%, transparent 46% 56%, #b5b2a8 56% 60%, transparent 60% 70%, #b5b2a8 70% 74%, transparent 74%)",
  },
  {
    id: "letterpress-dark",
    name: "Letterpress Dark",
    mode: "dark",
    category: "paper",
    note: "the dark side of Letterpress",
    swatch: ["#22211a", "#c5d08e"],
    pattern: "radial-gradient(circle at 50% 38%, transparent 0 52%, rgb(0 0 0 / 0.55) 72%)",
  },
  {
    id: "newsprint-dark",
    name: "Newsprint Dark",
    mode: "dark",
    category: "paper",
    note: "the dark side of Newsprint",
    swatch: ["#1c1c1a", "#ff8a94"],
    pattern: "linear-gradient(transparent 30%, #ecebe6 30% 36%, transparent 36% 42%, #ecebe6 42% 45%, transparent 45%)",
    ownBackground: true,
  },
  {
    id: "notebook-dark",
    name: "Notebook Dark",
    mode: "dark",
    category: "paper",
    note: "the dark side of Notebook",
    swatch: ["#1b1d24", "#ff7d92"],
    pattern:
      "linear-gradient(90deg, transparent 22%, #b8606e 22% 26%, transparent 26%), repeating-linear-gradient(transparent 0 4px, #3a4152 4px 5px)",
    ownBackground: true,
  },
  {
    id: "garnet",
    name: "Garnet",
    mode: "dark",
    category: "glass",
    note: "the dark side of Rose Quartz",
    swatch: ["#1a0d10", "#ffc4b8"],
    pattern:
      "radial-gradient(circle at 12% 12%, rgb(160 30 60 / 0.75), transparent 62%), radial-gradient(circle at 88% 88%, rgb(200 80 110 / 0.55), transparent 62%)",
    ownBackground: true,
  },
  {
    id: "crystal",
    name: "Crystal",
    mode: "dark",
    category: "glass",
    note: "the dark side of Prism",
    swatch: ["#101116", "#d4c4ff"],
    pattern:
      "linear-gradient(124deg, transparent 28%, rgb(255 160 160 / 0.45) 38%, rgb(255 218 140 / 0.45) 46%, rgb(150 228 172 / 0.45) 54%, rgb(140 196 255 / 0.45) 62%, rgb(198 164 255 / 0.45) 70%, transparent 80%)",
  },

  // Light palettes
  { id: "solarized-light", name: "Solarized Light", mode: "light", category: "plain", swatch: ["#fdf6e3", "#8a6a00"] },
  { id: "blossom", name: "Blossom", mode: "light", category: "plain", swatch: ["#f9d7e3", "#a8124f"] },
  { id: "cyanotype", name: "Cyanotype", mode: "light", category: "plain", swatch: ["#cfe1f6", "#17468c"] },
  { id: "sage", name: "Sage", mode: "light", category: "plain", swatch: ["#d4e0cb", "#2b5e3c"] },
  { id: "lilac", name: "Lilac", mode: "light", category: "plain", swatch: ["#e2d7fa", "#5c2db3"] },
  { id: "rhubarb", name: "Rhubarb", mode: "light", category: "pairs", note: "rhubarb pink and leaf green", swatch: ["#f6cfc4", "#225c3d"] },
  { id: "majorelle", name: "Majorelle", mode: "light", category: "pairs", note: "lemon yellow and cobalt", swatch: ["#fae78a", "#2f35b8"] },
  { id: "lido", name: "Lido", mode: "light", category: "pairs", note: "aqua and red", swatch: ["#bdebe4", "#b0301a"] },
  { id: "absinthe", name: "Absinthe", mode: "light", category: "pairs", note: "chartreuse and aubergine", swatch: ["#d6f28a", "#6a2c9e"] },
  { id: "marigold", name: "Marigold", mode: "light", category: "pairs", note: "marigold orange and magenta", swatch: ["#ffd9a8", "#ad0f68"] },
  { id: "orchid", name: "Orchid", mode: "light", category: "pairs", note: "orchid pink and olive", swatch: ["#ecc5e8", "#55550f"] },
  { id: "pistachio", name: "Pistachio", mode: "light", category: "pairs", note: "pistachio green and raspberry", swatch: ["#d9eab5", "#a3164f"] },
  { id: "custard", name: "Custard", mode: "light", category: "pairs", note: "custard yellow and plum", swatch: ["#f7ecb5", "#6b1f5e"] },
  { id: "periwinkle", name: "Periwinkle", mode: "light", category: "pairs", note: "periwinkle blue and rust", swatch: ["#c9d2f2", "#923800"] },
  { id: "canyon", name: "Canyon", mode: "light", category: "pairs", note: "red clay and deep teal", swatch: ["#e4c9b4", "#0b5a5e"] },
  { id: "alpine", name: "Alpine", mode: "light", category: "pairs", note: "sky blue and forest green", swatch: ["#90cfe4", "#1d5534"] },
  { id: "mint-chocolate", name: "Mint Chocolate", mode: "light", category: "pairs", note: "mint green and chocolate", swatch: ["#a4d1ac", "#5a3218"] },
  { id: "cornflower", name: "Cornflower", mode: "light", category: "pairs", note: "cornflower blue and claret", swatch: ["#a2c8f0", "#7a1430"] },
  { id: "hydrangea", name: "Hydrangea", mode: "light", category: "pairs", note: "dusty rose and cobalt", swatch: ["#edb2ba", "#1f3a9e"] },
  { id: "crocus", name: "Crocus", mode: "light", category: "pairs", note: "khaki and blue-violet", swatch: ["#c5c7a2", "#3a2a96"] },
  { id: "heather", name: "Heather", mode: "light", category: "pairs", note: "mauve and navy", swatch: ["#d0bdcd", "#1a2b66"] },
  { id: "sloe", name: "Sloe", mode: "light", category: "pairs", note: "sea grey and plum", swatch: ["#afcbc8", "#5e1f4f"] },
  { id: "wisteria", name: "Wisteria", mode: "light", category: "pairs", note: "lavender and spruce green", swatch: ["#c3bdef", "#134a3c"] },
  {
    id: "high-contrast-light",
    name: "High Contrast Light",
    mode: "light",
    category: "reading",
    swatch: ["#ffffff", "#0033b3"],
    pattern: "radial-gradient(circle, transparent 0 56%, #000000 58% 66%, transparent 68%)",
  },
  {
    id: "newsprint",
    name: "Newsprint",
    mode: "light",
    category: "paper",
    swatch: ["#dcdcd7", "#b30d29"],
    pattern: "linear-gradient(transparent 30%, #121212 30% 36%, transparent 36% 42%, #121212 42% 45%, transparent 45%)",
    ownBackground: true,
  },
  { id: "macaron", name: "Macaron", mode: "light", category: "craft", swatch: ["#e2f4e9", "#a8336e"] },
  { id: "kraft", name: "Kraft", mode: "light", category: "paper", swatch: ["#dcc6a0", "#9a1f18"] },
  {
    id: "notebook",
    name: "Notebook",
    mode: "light",
    category: "paper",
    swatch: ["#fbfaf5", "#c41e3a"],
    pattern:
      "linear-gradient(90deg, transparent 22%, #e8a0a8 22% 26%, transparent 26%), repeating-linear-gradient(transparent 0 4px, #b9c6ea 4px 5px)",
    ownBackground: true,
  },
  {
    id: "pinstripe",
    name: "Pinstripe",
    mode: "light",
    category: "screens",
    swatch: ["#eeeeee", "#1c5fc8"],
    pattern:
      "radial-gradient(circle at 50% 50%, #e8f4ff 0 12%, #6aaaf2 30%, #1c5fc8 46%, transparent 48%), repeating-linear-gradient(#f5f5f5 0 1px, #dcdcdc 1px 2px)",
    ownBackground: true,
  },
  {
    id: "sunset",
    name: "Sunset",
    mode: "light",
    category: "scenes",
    swatch: ["#ffd3cf", "#9c3300"],
    pattern: "linear-gradient(170deg, #ffe3c4, #ffc9cf 48%, #e9cdf3)",
    ownBackground: true,
  },
  {
    id: "opal",
    name: "Opal",
    mode: "light",
    category: "scenes",
    swatch: ["#e2ecf2", "#0b5f70"],
    pattern: "linear-gradient(125deg, #ffd9ec, #fff1c7 25%, #d3f5e4 50%, #cfe7ff 75%, #e7dbff)",
    ownBackground: true,
  },
  {
    id: "brutalist",
    name: "Brutalist",
    mode: "light",
    category: "craft",
    swatch: ["#f5b8fd", "#0a0a0a"],
    pattern:
      "radial-gradient(circle at 45% 45%, #ffffff 0 32%, transparent 34%), radial-gradient(circle at 59% 59%, #0a0a0a 0 32%, transparent 34%)",
  },
  {
    id: "mondrian",
    name: "Mondrian",
    mode: "light",
    category: "craft",
    swatch: ["#fbfaf6", "#d6001c"],
    pattern:
      "linear-gradient(90deg, transparent 27%, #111111 27% 32%, transparent 32%), linear-gradient(transparent 27%, #111111 27% 32%, transparent 32%), conic-gradient(from 0deg at 30% 30%, #ffd400 0 25%, #fbfaf6 0 50%, #1d4ed8 0 75%, #d6001c 0)",
  },
  {
    id: "aero",
    name: "Aero",
    mode: "light",
    category: "screens",
    swatch: ["#ffffff", "#0066cc"],
    pattern:
      "linear-gradient(115deg, transparent 30%, rgb(255 255 255 / 0.45) 30% 38%, transparent 38%), radial-gradient(circle, transparent 0 34%, #9cc9f0 36% 52%, #135aad 54%)",
    ownBackground: true,
  },
  {
    id: "golden-gate",
    name: "Golden Gate",
    mode: "light",
    category: "screens",
    swatch: ["#f2f2f5", "#0a64d2"],
    pattern:
      "radial-gradient(120% 90% at 0% 100%, #e9cf9b 0 34%, transparent 35%), radial-gradient(110% 95% at 100% 0%, #3b3f7a 0 30%, transparent 31%), radial-gradient(140% 120% at 20% 110%, #c9c2b8 0 52%, transparent 53%), linear-gradient(120deg, #f1e3c4, #b9b8c4 55%, #4a4e86)",
    ownBackground: true,
  },
  {
    id: "kde-plasma",
    name: "KDE Plasma",
    mode: "light",
    category: "screens",
    swatch: ["#eff0f1", "#1c6b9f"],
    pattern:
      "radial-gradient(circle at 28% 34%, rgb(234 202 178 / 0.95) 0 12%, rgb(214 168 166 / 0.5) 19%, transparent 29%), radial-gradient(circle at 76% 20%, rgb(206 160 188 / 0.85) 0 8%, transparent 18%), radial-gradient(75% 55% at 0% 100%, #c96c58 0 40%, transparent 72%), linear-gradient(170deg, #3d3b67 6%, #4d6896 28%, #8fa9bf 44%, #b7bcc0 56%, #8fa9bf 70%, #6489bd 90%)",
    ownBackground: true,
  },
  {
    id: "gnome",
    name: "GNOME",
    mode: "light",
    category: "screens",
    swatch: ["#fafafb", "#1c71d8"],
    pattern:
      "linear-gradient(#000000 0 22%, transparent 22%), linear-gradient(90deg, #2d3cff 0 16%, transparent 16% 84%, #3a27ff 84%), linear-gradient(#1a40ff 0 31%, transparent 31% 85%, #4404e0 85%)",
    ownBackground: true,
  },
  {
    id: "big-sur",
    name: "Big Sur",
    mode: "light",
    category: "screens",
    swatch: ["#f7f6fa", "#8e3a92"],
    pattern:
      "radial-gradient(140% 90% at 0% 130%, #3346d6 0 40%, transparent 41%), radial-gradient(130% 90% at 30% 120%, #d453b8 0 45%, transparent 46%), radial-gradient(120% 80% at 70% 110%, #ffb05c 0 40%, transparent 41%), linear-gradient(#e4ecff, #f3e6ff)",
    ownBackground: true,
  },
  {
    id: "ventura",
    name: "Ventura",
    mode: "light",
    category: "screens",
    swatch: ["#f3f1ee", "#a84f00"],
    pattern:
      "radial-gradient(circle at 60% 55%, #fffdf5 0 10%, transparent 24%), conic-gradient(from 10deg at 60% 55%, #ffc93c, #ff7a52, #ffb84d, #f2611f, #ffd04a, #ff8f5a, #ffc93c)",
    ownBackground: true,
  },
  {
    id: "luna",
    name: "Luna",
    mode: "light",
    category: "screens",
    swatch: ["#ece9d8", "#0054e3"],
    pattern:
      "linear-gradient(#0058ee 0 26%, #3a93ff 26% 30%, transparent 30%), radial-gradient(120% 60% at 30% 100%, #4f9e24 0 48%, transparent 50%), linear-gradient(#3f86ea, #b6d5f6)",
    ownBackground: true,
  },
  {
    id: "card-catalogue",
    name: "Card Catalogue",
    mode: "light",
    category: "paper",
    swatch: ["#e6cfa6", "#5b2b84"],
    pattern:
      "linear-gradient(transparent 33%, #d24a43 33% 37%, transparent 37%), linear-gradient(transparent 24%, #fcf8ec 24% 76%, transparent 76%), repeating-linear-gradient(#e6cfa6 0 3px, #d3b583 3px 4px)",
    ownBackground: true,
  },
  {
    id: "material-you",
    name: "Material You",
    mode: "light",
    category: "screens",
    swatch: ["#fef7ff", "#6750a4"],
    pattern:
      "radial-gradient(62% 30% at 50% 50%, #e8def8 0 96%, transparent 100%), linear-gradient(transparent 76%, #f3edf7 76%)",
  },
  {
    id: "porcelain",
    name: "Porcelain",
    mode: "light",
    category: "screens",
    swatch: ["#e6e9ef", "#a83a5c"],
    pattern:
      "radial-gradient(circle at 36% 34%, #ffffff 0 22%, transparent 48%), radial-gradient(circle at 66% 68%, #b4bccb 0 18%, transparent 46%)",
  },
  {
    id: "ink-wash",
    name: "Ink Wash",
    mode: "light",
    category: "paper",
    swatch: ["#f2efe6", "#2b4262"],
    pattern:
      "linear-gradient(transparent 50%, #f2efe6 86%), radial-gradient(70% 46% at 74% 100%, #b6b1a7 0 96%, transparent 100%), radial-gradient(80% 62% at 24% 100%, #d0cbc1 0 96%, transparent 100%), radial-gradient(circle at 76% 26%, #b8321f 0 9%, transparent 11%)",
    ownBackground: true,
  },
  {
    id: "delft",
    name: "Delft",
    mode: "light",
    category: "craft",
    swatch: ["#f3f6fb", "#1f46a0"],
    pattern:
      "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Crect x='5' y='5' width='14' height='14' rx='1.2' fill='%231f46a0'/%3E%3Crect x='6.6' y='6.6' width='10.8' height='10.8' fill='none' stroke='%23ffffff' stroke-opacity='.75' stroke-width='.6'/%3E%3C/svg%3E\")",
  },
  {
    id: "airmail",
    name: "Airmail",
    mode: "light",
    category: "paper",
    swatch: ["#e7edf6", "#b3162b"],
    pattern:
      "radial-gradient(circle, #e7edf6 0 52%, transparent 54%), repeating-linear-gradient(-45deg, #c8102e 0 3px, #ffffff 3px 4.5px, #1d3a8a 4.5px 7.5px, #ffffff 7.5px 9px)",
  },
  {
    id: "paperback",
    name: "Paperback",
    mode: "light",
    category: "paper",
    swatch: ["#fbf7ee", "#a84200"],
    pattern: "linear-gradient(#ee7d2b 0 30%, transparent 30% 70%, #ee7d2b 70%)",
  },
  {
    id: "sunroom",
    name: "Sunroom",
    mode: "light",
    category: "scenes",
    swatch: ["#e9e2d8", "#6b2d5c"],
    pattern:
      "linear-gradient(118deg, transparent 14%, rgb(255 250 236 / 0.95) 14% 34%, transparent 34% 39%, rgb(255 250 236 / 0.95) 39% 59%, transparent 59%)",
    ownBackground: true,
  },
  {
    id: "e-paper",
    name: "E-Paper",
    mode: "light",
    category: "paper",
    swatch: ["#e8e7e3", "#1a1a1a"],
    pattern:
      "linear-gradient(90deg, transparent 22%, #e8e7e3 22% 78%, transparent 78%), linear-gradient(transparent 28%, #3d3d3b 28% 32%, transparent 32% 42%, #3d3d3b 42% 46%, transparent 46% 56%, #3d3d3b 56% 60%, transparent 60% 70%, #3d3d3b 70% 74%, transparent 74%)",
  },
  {
    id: "dog-ear",
    name: "Dog-Ear",
    mode: "light",
    category: "paper",
    swatch: ["#ebe5ec", "#2b5a4c"],
    pattern: "linear-gradient(45deg, #fdfbfd 0 58%, #d9cedb 58% 72%, transparent 72%)",
  },
  {
    id: "seventies",
    name: "Seventies",
    mode: "light",
    category: "craft",
    swatch: ["#f6ead7", "#6b3a1f"],
    pattern:
      "radial-gradient(circle at 100% 100%, transparent 0 34%, #f0cf86 34% 48%, #e3a137 48% 62%, #c9622b 62% 76%, #7a4122 76% 90%, transparent 90%)",
  },
  {
    id: "haiku",
    name: "Haiku",
    mode: "light",
    category: "screens",
    swatch: ["#d8d8d8", "#285889"],
    pattern:
      "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Crect width='24' height='24' fill='%23336698'/%3E%3Cpath d='M4 5.5h9v3H4z' fill='%23ffcb00' stroke='%23555' stroke-width='.5'/%3E%3Cpath d='M4 8.5h20V24H4z' fill='%23d8d8d8' stroke='%23555' stroke-width='.5'/%3E%3C/svg%3E\")",
    ownBackground: true,
  },
  {
    id: "frost",
    name: "Frost",
    mode: "light",
    category: "glass",
    swatch: ["#dfeaf4", "#4a4f7d"],
    pattern:
      "radial-gradient(circle at 85% 12%, #bcd4f0, transparent 62%), radial-gradient(circle at 12% 90%, #d6d0f0, transparent 62%)",
    ownBackground: true,
  },
  {
    id: "daybreak",
    name: "Daybreak",
    mode: "light",
    category: "glass",
    swatch: ["#f1e9e4", "#7d4c12"],
    pattern:
      "linear-gradient(180deg, #e2e4f3 0%, #f6ece8 55%, #fdcfa2 100%)",
    ownBackground: true,
  },
  {
    id: "rose-quartz",
    name: "Rose Quartz",
    mode: "light",
    category: "glass",
    swatch: ["#f5e5e3", "#8e2f4f"],
    pattern:
      "radial-gradient(circle at 15% 15%, #f2c9d0, transparent 62%), radial-gradient(circle at 88% 88%, #e4cdec, transparent 62%)",
    ownBackground: true,
  },
  {
    id: "prism",
    name: "Prism",
    mode: "light",
    category: "glass",
    swatch: ["#f4f4f7", "#5b3fc4"],
    pattern:
      "linear-gradient(124deg, transparent 28%, rgb(255 160 160 / 0.7) 38%, rgb(255 218 140 / 0.7) 46%, rgb(150 228 172 / 0.7) 54%, rgb(140 196 255 / 0.7) 62%, rgb(198 164 255 / 0.7) 70%, transparent 80%)",
  },
  {
    id: "celadon",
    name: "Celadon",
    mode: "light",
    category: "craft",
    swatch: ["#dde8e3", "#1f6650"],
    pattern:
      "linear-gradient(180deg, rgb(255 255 255 / 0.75), transparent 55%)",
  },
  {
    id: "letterpress",
    name: "Letterpress",
    mode: "light",
    category: "paper",
    swatch: ["#f2efe8", "#4e5a1c"],
    pattern:
      "radial-gradient(circle at 50% 38%, transparent 0 52%, rgb(60 50 30 / 0.2) 72%)",
  },
  {
    id: "pebble",
    name: "Pebble",
    mode: "light",
    category: "craft",
    swatch: ["#e5e1db", "#3e5a6e"],
    pattern:
      "radial-gradient(circle at 35% 28%, rgb(255 255 255 / 0.8), transparent 55%), radial-gradient(circle at 65% 80%, rgb(110 95 75 / 0.15), transparent 50%)",
  },
  {
    id: "meadow",
    name: "Meadow",
    mode: "light",
    category: "plain",
    swatch: ["#ebf0dc", "#2f55a4"],
    pattern:
      "linear-gradient(180deg, #f6f3d2 0%, #e6eed8 60%, #dfe9cf 100%)",
    ownBackground: true,
  },
  {
    id: "sepia-light",
    name: "Sepia Light",
    mode: "light",
    category: "reading",
    note: "the light side of Sepia",
    swatch: ["#efe2c8", "#6e4a12"],
  },
  {
    id: "colour-safe-light",
    name: "Colour Safe Light",
    mode: "light",
    category: "reading",
    note: "for colour blindness: blue and orange, never red against green",
    swatch: ["#f1f0ec", "#00639b"],
    pattern: "linear-gradient(#00639b 0 30%, transparent 30%)",
  },
  {
    id: "terminal-light",
    name: "Terminal Light",
    mode: "light",
    category: "screens",
    note: "the light side of Terminal",
    swatch: ["#eef4ec", "#0d5426"],
    pattern: "repeating-linear-gradient(rgb(13 84 38 / 0.2) 0 1px, transparent 1px 3px)",
    ownBackground: true,
  },
  {
    id: "whiteprint",
    name: "Whiteprint",
    mode: "light",
    category: "paper",
    note: "the light side of Blueprint",
    swatch: ["#eef1f8", "#1b3887"],
    pattern:
      "repeating-linear-gradient(rgb(27 56 135 / 0.3) 0 1px, transparent 1px 6px), repeating-linear-gradient(90deg, rgb(27 56 135 / 0.3) 0 1px, transparent 1px 6px)",
    ownBackground: true,
  },
  {
    id: "whiteboard",
    name: "Whiteboard",
    mode: "light",
    category: "paper",
    note: "the light side of Chalkboard",
    swatch: ["#edf0f1", "#12703a"],
    pattern:
      "linear-gradient(#9aa3a8 0 14%, transparent 14%), linear-gradient(112deg, transparent 30%, #ffffff 40%, transparent 50%)",
    ownBackground: true,
  },
  {
    id: "art-deco-light",
    name: "Art Deco Light",
    mode: "light",
    category: "craft",
    note: "the light side of Art Deco",
    swatch: ["#f4eee0", "#121f4a"],
    pattern:
      "radial-gradient(circle, transparent 0 50%, #c9a656 52% 55%, transparent 57% 62%, #c9a656 64% 67%, transparent 69%)",
  },
  {
    id: "jade",
    name: "Jade",
    mode: "light",
    category: "glass",
    note: "the light side of Emerald",
    swatch: ["#e4f1ee", "#a33a1e"],
    pattern:
      "radial-gradient(circle at 85% 12%, #a9dbc8, transparent 62%), radial-gradient(circle at 12% 90%, #b6ddd9, transparent 62%)",
    ownBackground: true,
  },
  {
    id: "amber",
    name: "Amber",
    mode: "light",
    category: "glass",
    note: "the light side of Smoke",
    swatch: ["#f3e6d0", "#0c5862"],
    pattern:
      "radial-gradient(circle at 90% 90%, rgb(238 164 72 / 0.7), transparent 62%), radial-gradient(circle at 10% 10%, rgb(255 226 168 / 0.9), transparent 55%)",
    ownBackground: true,
  },
  // More of every kind
  {
    id: "melon",
    name: "Melon",
    mode: "light",
    category: "plain",
    note: "a warm apricot page",
    swatch: ["#ffc29e", "#81300f"],
  },
  {
    id: "oxblood",
    name: "Oxblood",
    mode: "dark",
    category: "plain",
    note: "a deep red-brown page",
    swatch: ["#400d07", "#ffab9a"],
  },
  {
    id: "hyperlegible",
    name: "Hyperlegible",
    mode: "light",
    category: "reading",
    note: "a face drawn for low vision",
    swatch: ["#f4f7fa", "#7a2e00"],
  },
  {
    id: "hyperlegible-dark",
    name: "Hyperlegible Dark",
    mode: "dark",
    category: "reading",
    note: "the dark side of Hyperlegible",
    swatch: ["#1c2024", "#7fe0e8"],
  },
  {
    id: "eye-care",
    name: "Eye Care",
    mode: "light",
    category: "reading",
    note: "the soft green that rests the eyes",
    swatch: ["#c3eac9", "#24506e"],
  },
  {
    id: "reeded",
    name: "Reeded",
    mode: "light",
    category: "glass",
    note: "fluted glass over coral and aqua",
    swatch: ["#eef0ef", "#5a1f4a"],
    pattern:
      "linear-gradient(90deg, rgb(255 255 255 / 0.6) 0 1px, transparent 1px 3px), radial-gradient(circle at 20% 20%, #ffc9b5, transparent 60%), radial-gradient(circle at 80% 85%, #b5e6e0, transparent 60%)",
    ownBackground: true,
  },
  {
    id: "fluted",
    name: "Fluted",
    mode: "dark",
    category: "glass",
    note: "the dark side of Reeded",
    swatch: ["#11191b", "#8fe0d8"],
    pattern:
      "linear-gradient(90deg, rgb(255 255 255 / 0.12) 0 1px, transparent 1px 3px), radial-gradient(circle at 20% 20%, #5a3027, transparent 60%), radial-gradient(circle at 80% 85%, #144a45, transparent 60%)",
    ownBackground: true,
  },
  {
    id: "dichroic",
    name: "Dichroic",
    mode: "dark",
    category: "glass",
    note: "glass that changes colour at its edge",
    swatch: ["#0f1014", "#ff9ee8"],
    pattern:
      "linear-gradient(135deg, transparent 40%, #4ee6ff 40% 48%, #ff6ad5 48% 56%, #ffd36b 56% 64%, transparent 64%)",
    ownBackground: true,
  },
  {
    id: "lagoon",
    name: "Lagoon",
    mode: "light",
    category: "pairs",
    note: "aqua and violet",
    swatch: ["#8bd9c9", "#512b92"],
  },
  {
    id: "scrapbook",
    name: "Scrapbook",
    mode: "light",
    category: "craft",
    note: "books taped in with paper tape",
    swatch: ["#efe8db", "#2f5e2a"],
    pattern:
      "linear-gradient(-8deg, transparent 38%, rgb(240 140 120 / 0.85) 38% 52%, transparent 52%), repeating-linear-gradient(90deg, transparent 0 3px, rgb(255 255 255 / 0.5) 3px 5px)",
  },
  {
    id: "risograph",
    name: "Risograph",
    mode: "light",
    category: "craft",
    note: "two inks a little out of register",
    swatch: ["#f7f6f2", "#c2186b"],
    pattern:
      "radial-gradient(circle at 42% 42%, #0078bf 0 26%, transparent 27%), radial-gradient(circle at 56% 56%, rgb(255 72 176 / 0.85) 0 26%, transparent 27%)",
  },
  {
    id: "papercut",
    name: "Papercut",
    mode: "light",
    category: "craft",
    note: "layers of cut paper",
    swatch: ["#c8ecf5", "#9b1460"],
    pattern:
      "linear-gradient(#ffffff, #ffffff) 30% 30% / 46% 46% no-repeat, linear-gradient(#ffb199, #ffb199) 42% 42% / 46% 46% no-repeat, linear-gradient(#ffd45c, #ffd45c) 54% 54% / 46% 46% no-repeat",
  },
  {
    id: "kintsugi",
    name: "Kintsugi",
    mode: "dark",
    category: "craft",
    note: "broken pottery mended with gold",
    swatch: ["#1a120d", "#e2b65a"],
    pattern:
      "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Cpath d='M0 7 5 9 8 6 13 10 20 8M8 6 9 0M13 10 12 20' fill='none' stroke='%23e2b65a' stroke-width='1.2'/%3E%3C/svg%3E\")",
  },
  {
    id: "neon-sign",
    name: "Neon Sign",
    mode: "dark",
    category: "craft",
    note: "glowing tube lettering",
    swatch: ["#0e0f16", "#ff4d6d"],
    pattern:
      "radial-gradient(circle, transparent 38%, #ff4d6d 40% 50%, rgb(255 77 109 / 0.3) 52%, transparent 66%)",
  },
  {
    id: "letterboard",
    name: "Letterboard",
    mode: "dark",
    category: "craft",
    note: "white letters pushed into black felt",
    swatch: ["#161616", "#f5f5f0"],
    pattern:
      "repeating-linear-gradient(180deg, rgb(0 0 0 / 0.55) 0 1px, transparent 1px 4px)",
    ownBackground: true,
  },
  {
    id: "chesterfield",
    name: "Chesterfield",
    mode: "dark",
    category: "craft",
    note: "buttoned green leather",
    swatch: ["#12261c", "#e7d3a6"],
    pattern:
      "radial-gradient(circle at 50% 50%, #e7d3a6 0 9%, transparent 10%), linear-gradient(45deg, transparent 47%, rgb(0 0 0 / 0.5) 49% 51%, transparent 53%), linear-gradient(-45deg, transparent 47%, rgb(0 0 0 / 0.5) 49% 51%, transparent 53%)",
    ownBackground: true,
  },
  {
    id: "tweed",
    name: "Tweed",
    mode: "dark",
    category: "craft",
    note: "brown herringbone wool",
    swatch: ["#2a1b0b", "#e0894a"],
    pattern:
      "repeating-linear-gradient(45deg, rgb(255 255 255 / 0.12) 0 2px, transparent 2px 5px), repeating-linear-gradient(-45deg, rgb(0 0 0 / 0.3) 0 2px, transparent 2px 5px)",
    ownBackground: true,
  },
  {
    id: "illuminated",
    name: "Illuminated",
    mode: "light",
    category: "paper",
    note: "a manuscript with gilded capitals",
    swatch: ["#efe6d2", "#23379b"],
    pattern:
      "linear-gradient(#c9a43a, #c9a43a) 30% 30% / 40% 40% no-repeat",
  },
  {
    id: "sticky-notes",
    name: "Sticky Notes",
    mode: "light",
    category: "paper",
    note: "every book on a sticky note",
    swatch: ["#e7e9ec", "#1f2a44"],
    pattern:
      "linear-gradient(#ffe97a, #ffe97a) 20% 25% / 40% 40% no-repeat, linear-gradient(#ffb8cf, #ffb8cf) 75% 70% / 40% 40% no-repeat",
  },
  {
    id: "mimeograph",
    name: "Mimeograph",
    mode: "light",
    category: "paper",
    note: "violet ink on school paper",
    swatch: ["#f3f0e4", "#4b1f9e"],
  },
  {
    id: "photo-album",
    name: "Photo Album",
    mode: "dark",
    category: "paper",
    note: "covers held by photo corners",
    swatch: ["#19191b", "#f2ead8"],
    pattern:
      "linear-gradient(135deg, #f2ead8 0 18%, transparent 18% 82%, #f2ead8 82%)",
  },
  {
    id: "night-mail",
    name: "Night Mail",
    mode: "dark",
    category: "paper",
    note: "the dark side of Airmail",
    swatch: ["#0f1830", "#ff8a8a"],
    pattern:
      "repeating-linear-gradient(-45deg, #e3424e 0 3px, #f1f4fb 3px 4px, #6c8cff 4px 7px, #f1f4fb 7px 8px)",
  },
  {
    id: "dog-ear-dark",
    name: "Dog-Ear Dark",
    mode: "dark",
    category: "paper",
    note: "the dark side of Dog-Ear",
    swatch: ["#211c24", "#8fd4bd"],
  },
  {
    id: "balloons",
    name: "Balloons",
    mode: "light",
    category: "scenes",
    note: "hot-air balloons in a dawn sky",
    swatch: ["#fbeee6", "#1f3a7a"],
    pattern:
      "url(\"/themes/balloons.svg\")",
    ownBackground: true,
  },
  {
    id: "lemon-tree",
    name: "Lemon Tree",
    mode: "light",
    category: "scenes",
    note: "a lemon branch over a white wall",
    swatch: ["#fbf9ef", "#2d5a1b"],
    pattern:
      "url(\"/themes/lemon-tree.svg\")",
    ownBackground: true,
  },
  {
    id: "dunes",
    name: "Dunes",
    mode: "light",
    category: "scenes",
    note: "sand dunes at the foot of the page",
    swatch: ["#fae0c8", "#2e2a7a"],
    pattern:
      "url(\"/themes/dunes.svg\")",
    ownBackground: true,
  },
  {
    id: "poppies",
    name: "Poppies",
    mode: "light",
    category: "scenes",
    note: "red poppies in a corner",
    swatch: ["#f7f6ef", "#a8201a"],
    pattern:
      "url(\"/themes/poppies.svg\")",
    ownBackground: true,
  },
  {
    id: "deep-sea",
    name: "Deep Sea",
    mode: "dark",
    category: "scenes",
    note: "jellyfish glowing in the deep",
    swatch: ["#04121c", "#7ef0ff"],
    pattern:
      "url(\"/themes/deep-sea.svg\")",
    ownBackground: true,
  },
  {
    id: "constellations",
    name: "Constellations",
    mode: "dark",
    category: "scenes",
    note: "a star chart in the corner",
    swatch: ["#120d2e", "#f5d77a"],
    pattern:
      "url(\"/themes/constellations.svg\")",
    ownBackground: true,
  },
  {
    id: "birchwood",
    name: "Birchwood",
    mode: "light",
    category: "scenes",
    note: "a birch wood on a sunny morning",
    swatch: ["#f1f3e9", "#1d5c5a"],
    pattern:
      "repeating-linear-gradient(90deg, transparent 0 20%, #fbfbf5 20% 30%, transparent 30% 58%, #fbfbf5 58% 66%, transparent 66% 100%), radial-gradient(circle at 30% 0%, #b9d68a 0 30%, transparent 46%)",
    ownBackground: true,
    scene: "leaves",
  },
  {
    id: "wildwood",
    name: "Wildwood",
    mode: "dark",
    category: "scenes",
    note: "deep in a forest at night, fireflies among the trees",
    swatch: ["#08130f", "#f2c45a"],
    pattern:
      "radial-gradient(circle at 26% 76%, #fff3b0 0 3%, rgb(242 196 90 / 0.45) 7%, transparent 13%), radial-gradient(circle at 78% 26%, #fff3b0 0 2.5%, rgb(242 196 90 / 0.4) 6%, transparent 11%), linear-gradient(90deg, transparent 6%, #020604 6% 20%, transparent 20% 82%, #020604 82% 92%, transparent 92%), linear-gradient(105deg, transparent 40%, rgb(184 226 207 / 0.14) 46% 56%, transparent 62%), linear-gradient(#08130f, #17302a)",
    ownBackground: true,
    scene: "fireflies",
  },
  {
    id: "bitmap",
    name: "Bitmap",
    mode: "light",
    category: "screens",
    note: "a one-bit desktop of 1984",
    swatch: ["#ffffff", "#000000"],
    pattern:
      "repeating-linear-gradient(180deg, #000000 0 1px, transparent 1px 3px)",
  },
  {
    id: "dot-matrix",
    name: "Dot Matrix",
    mode: "light",
    category: "screens",
    note: "a handheld game screen in four greens",
    swatch: ["#c8d49a", "#2c4a1c"],
    pattern:
      "linear-gradient(90deg, rgb(15 31 10 / 0.2) 0 1px, transparent 1px), linear-gradient(rgb(15 31 10 / 0.2) 0 1px, transparent 1px)",
  },
  {
    id: "eight-bit",
    name: "8-Bit",
    mode: "dark",
    category: "screens",
    note: "a home computer of 1982",
    swatch: ["#352879", "#b8b0ff"],
    pattern:
      "linear-gradient(#6c5eb5, #6c5eb5) 0 0 / 100% 22% no-repeat, linear-gradient(#6c5eb5, #6c5eb5) 0 100% / 100% 22% no-repeat",
  },
  {
    id: "departures",
    name: "Departures",
    mode: "dark",
    category: "screens",
    note: "a split-flap departures board",
    swatch: ["#121316", "#ffad33"],
    pattern:
      "linear-gradient(transparent 46%, #000 46% 54%, transparent 54%), repeating-linear-gradient(90deg, #2a2b30 0 30%, transparent 30% 34%)",
  },
  {
    id: "teletext",
    name: "Teletext",
    mode: "dark",
    category: "screens",
    note: "the news on a 1980s TV",
    swatch: ["#000000", "#00ffff"],
    pattern:
      "linear-gradient(#0000ff, #0000ff) 0 20% / 100% 30% no-repeat, linear-gradient(#ffff00, #ffff00) 0 70% / 60% 14% no-repeat",
  },
  // Twelve new looks: ten here, two in the Silly set.
  {
    id: "chromeos",
    name: "ChromeOS",
    mode: "light",
    category: "screens",
    note: "a Chromebook's desktop, the shelf at the foot",
    swatch: ["#edf2fa", "#0b57d0"],
    pattern:
      "linear-gradient(transparent 68%, #ffffff 68% 82%, transparent 82%), radial-gradient(circle at 0 100%, #a8c7fa 0 45%, transparent 46%), radial-gradient(circle at 100% 0, #c4eed0 0 40%, transparent 41%)",
    ownBackground: true,
  },
  {
    id: "herbarium",
    name: "Herbarium",
    mode: "light",
    category: "paper",
    note: "a pressed plant on archival paper",
    swatch: ["#f3f2ea", "#5b4a2e"],
    pattern:
      "radial-gradient(18% 9% at 38% 40%, #8c9a6a 96%, transparent), radial-gradient(18% 9% at 62% 52%, #7d8c5c 96%, transparent), radial-gradient(18% 9% at 40% 64%, #8c9a6a 96%, transparent), linear-gradient(80deg, transparent 49%, #6f6a4a 49% 51%, transparent 51%)",
    ownBackground: true,
  },
  {
    id: "library-stamp",
    name: "Library Stamp",
    mode: "light",
    category: "paper",
    note: "the inside cover of a library book",
    swatch: ["#f3e5c0", "#1d5a44"],
    pattern: "radial-gradient(42% 30% at 58% 58%, transparent 0 70%, #6a3fa0 74% 88%, transparent 92%)",
  },
  {
    id: "field-guide",
    name: "Field Guide",
    mode: "light",
    category: "paper",
    note: "a naturalist's field guide in olive cloth",
    swatch: ["#efe7d2", "#94361b"],
    pattern: "linear-gradient(#474c22 0 32%, #c9a65a 32% 36%, transparent 36%)",
  },
  {
    id: "washi",
    name: "Washi",
    mode: "light",
    category: "craft",
    note: "Japanese stationery and washi tape",
    swatch: ["#f6f1e7", "#8b2d5c"],
    pattern:
      "linear-gradient(135deg, transparent 26%, rgb(240 150 175 / 0.75) 26% 42%, transparent 42%), repeating-linear-gradient(90deg, rgb(110 160 110 / 0.35) 0 1px, transparent 1px 6px), repeating-linear-gradient(rgb(110 160 110 / 0.35) 0 1px, transparent 1px 6px)",
    ownBackground: true,
  },
  {
    id: "crt-amber",
    name: "CRT Amber",
    mode: "dark",
    category: "screens",
    note: "an amber monitor of the 1980s",
    swatch: ["#0a0600", "#ffd480"],
    pattern: "repeating-linear-gradient(rgb(255 181 46 / 0.3) 0 1px, transparent 1px 3px)",
    ownBackground: true,
  },
  {
    id: "vfd",
    name: "VFD",
    mode: "dark",
    category: "screens",
    note: "the glowing display of an old hi-fi",
    swatch: ["#020a0a", "#5ff5dc"],
    pattern:
      "repeating-linear-gradient(90deg, rgb(95 245 220 / 0.25) 0 1px, transparent 1px 4px), repeating-linear-gradient(rgb(95 245 220 / 0.25) 0 1px, transparent 1px 4px)",
    ownBackground: true,
  },
  {
    id: "next",
    name: "NeXT",
    mode: "dark",
    category: "screens",
    note: "a 1990s workstation in four greys",
    swatch: ["#3a3a3a", "#aaaaaa"],
    pattern: "linear-gradient(transparent 28%, #000000 28% 44%, #555555 44% 76%, transparent 76%)",
    ownBackground: true,
  },
  {
    id: "observatory",
    name: "Observatory",
    mode: "dark",
    category: "scenes",
    note: "the brass dial of a star finder",
    swatch: ["#0c1418", "#e3bf78"],
    pattern: "radial-gradient(circle at 0 100%, transparent 0 52%, #b8924e 54% 62%, transparent 64% 70%, #8a6c3a 71% 73%, transparent 74%)",
    ownBackground: true,
  },
  {
    id: "speakeasy",
    name: "Speakeasy",
    mode: "dark",
    category: "scenes",
    note: "a hidden bar after midnight",
    swatch: ["#170d14", "#f3dca6"],
    pattern:
      "linear-gradient(90deg, transparent 22%, #0b0509 22% 32%, transparent 32% 44%, #0b0509 44% 52%, transparent 52% 62%, #0b0509 62% 74%, transparent 74%), radial-gradient(70% 50% at 50% 100%, rgb(240 170 90 / 0.6), transparent 72%)",
    ownBackground: true,
  },
  // The Silly set
  {
    id: "blue-screen",
    name: "Blue Screen",
    mode: "dark",
    category: "silly",
    swatch: ["#0000aa", "#aaaaaa"],
    silly: "Your library ran into a problem.",
  },
  {
    id: "glowstick",
    name: "Glowstick",
    mode: "dark",
    category: "silly",
    swatch: ["#0a0012", "#b6ff00"],
    silly: "Every colour at the party, all at once.",
  },
  {
    id: "hot-dog-stand",
    name: "Hot Dog Stand",
    mode: "light",
    category: "silly",
    swatch: ["#ffd800", "#b30000"],
    silly: "Ketchup and mustard. Fries not included.",
  },
  {
    id: "toxic",
    name: "Toxic",
    mode: "light",
    category: "silly",
    swatch: ["#39ff14", "#6a00b8"],
    silly: "Glows in the dark. Do not lick.",
  },
  {
    id: "desktop-95",
    name: "Desktop 95",
    mode: "light",
    category: "silly",
    swatch: ["#c0c0c0", "#000080"],
    pattern: "radial-gradient(circle, transparent 0 50%, #008080 52%)",
    silly: "It is now safe to turn off your library.",
    ownBackground: true,
  },
  {
    id: "under-construction",
    name: "Under Construction",
    mode: "dark",
    category: "silly",
    swatch: ["#1c1c1c", "#ffd400"],
    pattern:
      "linear-gradient(transparent 34%, #1c1c1c 34%), repeating-linear-gradient(-45deg, #ffd400 0 4px, #111111 4px 8px)",
    silly: "Best viewed in Netscape Navigator.",
  },
  {
    id: "ugly-sweater",
    name: "Ugly Sweater",
    mode: "dark",
    category: "silly",
    swatch: ["#730d16", "#ffd34d"],
    pattern: "radial-gradient(circle, #0d4a26 0 50%, transparent 52%)",
    silly: "Grandma knitted it. You have to wear it.",
    ownBackground: true,
  },
  {
    id: "spreadsheet",
    name: "Spreadsheet",
    mode: "light",
    category: "silly",
    swatch: ["#ffffff", "#217346"],
    pattern:
      "linear-gradient(#217346 0 30%, transparent 30%), repeating-linear-gradient(#d0d0d0 0 1px, transparent 1px 6px), repeating-linear-gradient(90deg, #d0d0d0 0 1px, transparent 1px 9px)",
    silly: "It’s not a library, it’s a workbook.",
    ownBackground: true,
  },
  {
    id: "party",
    name: "Party",
    mode: "light",
    category: "silly",
    swatch: ["#fffaf0", "#7b2cbf"],
    pattern:
      "radial-gradient(circle at 25% 28%, #ff5c8a 0 2px, transparent 2.5px), radial-gradient(circle at 74% 26%, #ffc93c 0 2px, transparent 2.5px), radial-gradient(circle at 28% 74%, #3ccfcf 0 2px, transparent 2.5px), radial-gradient(circle at 76% 72%, #5cd65c 0 2px, transparent 2.5px)",
    silly: "Somebody’s birthday, probably.",
    ownBackground: true,
  },
  {
    id: "camouflage",
    name: "Camouflage",
    mode: "dark",
    category: "silly",
    swatch: ["#262d19", "#ff7a1a"],
    pattern:
      "radial-gradient(40% 28% at 28% 30%, #32281a 98%, transparent), radial-gradient(38% 26% at 72% 70%, #161a0e 98%, transparent), radial-gradient(30% 22% at 76% 24%, #2a3217 98%, transparent), radial-gradient(30% 22% at 24% 76%, #161a0e 98%, transparent)",
    silly: "Your books can’t see you either.",
    ownBackground: true,
  },
  {
    id: "quest",
    name: "Quest",
    mode: "dark",
    category: "silly",
    swatch: ["#080818", "#ffd84a"],
    pattern: "radial-gradient(circle, #2438b8 0 44%, #f0f0f8 46% 54%, transparent 56%)",
    silly: "Your library gained a level!",
    ownBackground: true,
  },
  {
    id: "comic",
    name: "Comic",
    mode: "light",
    category: "silly",
    swatch: ["#fffbea", "#d10f2b"],
    pattern:
      "radial-gradient(circle, #ffffff 0 30%, #111111 32% 37%, transparent 39%), repeating-conic-gradient(#ffe14d 0 12deg, #86cff0 12deg 24deg)",
    silly: "KAPOW! Your library, in four colours.",
    ownBackground: true,
  },
  {
    id: "receipt",
    name: "Receipt",
    mode: "light",
    category: "silly",
    swatch: ["#f4f4f2", "#2b2b2b"],
    pattern:
      "linear-gradient(-45deg, #f4f4f2 25%, transparent 25%) 0 100% / 8px 8px repeat-x, repeating-linear-gradient(180deg, transparent 0 4px, #8a8a8a 4px 5px)",
    silly: "Thank you for reading. Please keep your receipt.",
  },
  {
    id: "picnic",
    name: "Picnic",
    mode: "light",
    category: "silly",
    swatch: ["#fdf8f0", "#c4141c"],
    pattern:
      "linear-gradient(90deg, rgb(214 40 40 / 0.5) 50%, transparent 50%), linear-gradient(rgb(214 40 40 / 0.5) 50%, transparent 50%)",
    silly: "Bring a blanket. The ants are already here.",
    ownBackground: true,
  },
  {
    id: "vaporwave",
    name: "Vaporwave",
    mode: "light",
    category: "silly",
    swatch: ["#f9d9ec", "#006872"],
    pattern:
      "linear-gradient(transparent 55%, #ff7ac8 55% 58%, transparent 58%), linear-gradient(180deg, #b8f2f6, #f9d9ec)",
    silly: "\uff21\uff25\uff33\uff34\uff28\uff25\uff34\uff29\uff23",
    ownBackground: true,
  },
  {
    id: "bowling-alley",
    name: "Bowling Alley",
    mode: "dark",
    category: "silly",
    swatch: ["#0a0614", "#39f0ff"],
    pattern:
      "url(\"/themes/bowling-alley.svg\")",
    silly: "Cosmic bowling, Friday night, shoe rental included.",
    ownBackground: true,
  },
  {
    id: "lava-lamp",
    name: "Lava Lamp",
    mode: "dark",
    category: "silly",
    swatch: ["#2a0a3a", "#ff8a3d"],
    pattern:
      "radial-gradient(circle at 30% 70%, #ff8a3d 0 22%, transparent 23%), radial-gradient(circle at 70% 30%, #ff5ea8 0 16%, transparent 17%)",
    silly: "Groovy. Slowly.",
    ownBackground: true,
  },
  {
    id: "gothic",
    name: "Gothic",
    mode: "dark",
    category: "silly",
    swatch: ["#0a0708", "#ff3344"],
    pattern:
      "radial-gradient(circle at 50% 0, #d4103a 0 20%, transparent 21%), radial-gradient(circle at 20% 0, #d4103a 0 12%, transparent 13%)",
    silly: "Your library, but it wears black and writes poetry.",
  },
  {
    id: "ransom-note",
    name: "Ransom Note",
    mode: "light",
    category: "silly",
    swatch: ["#f9efb8", "#a3152f"],
    pattern:
      "linear-gradient(#f9efb8 0 34%, transparent 34% 66%, #f9efb8 66%), linear-gradient(90deg, #ffffff 0 24%, #e2453c 24% 44%, #2b2b2b 44% 62%, #7fc4e8 62% 80%, #ffffff 80%)",
    silly: "We have your books. No police. Keep reading.",
  },
  {
    id: "fridge-magnets",
    name: "Fridge Magnets",
    mode: "light",
    category: "silly",
    swatch: ["#f7d9df", "#1d4fa8"],
    pattern:
      "radial-gradient(circle at 30% 34%, #e2453c 0 13%, transparent 14%), radial-gradient(circle at 68% 30%, #f2c230 0 13%, transparent 14%), radial-gradient(circle at 36% 70%, #2f9e57 0 13%, transparent 14%), radial-gradient(circle at 70% 68%, #1d4fa8 0 13%, transparent 14%)",
    silly: "Stuck to the fridge, next to the shopping list.",
    ownBackground: true,
  },
];

export const DARK_THEME_IDS = THEMES.filter((t) => t.mode === "dark").map(
  (t) => t.id,
);

/** The themes with a picture of their own behind the page, which wins
 *  over the Background chosen in Preferences. */
export const OWN_BACKGROUND_IDS = THEMES.filter((t) => t.ownBackground).map((t) => t.id);

/** The themes that bring moving things of their own over their picture,
 *  and which (components/background-scene.tsx draws them). */
export const THEME_SCENES: Record<string, string> = Object.fromEntries(
  THEMES.filter((t) => t.scene).map((t) => [t.id, t.scene!]),
);

/** Each theme's page background, for the browser's title bar colour
 *  (the installed app's top bar on a phone). */
export const THEME_BACKGROUNDS: Record<string, string> = Object.fromEntries(
  THEMES.map((t) => [t.id, t.swatch[0]]),
);

/**
 * A stored theme choice. Either one fixed theme ("dracula"), or "auto" with
 * one light and one dark theme that follow the system's light/dark mode —
 * written "auto:<light id>:<dark id>" in User.theme and localStorage, so the
 * existing column and storage key hold both kinds.
 */
export type ThemeSetting =
  | { kind: "fixed"; id: string }
  | { kind: "auto"; light: string; dark: string }
  | ({ kind: "clock" } & Record<ClockSlot, string>)
  | { kind: "daily"; ids: string[] };

export const DEFAULT_AUTO_THEMES = { light: "light", dark: "dark" } as const;

/**
 * Themes that change by themselves. "clock:<morning>:<day>:<evening>:<night>"
 * wears one theme for each time of day, by the device's clock: morning from
 * 6, day from 11, evening from 17 and night from 21 (scheduledThemeId).
 * "daily:<id>,<id>,…" wears one of the list a day, in turn, changing at
 * midnight; the palette menu makes it from the reader's favourites.
 */
export const CLOCK_SLOTS = ["morning", "day", "evening", "night"] as const;
export type ClockSlot = (typeof CLOCK_SLOTS)[number];
/** The hour each part of the day starts at. */
export const CLOCK_HOURS: Record<ClockSlot, number> = { morning: 6, day: 11, evening: 17, night: 21 };
export const MAX_DAILY_THEMES = 40;

/**
 * The theme a scheduled setting ("clock:…" or "daily:…") wears at `now`,
 * or null for any other setting. Self-contained, like applyThemeSetting:
 * the pre-paint script runs its source, so the hours are written out.
 */
export function scheduledThemeId(setting: string, now: Date): string | null {
  if (setting.indexOf("clock:") === 0) {
    const slots = setting.slice(6).split(":");
    const hour = now.getHours();
    return slots[hour < 6 ? 3 : hour < 11 ? 0 : hour < 17 ? 1 : hour < 21 ? 2 : 3] || null;
  }
  if (setting.indexOf("daily:") === 0) {
    const ids = setting.slice(6).split(",");
    // Days counted on the device's own calendar, so it changes at its
    // midnight, and every device in one time zone agrees.
    const day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
    return ids[day % ids.length] || null;
  }
  return null;
}

/** The ids a stored setting string names, unchecked. */
export function rawSettingIds(raw: string): string[] {
  const kind = /^(auto|clock|daily):/.exec(raw);
  return kind ? raw.slice(kind[0].length).split(/[:,]/) : [raw];
}

/** Every theme a setting names. */
export function themeSettingIds(setting: ThemeSetting): string[] {
  switch (setting.kind) {
    case "fixed":
      return [setting.id];
    case "auto":
      return [setting.light, setting.dark];
    case "clock":
      return CLOCK_SLOTS.map((slot) => setting[slot]);
    case "daily":
      return setting.ids;
  }
}

/** The theme a setting wears now, on this device. In the browser only. */
export function themeShowingNow(setting: ThemeSetting, now = new Date()): string {
  if (setting.kind === "fixed") return setting.id;
  if (setting.kind === "auto") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? setting.dark : setting.light;
  }
  return scheduledThemeId(serializeThemeSetting(setting), now) ?? themeSettingIds(setting)[0];
}

/** Stored string → a setting whose ids all exist, or null. An auto pair
 *  has to be one light and one dark theme, or the switch would do
 *  nothing. `own` is the reader's own themes (lib/own-themes.ts), which
 *  a setting can name as well as the built-in ones. */
export function parseThemeSetting(
  raw: string | null | undefined,
  own: OwnThemeRef[] = [],
): ThemeSetting | null {
  if (!raw) return null;
  const mode = (id: string) =>
    THEMES.find((t) => t.id === id)?.mode ?? own.find((t) => t.id === id)?.mode;
  if (raw.startsWith("auto:")) {
    const [light, dark] = raw.slice(5).split(":");
    if (mode(light) !== "light" || mode(dark) !== "dark") return null;
    return { kind: "auto", light, dark };
  }
  if (raw.startsWith("clock:")) {
    const ids = raw.slice(6).split(":");
    if (ids.length !== CLOCK_SLOTS.length || !ids.every((id) => mode(id))) return null;
    return { kind: "clock", morning: ids[0], day: ids[1], evening: ids[2], night: ids[3] };
  }
  if (raw.startsWith("daily:")) {
    // Themes since gone drop out of the list; one left is just that theme.
    const ids = [...new Set(raw.slice(6).split(","))].filter((id) => mode(id)).slice(0, MAX_DAILY_THEMES);
    if (ids.length === 0) return null;
    return ids.length === 1 ? { kind: "fixed", id: ids[0] } : { kind: "daily", ids };
  }
  return mode(raw) ? { kind: "fixed", id: raw } : null;
}

/**
 * A stored setting with any theme no longer there (an own theme deleted)
 * put right: in a pair or at a time of day it becomes the default light or
 * dark theme for its place, from a favourite a day it drops out. Null when
 * nothing is left to wear (a single theme gone).
 */
export function repairThemeSetting(raw: string, own: OwnThemeRef[] = []): ThemeSetting | null {
  const known = (id: string) => THEMES.some((t) => t.id === id) || own.some((t) => t.id === id);
  const keep = (id: string, mode: "light" | "dark") => (known(id) ? id : DEFAULT_AUTO_THEMES[mode]);
  if (raw.startsWith("auto:")) {
    const [light = "", dark = ""] = raw.slice(5).split(":");
    return parseThemeSetting(`auto:${keep(light, "light")}:${keep(dark, "dark")}`, own);
  }
  if (raw.startsWith("clock:")) {
    const ids = raw.slice(6).split(":");
    const modes = ["light", "light", "dark", "dark"] as const;
    return parseThemeSetting(`clock:${modes.map((m, i) => keep(ids[i] ?? "", m)).join(":")}`, own);
  }
  return parseThemeSetting(raw, own);
}

export function serializeThemeSetting(setting: ThemeSetting): string {
  switch (setting.kind) {
    case "fixed":
      return setting.id;
    case "auto":
      return `auto:${setting.light}:${setting.dark}`;
    case "clock":
      return `clock:${CLOCK_SLOTS.map((slot) => setting[slot]).join(":")}`;
    case "daily":
      return `daily:${setting.ids.join(",")}`;
  }
}

/** Where a page is in the app, as `data-section` on <html>: for the
 *  reader's own CSS to aim at, and to find the page's own theme. */
export const SECTIONS = [
  "library",
  "book",
  "series",
  "authors",
  "stats",
  "reading",
  "quotes",
  "room",
  "account",
] as const;

/**
 * The section a path is in, or "" outside them (the sign-in pages). Add
 * book, Check and Tidy up count as the library; a book's page and its edit page as
 * "book". Self-contained, like applyThemeSetting below: the pre-paint
 * script runs its source.
 */
export function sectionOf(pathname: string): string {
  const parts = pathname.split("/");
  if (parts[1] === "books") {
    return parts[2] && parts[2] !== "new" && parts[2] !== "check" && parts[2] !== "tidy" ? "book" : "library";
  }
  return ["series", "authors", "stats", "reading", "quotes", "room", "account"].indexOf(parts[1]) > -1
    ? parts[1]
    : "";
}

/**
 * The page a path is, as `data-page` on <html>, for the two library pages
 * the restyled themes give a window title of their own: "new" (Add book)
 * and "check"; "" anywhere else. An attribute on <html> rather than a
 * `:has()` asking whether the top bar's current link is theirs, which the
 * browser asked again of the whole page each time anything on it changed.
 * Self-contained, like sectionOf.
 */
export function pageOf(pathname: string): string {
  const parts = pathname.split("/");
  return parts[1] === "books" && !parts[3] && (parts[2] === "new" || parts[2] === "check") ? parts[2] : "";
}

/**
 * The status tab or shelf the library at `search` shows, as a shelf
 * view's key (lib/shelf-views.ts): "shelf:<id>" for a shelf of either
 * kind, "status:<STATUS>" or "status:<STATUS>:<key>" for a status tab and
 * one of the reader's own statuses under it, "" for All. For `data-shelf`
 * on <html>, whose theme the library wears; self-contained, for the
 * pre-paint script.
 */
export function shelfScopeOf(search: string): string {
  const params = new URLSearchParams(search);
  const id = params.get("shelfId") || "";
  if (/^[A-Za-z0-9_-]{1,64}$/.test(id)) return "shelf:" + id;
  const status = params.get("shelf") || "";
  // ReadingStatus's values, written out: this runs before any module.
  if (["WANT_TO_READ", "READING", "READ", "DNF"].indexOf(status) < 0) return "";
  const key = params.get("statusKey") || "";
  return "status:" + status + (/^[a-z0-9]{1,16}$/.test(key) ? ":" + key : "");
}

/** The parts of the app that can have a theme of their own (Preferences). */
export const THEME_PARTS = ["library", "stats", "reading", "quotes", "room", "account"] as const;
export type ThemePart = (typeof THEME_PARTS)[number];
export type PartThemes = Partial<Record<ThemePart, string>>;

/** Which part's theme each section shows: the library's covers its books
 *  and the Series and Authors pages too. */
export const PART_OF_SECTION: Record<(typeof SECTIONS)[number], ThemePart> = {
  library: "library",
  book: "library",
  series: "library",
  authors: "library",
  stats: "stats",
  reading: "reading",
  quotes: "quotes",
  room: "room",
  account: "account",
};

/**
 * The theme setting a page shows: in the library, the shelf's own theme;
 * else its part's own theme, or else this device's theme, or else the
 * account's. `parts` is the reader's part themes as JSON
 * (`data-theme-parts` on <html>, from Preferences); the shelf on screen
 * (`data-shelf`) and the shelves' themes (`data-shelf-themes`), the
 * device's and the account's settings are read from <html>, where the
 * pre-paint script, the library and the picker keep them. Self-contained,
 * for the pre-paint script.
 */
export function pageThemeSetting(
  section: string,
  parts: string | null,
  partOf: Record<string, string>,
): string {
  const root = document.documentElement;
  let own = "";
  try {
    const shelf = section === "library" ? root.getAttribute("data-shelf") : null;
    if (shelf) {
      own = (JSON.parse(root.getAttribute("data-shelf-themes") || "{}") as Record<string, string>)[shelf] || "";
    }
  } catch {}
  try {
    own = own || (JSON.parse(parts || "{}") as Record<string, string>)[partOf[section]] || "";
  } catch {}
  return (
    own ||
    root.getAttribute("data-theme-device") ||
    root.getAttribute("data-theme-account") ||
    "light"
  );
}

/**
 * The class on <html> naming the theme showing, alongside `data-theme`.
 * Rules that style what's inside the page for one theme start from this
 * class rather than the attribute (`.theme-is-quest .card`, not
 * `[data-theme="quest"] .card`). The two say the same, but a browser can
 * rule out a class nobody on the page has without looking, so another
 * theme's rules cost almost nothing; an attribute's value it has to check
 * from every element up to <html>, for every rule. With the restyled
 * themes that came to 40% of the time spent styling the library.
 */
export const THEME_CLASS_PREFIX = "theme-is-";

/**
 * Puts a stored theme setting on <html>: the `data-theme` palette, its
 * `theme-is-<id>` class (what restyles.css and the theme rules in
 * globals.css hang off; see THEME_CLASS_PREFIX), the `dark` class
 * Tailwind's `dark:` variants key on, `data-own-background`
 * while the theme brings its own picture behind the page (which then
 * replaces the reader's Background), the browser title bar colour, and —
 * for automatic mode — `data-theme-auto`, which remembers the pair so a
 * later system switch can pick the other one.
 *
 * Used both by the theme picker and, as source text, by the pre-paint script
 * below. That second use is why it takes everything as arguments and touches
 * nothing outside its own body: the script is this function's code, run
 * before any module has loaded.
 */
export function applyThemeSetting(
  setting: string,
  darkIds: string[],
  backgrounds: Record<string, string>,
  ownBackgroundIds: string[],
  scheduled?: typeof scheduledThemeId,
): void {
  const root = document.documentElement;
  let id = setting;
  if (setting.indexOf("auto:") === 0) {
    const pair = setting.slice(5).split(":");
    root.setAttribute("data-theme-auto", pair[0] + ":" + pair[1]);
    id = window.matchMedia("(prefers-color-scheme: dark)").matches ? pair[1] : pair[0];
  } else {
    root.removeAttribute("data-theme-auto");
  }
  // A theme that changes by itself: the one for now, and the setting kept
  // on <html> so the clock (themeInit) can move it on.
  const now = scheduled ? scheduled(setting, new Date()) : null;
  if (now) {
    root.setAttribute("data-theme-schedule", setting);
    id = now;
  } else {
    root.removeAttribute("data-theme-schedule");
  }
  // A theme showing already, and this is another: nothing eases from the
  // old colours to the new ones (globals.css, "Theme changes"). Otherwise
  // every card, badge and button would start a transition for each colour
  // that changed, two thousand on a big library, each one three events
  // React handles, for a fade the theme's own reveal already covers. Let
  // go two frames on, once the new theme has been styled.
  const before = root.getAttribute("data-theme");
  if (before && before !== id && typeof requestAnimationFrame === "function") {
    root.setAttribute("data-theme-changing", "");
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        root.removeAttribute("data-theme-changing");
      });
    });
  }
  // THEME_CLASS_PREFIX, written out: this body runs on its own. Any other
  // theme's class goes, not just the one `data-theme` names, as React may
  // have rewritten the classes from a newer server render.
  const themeClass = "theme-is-" + id;
  const stale = root.className.split(" ").filter(function (name) {
    return name.indexOf("theme-is-") === 0 && name !== themeClass;
  });
  for (let i = 0; i < stale.length; i++) root.classList.toggle(stale[i], false);
  root.setAttribute("data-theme", id);
  root.classList.toggle(themeClass, true);
  root.classList.toggle("dark", darkIds.indexOf(id) > -1);
  if (ownBackgroundIds.indexOf(id) > -1) root.setAttribute("data-own-background", "");
  else root.removeAttribute("data-own-background");

  // The title bar colour. This tag is only ever written here: if the server
  // rendered one too, React would manage it and the two would fight.
  const color = backgrounds[id];
  if (!color) return;
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.setAttribute("name", "theme-color");
    document.head.appendChild(meta);
  }
  meta.setAttribute("content", color);
}

/**
 * Body of the pre-paint script. The server puts the signed-in user's saved
 * setting on <html> (`data-theme`, or `data-theme-auto` for automatic mode);
 * that is the account's theme, mirrored into localStorage so signed-out
 * pages keep the look. Without one, the localStorage copy is. It goes on
 * <html> as `data-theme-account`, this device's own theme (if it has one)
 * as `data-theme-device`, and the page's section as `data-section` (and
 * `data-page`, pageOf); then
 * the page's theme (pageThemeSetting) is applied. A setting kept in this
 * browser that names a theme no longer here (one retired in 2.x, say) is
 * passed over. Also listens for the system
 * switching between light and dark, which only matters while an automatic
 * pair is showing. Same self-contained rule as applyThemeSetting.
 */
function themeInit(
  storageKey: string,
  deviceKey: string,
  partOf: Record<string, string>,
  darkIds: string[],
  backgrounds: Record<string, string>,
  ownBackgroundIds: string[],
  apply: typeof applyThemeSetting,
  sectionFor: typeof sectionOf,
  pageFor: typeof pageOf,
  pageTheme: typeof pageThemeSetting,
  scheduled: typeof scheduledThemeId,
  shelfFor: typeof shelfScopeOf,
): void {
  try {
    const root = document.documentElement;
    // The reader's own themes (lib/own-themes.ts), as the layout lists
    // them: "id,l|d,#page" and ",b" for one with a picture behind the
    // page, with a space between. They join the tables the same way
    // built-in themes are in them.
    const own = (root.getAttribute("data-own-themes") || "").split(" ");
    darkIds = darkIds.slice();
    backgrounds = Object.assign({}, backgrounds);
    ownBackgroundIds = ownBackgroundIds.slice();
    for (let i = 0; i < own.length; i++) {
      const ref = own[i].split(",");
      if (ref.length < 3) continue;
      backgrounds[ref[0]] = ref[2];
      if (ref[1] === "d") darkIds.push(ref[0]);
      // A picture of its own behind the page.
      if (ref[3] === "b") ownBackgroundIds.push(ref[0]);
    }
    const auto = root.getAttribute("data-theme-auto");
    let account = auto ? "auto:" + auto : root.getAttribute("data-theme-schedule") || root.getAttribute("data-theme");
    let device: string | null = null;
    try {
      // localStorage can throw in some privacy modes.
      if (account) localStorage.setItem(storageKey, account);
      else account = localStorage.getItem(storageKey);
      device = localStorage.getItem(deviceKey);
    } catch {}
    // A setting naming a theme that no longer exists is passed over.
    const known = function (setting: string | null) {
      if (!setting) return false;
      const ids =
        setting.indexOf("auto:") === 0 || setting.indexOf("clock:") === 0
          ? setting.slice(setting.indexOf(":") + 1).split(":")
          : setting.indexOf("daily:") === 0
            ? setting.slice(6).split(",")
            : [setting];
      return ids.every(function (id) {
        return Object.prototype.hasOwnProperty.call(backgrounds, id);
      });
    };
    // Nothing stored anywhere means the default theme, applied all the
    // same so the title bar gets its colour.
    root.setAttribute("data-theme-account", account && known(account) ? account : "light");
    if (device && known(device)) root.setAttribute("data-theme-device", device);
    const section = sectionFor(location.pathname);
    if (section) root.setAttribute("data-section", section);
    const page = pageFor(location.pathname);
    if (page) root.setAttribute("data-page", page);
    // The library's status tab or shelf, whose own theme it may wear.
    const shelf = location.pathname === "/books" ? shelfFor(location.search) : "";
    if (shelf) root.setAttribute("data-shelf", shelf);
    apply(
      pageTheme(section, root.getAttribute("data-theme-parts"), partOf),
      darkIds,
      backgrounds,
      ownBackgroundIds,
      scheduled,
    );
    window
      .matchMedia("(prefers-color-scheme: dark)")
      .addEventListener("change", function () {
        const pair = root.getAttribute("data-theme-auto");
        if (pair) apply("auto:" + pair, darkIds, backgrounds, ownBackgroundIds, scheduled);
      });
    // The Linux desktops draw their text in faces of their own, which the
    // page doesn't preload (every other theme would pay for them). Asked
    // for now, they arrive a good deal sooner than when the first layout
    // finds text in them, so the text swaps to them sooner on a slow
    // connection. load() only fetches; nothing on screen changes.
    const faces: Record<string, string[]> = {
      gnome: ["Inter"],
      "kde-plasma": ["Noto Sans"],
      hyprland: ["Noto Sans", "JetBrains Mono"],
    };
    const id = root.getAttribute("data-theme") || "";
    // GNOME's text is Adwaita Sans where that is installed, and Inter only
    // where it isn't: no need to fetch Inter for a GNOME desktop.
    const local = id === "gnome" && document.fonts && document.fonts.check && document.fonts.check('1em "Adwaita Sans"');
    if (!local && Object.prototype.hasOwnProperty.call(faces, id) && document.fonts && document.fonts.load) {
      faces[id].forEach(function (face) {
        document.fonts.load('1em "' + face + '"').catch(function () {});
      });
    }
  } catch {}
}

/**
 * Inline script injected before hydration so the stored theme applies on
 * first paint (no flash of the default theme). Built from the two functions
 * above, so the picker and the first paint can never disagree about what a
 * setting means.
 */
export const THEME_INIT_SCRIPT = `(${themeInit.toString()})(${[
  THEME_STORAGE_KEY,
  DEVICE_THEME_STORAGE_KEY,
  PART_OF_SECTION,
  DARK_THEME_IDS,
  THEME_BACKGROUNDS,
  OWN_BACKGROUND_IDS,
]
  .map((value) => JSON.stringify(value))
  .join(",")},${applyThemeSetting.toString()},${sectionOf.toString()},${pageOf.toString()},${pageThemeSetting.toString()},${scheduledThemeId.toString()},${shelfScopeOf.toString()});`;

/**
 * The theme setting the page in `section` should show now
 * (pageThemeSetting), or null when it already shows it. For after
 * something it depends on changed: the page, the picker, Preferences.
 */
export function pageThemeChange(section: string): string | null {
  const root = document.documentElement;
  const next = pageThemeSetting(section, root.getAttribute("data-theme-parts"), PART_OF_SECTION);
  const auto = root.getAttribute("data-theme-auto");
  const showing = auto ? "auto:" + auto : root.getAttribute("data-theme-schedule") || root.getAttribute("data-theme");
  return next === showing ? null : next;
}

/**
 * Moves a theme that changes by itself on, if its time has come: for a
 * clock that ticks while the page stays open (components/theme-clock.tsx).
 */
export function moveScheduledThemeOn(now = new Date()): void {
  const root = document.documentElement;
  const setting = root.getAttribute("data-theme-schedule");
  if (!setting || root.hasAttribute("data-theme-preview")) return;
  const id = scheduledThemeId(setting, now);
  if (id && id !== root.getAttribute("data-theme")) applyTheme(setting);
}

/**
 * Puts <html> right for the page at `pathname` after a move without a full
 * load, or after the server rendered the layout again (ThemeSync):
 * `data-section`, `data-page`, the account's theme and the theme the page
 * shows.
 *
 * `account` is the account's theme as the layout was last rendered, and
 * `before` what it was the last time this ran (undefined the first time).
 * It's only written when it changed: a move between pages doesn't render
 * the layout again, so `account` is still the theme from the first load,
 * and a theme picked since (the picker writes `data-theme-account` itself)
 * would be put back to it.
 */
export function syncPageTheme(
  pathname: string,
  account: string | null,
  before: string | null | undefined,
): void {
  const root = document.documentElement;
  const section = sectionOf(pathname);
  if (section) root.setAttribute("data-section", section);
  else root.removeAttribute("data-section");
  const page = pageOf(pathname);
  if (page) root.setAttribute("data-page", page);
  else root.removeAttribute("data-page");
  if (account && account !== before) root.setAttribute("data-theme-account", account);
  const next = pageThemeChange(section);
  if (next) applyTheme(next);
}

/** The reader's own themes as the page lists them (`data-own-themes` on
 *  <html>, which the root layout writes). In the browser only. */
export function ownThemesOnPage(): OwnThemeRef[] {
  return parseOwnThemeRefsAttribute(document.documentElement.getAttribute("data-own-themes"));
}

/** The dark themes and title bar colours, the reader's own themes among
 *  them. In the browser only. */
export function themeTables(): {
  darkIds: string[];
  backgrounds: Record<string, string>;
  ownBackgroundIds: string[];
} {
  const own = ownThemesOnPage();
  return {
    darkIds: [...DARK_THEME_IDS, ...own.filter((t) => t.mode === "dark").map((t) => t.id)],
    backgrounds: { ...THEME_BACKGROUNDS, ...Object.fromEntries(own.map((t) => [t.id, t.page])) },
    ownBackgroundIds: [...OWN_BACKGROUND_IDS, ...own.filter((t) => t.background).map((t) => t.id)],
  };
}

/** applyThemeSetting with the tables above. In the browser only. */
export function applyTheme(setting: string): void {
  const { darkIds, backgrounds, ownBackgroundIds } = themeTables();
  applyThemeSetting(setting, darkIds, backgrounds, ownBackgroundIds, scheduledThemeId);
}

/** The reader's part themes, checked: a part's setting that doesn't parse
 *  (a theme since removed, or an own theme deleted) is dropped, so the
 *  part follows the rest. */
export function parsePartThemes(raw: unknown, own: OwnThemeRef[] = []): PartThemes {
  const out: PartThemes = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const part of THEME_PARTS) {
    const value = (raw as Record<string, unknown>)[part];
    const setting = typeof value === "string" ? parseThemeSetting(value, own) : null;
    if (setting) out[part] = serializeThemeSetting(setting);
  }
  return out;
}
