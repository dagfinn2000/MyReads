import { describe, expect, it } from "vitest";
import { contrast, hexOklch } from "./colour";
import {
  BACKGROUND_KINDS,
  DRAFT_THEME_ID,
  EXTRA_SLOTS,
  MAX_OWN_THEMES,
  OWN_THEME_ID,
  QUIET_RATIO,
  TEXT_RATIO,
  adjustedColours,
  barTokens,
  cleanLook,
  cleanThemeLook,
  cleanThemeName,
  colourSuggestions,
  coloursFromPalette,
  newOwnThemeId,
  ownThemeMode,
  ownThemeRefs,
  ownThemeRefsAttribute,
  ownThemeCss,
  ownThemeFonts,
  ownThemeRules,
  ownThemeTokens,
  ownThemeVars,
  ownThemesCss,
  PAGE_PLACES,
  lookKey,
  readingChecks,
  parseOwnThemeRefsAttribute,
  parseOwnThemes,
  randomTheme,
  readThemeShareCode,
  themeShareCode,
  twinColours,
  twinName,
  twinTheme,
  type OwnTheme,
  type OwnThemeLook,
} from "./own-themes";
import { paletteFromPixels } from "./own-theme-image";
import { parsePartThemes, parseThemeSetting } from "./themes";
import { cleanPreferencesPatch, parsePreferences } from "./preferences";

/** Numbers 0-1 from a seed, the same each run. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const theme = (over: Partial<OwnTheme> = {}): OwnTheme => ({
  id: "own-abcd1234",
  name: "Harbour",
  page: "#f6f1e7",
  card: "#fffdf8",
  text: "#2a2118",
  accent: "#9a3b2e",
  ...over,
});

/** Everything a built-in theme is held to in themes.test.ts, at the
 *  ratios own themes keep. */
function expectReadable(colours: Pick<OwnTheme, "page" | "card" | "text" | "accent">) {
  const t = ownThemeTokens(colours);
  const label = JSON.stringify(colours);
  for (const bg of [t["--background"], t["--card"]]) {
    expect(contrast(t["--foreground"], bg), `text ${label}`).toBeGreaterThanOrEqual(TEXT_RATIO);
    expect(contrast(t["--primary"], bg), `accent ${label}`).toBeGreaterThanOrEqual(QUIET_RATIO);
    expect(contrast(t["--muted-foreground"], bg), `quiet ${label}`).toBeGreaterThanOrEqual(QUIET_RATIO);
    expect(contrast(t["--destructive"], bg), `danger ${label}`).toBeGreaterThanOrEqual(QUIET_RATIO);
  }
  expect(contrast(t["--muted-foreground"], t["--muted"]), `quiet on muted ${label}`).toBeGreaterThanOrEqual(QUIET_RATIO);
  expect(contrast(t["--primary"], t["--primary-foreground"]), `button ${label}`).toBeGreaterThanOrEqual(QUIET_RATIO);
}

describe("own themes", () => {
  it("keeps every theme readable, whatever colours are picked", () => {
    const random = seeded(7);
    const hex = () =>
      "#" + [0, 0, 0].map(() => Math.floor(random() * 256).toString(16).padStart(2, "0")).join("");
    for (let i = 0; i < 300; i++) expectReadable({ page: hex(), card: hex(), text: hex(), accent: hex() });
    // The worst on purpose: everything the same, mid grey, or the card in
    // the other mode from the page.
    expectReadable({ page: "#808080", card: "#808080", text: "#808080", accent: "#808080" });
    expectReadable({ page: "#ffffff", card: "#000000", text: "#ffffff", accent: "#ffff00" });
    expectReadable({ page: "#000000", card: "#ffffff", text: "#000000", accent: "#0000ff" });
    expectReadable({ page: "#ff0000", card: "#ff0000", text: "#ff0000", accent: "#ff0000" });
  });

  it("leaves colours that already read well as they were", () => {
    const t = theme();
    const tokens = ownThemeTokens(t);
    expect(tokens["--background"]).toBe(t.page);
    expect(tokens["--card"]).toBe(t.card);
    expect(tokens["--foreground"]).toBe(t.text);
    expect(tokens["--primary"]).toBe(t.accent);
    expect(adjustedColours(t)).toEqual({ page: false, card: false, text: false, accent: false });
  });

  it("moves a colour only as far as it must, keeping its hue", () => {
    const t = theme({ accent: "#f4a6a0" }); // too pale for links on cream
    const accent = ownThemeTokens(t)["--primary"];
    expect(accent).not.toBe("#f4a6a0");
    expect(Math.abs(hexOklch(accent)[2] - hexOklch("#f4a6a0")[2])).toBeLessThan(12);
    expect(adjustedColours(t).accent).toBe(true);
  });

  it("is light or dark by its page", () => {
    expect(ownThemeMode({ page: "#f6f1e7" })).toBe("light");
    expect(ownThemeMode({ page: "#1b1d22" })).toBe("dark");
  });

  it("writes a block for each theme, the same as the tokens", () => {
    const css = ownThemesCss([theme(), theme({ id: "own-zzzz9999", page: "#101418", card: "#182028", text: "#eeeeee", accent: "#88ccff" })]);
    expect(css).toContain('[data-theme="own-abcd1234"]{--background:#f6f1e7;');
    expect(css).toContain('[data-theme="own-zzzz9999"]{');
    expect(css).not.toMatch(/[<>]/);
  });

  it("reads back only themes it can trust, at most 24", () => {
    const good = theme();
    expect(parseOwnThemes([good])).toEqual([good]);
    expect(parseOwnThemes("nope")).toEqual([]);
    expect(
      parseOwnThemes([
        { ...good, id: "own-ABCD1234" },
        { ...good, id: "dracula" },
        { ...good, id: DRAFT_THEME_ID },
        { ...good, page: "red" },
        { ...good, accent: "#12345" },
        { ...good, id: "own-abcd1234", name: "  Twice   over " },
        { ...good, id: "own-abcd1234" },
      ]),
    ).toEqual([{ ...good, name: "Twice over" }]);
    const many = Array.from({ length: 30 }, (_, i) => ({ ...good, id: `own-${String(i).padStart(8, "0")}` }));
    expect(parseOwnThemes(many)).toHaveLength(MAX_OWN_THEMES);
    // Colours are kept in lower case.
    expect(parseOwnThemes([{ ...good, page: "#F6F1E7" }])[0].page).toBe("#f6f1e7");
  });

  it("names a theme, never with nothing", () => {
    expect(cleanThemeName("")).toBe("My theme");
    expect(cleanThemeName(42)).toBe("My theme");
    expect(cleanThemeName("x".repeat(60))).toHaveLength(40);
  });

  it("makes ids of the right shape", () => {
    for (let i = 0; i < 20; i++) expect(newOwnThemeId()).toMatch(OWN_THEME_ID);
  });

  it("makes a twin for the other mode, keeping the hues", () => {
    const light = theme();
    const dark = twinColours(light);
    expect(ownThemeMode(dark)).toBe("dark");
    expect(ownThemeMode(twinColours(dark))).toBe("light");
    expect(Math.abs(hexOklch(dark.accent)[2] - hexOklch(light.accent)[2])).toBeLessThan(10);
    expectReadable(dark);
    expect(twinName("Harbour", "light")).toBe("Harbour Dark");
    expect(twinName("Harbour Dark", "dark")).toBe("Harbour Light");
  });

  it("makes themes at random in the mode asked for", () => {
    const random = seeded(3);
    for (let i = 0; i < 50; i++) {
      const light = randomTheme("light", random);
      const dark = randomTheme("dark", random);
      expect(ownThemeMode(light)).toBe("light");
      expect(ownThemeMode(dark)).toBe("dark");
      expect(adjustedColours(light).page || adjustedColours(dark).page).toBe(false);
      expect(light.name).toMatch(/^\S+ .+$/);
    }
  });

  it("makes a theme from a picture's colours", () => {
    const navyAndGold = ["#1c3c5c", "#dcb45a", "#f0ecdc"];
    const light = coloursFromPalette(navyAndGold, "light")!;
    const dark = coloursFromPalette(navyAndGold, "dark")!;
    expect(ownThemeMode(light)).toBe("light");
    expect(ownThemeMode(dark)).toBe("dark");
    // The page takes the picture's main hue, the accent its most colourful.
    expect(Math.abs(hexOklch(light.page)[2] - hexOklch("#1c3c5c")[2])).toBeLessThan(15);
    expect(Math.abs(hexOklch(light.accent)[2] - hexOklch("#dcb45a")[2])).toBeLessThan(15);
    expect(coloursFromPalette([], "light")).toBeNull();
  });

  it("suggests colours that go with the rest", () => {
    for (const slot of ["page", "card", "text", "accent"] as const) {
      const light = colourSuggestions(slot, theme());
      expect(light.length).toBeGreaterThan(3);
      expect(light.length).toBeLessThanOrEqual(8);
      expect(new Set(light).size).toBe(light.length);
      for (const hex of light) expect(hex).toMatch(/^#[0-9a-f]{6}$/);
    }
    for (const hex of colourSuggestions("page", twinColours(theme()))) {
      expect(ownThemeMode({ page: hex })).toBe("dark");
    }
  });

  it("shares a theme as a code that comes back the same", () => {
    const t = theme({ name: "Fjord – blå" });
    const code = themeShareCode(t);
    expect(code).toMatch(/^MYREADS-THEME-1:[A-Za-z0-9_-]+$/);
    const { name, page, card, text, accent } = t;
    expect(readThemeShareCode(code)).toEqual({ name, page, card, text, accent });
    // Pasted with words round it and a line break in it.
    expect(readThemeShareCode(`try this:\n${code.slice(0, 20)}\n${code.slice(20)} !`)).toBeNull();
    expect(readThemeShareCode(`try this: ${code.slice(0, 20)}\n${code.slice(20)}`)).toEqual({ name, page, card, text, accent });
    expect(readThemeShareCode("MYREADS-THEME-1:bm9wZQ")).toBeNull();
    expect(readThemeShareCode("hello")).toBeNull();
  });

  it("lists the themes on <html> and reads them back", () => {
    const themes = [theme(), theme({ id: "own-dark0001", page: "#101418", card: "#182028", text: "#eeeeee", accent: "#88ccff" })];
    const attr = ownThemeRefsAttribute(themes);
    expect(attr).toBe("own-abcd1234,l,#f6f1e7 own-dark0001,d,#101418");
    expect(parseOwnThemeRefsAttribute(attr)).toEqual(ownThemeRefs(themes));
    expect(parseOwnThemeRefsAttribute("own-abcd1234,x,#fff dracula,d,#000000")).toEqual([]);
  });
});

describe("own themes as theme settings", () => {
  const refs = ownThemeRefs([theme(), theme({ id: "own-dark0001", page: "#101418" })]);

  it("takes an own theme wherever a theme goes", () => {
    expect(parseThemeSetting("own-abcd1234", refs)).toEqual({ kind: "fixed", id: "own-abcd1234" });
    expect(parseThemeSetting("auto:own-abcd1234:own-dark0001", refs)).toEqual({
      kind: "auto",
      light: "own-abcd1234",
      dark: "own-dark0001",
    });
    expect(parseThemeSetting("auto:light:own-dark0001", refs)?.kind).toBe("auto");
    // Not without the reader's themes, not one they don't have, and not a
    // pair the wrong way round.
    expect(parseThemeSetting("own-abcd1234")).toBeNull();
    expect(parseThemeSetting("own-gone0000", refs)).toBeNull();
    expect(parseThemeSetting("auto:own-dark0001:own-abcd1234", refs)).toBeNull();
    expect(parsePartThemes({ stats: "own-abcd1234", room: "own-gone0000" }, refs)).toEqual({ stats: "own-abcd1234" });
  });

  it("keeps a part's own theme only while the theme is there", () => {
    const stored = { ownThemes: [theme()], partThemes: { stats: "own-abcd1234", room: "own-gone0000" } };
    const prefs = parsePreferences(stored);
    expect(prefs.ownThemes).toHaveLength(1);
    expect(prefs.partThemes).toEqual({ stats: "own-abcd1234" });
    // A save of the part themes alone is checked against the stored themes.
    expect(cleanPreferencesPatch({ partThemes: { stats: "own-abcd1234" } })).toEqual({ partThemes: {} });
    expect(cleanPreferencesPatch({ partThemes: { stats: "own-abcd1234" } }, { ownThemes: [theme()] })).toEqual({
      partThemes: { stats: "own-abcd1234" },
    });
  });
});

describe("paletteFromPixels", () => {
  it("finds a picture's main colours, most used first, none twice", () => {
    const pixels: number[] = [];
    const add = (rgb: [number, number, number], n: number) => {
      for (let i = 0; i < n; i++) pixels.push(...rgb, 255);
    };
    add([30, 60, 92], 600); // navy
    add([220, 180, 90], 200); // gold
    add([32, 62, 94], 100); // navy again, a shade off
    add([240, 236, 220], 150); // cream
    add([0, 0, 0], 5);
    pixels.push(255, 0, 0, 0); // see-through: skipped
    const palette = paletteFromPixels(pixels);
    expect(palette[0]).toBe("#1e3c5c");
    expect(palette).toContain("#dcb45a");
    expect(palette.filter((hex) => hex.startsWith("#1e3c") || hex.startsWith("#203e"))).toHaveLength(1);
    expect(paletteFromPixels([])).toEqual([]);
  });
});

/** A look at random, with any of everything a theme can bring. */
function randomLook(random: () => number, level: "aaa" | "aa" | "off"): OwnThemeLook {
  const hex = () => "#" + Array.from({ length: 3 }, () => Math.floor(random() * 256).toString(16).padStart(2, "0")).join("");
  const look: OwnThemeLook = { page: hex(), card: hex(), text: hex(), accent: hex(), contrast: level };
  if (random() < 0.6) {
    look.more = {};
    for (const slot of EXTRA_SLOTS) if (random() < 0.3) look.more[slot] = hex();
  }
  if (random() < 0.6) {
    look.background = {
      kind: BACKGROUND_KINDS[Math.floor(random() * BACKGROUND_KINDS.length)],
      colour: hex(),
      strength: Math.floor(random() * 101),
    };
  }
  if (random() < 0.5) look.glass = { clarity: 10 + Math.floor(random() * 81), frost: random() < 0.5, menus: true, bar: random() < 0.5, edge: 60 };
  return look;
}

describe("own themes beyond four colours", () => {
  it("keeps a theme of four colours exactly as the first own themes were", () => {
    const t = theme();
    expect(ownThemeTokens({ ...t, contrast: undefined })).toEqual(ownThemeTokens({ page: t.page, card: t.card, text: t.text, accent: t.accent }));
    expect(ownThemeVars(t)).toEqual({});
    expect(ownThemeRules(t, PAGE_PLACES(t.id))).toBe("");
  });

  it("keeps any page colour at easy reading, and the text reads on it", () => {
    for (const page of ["#45c332", "#f2a03d", "#8f8f8f", "#5d8cf2", "#d45c9f", "#a0a000"]) {
      const look: OwnThemeLook = { page, card: page, text: "#222222", accent: "#5a2d82", contrast: "aa" };
      const t = ownThemeTokens(look);
      expect(t["--background"], page).toBe(page);
      expect(contrast(t["--foreground"], page), page).toBeGreaterThanOrEqual(QUIET_RATIO);
      expect(contrast(t["--muted-foreground"], page), page).toBeGreaterThanOrEqual(QUIET_RATIO);
      expect(contrast(t["--primary"], page), page).toBeGreaterThanOrEqual(QUIET_RATIO);
    }
    // At the easiest, the same orange page is lightened to carry 7:1.
    const held = ownThemeTokens({ page: "#f2a03d", card: "#ffffff", text: "#222222", accent: "#5a2d82" });
    expect(held["--background"]).not.toBe("#f2a03d");
    // A page right in the middle, where neither black nor white reaches
    // 4.5:1, moves only a little, keeping its hue.
    const middle = ownThemeTokens({ page: "#c43c8f", card: "#c43c8f", text: "#222222", accent: "#5a2d82", contrast: "aa" })["--background"];
    expect(Math.abs(hexOklch(middle)[0] - hexOklch("#c43c8f")[0])).toBeLessThan(0.03);
    expect(Math.abs(hexOklch(middle)[2] - hexOklch("#c43c8f")[2])).toBeLessThan(5);
  });

  it("follows the text for light or dark when the page could be either", () => {
    const mid = "#808080";
    expect(ownThemeMode({ page: mid, text: "#111111", contrast: "aa" })).toBe("light");
    expect(ownThemeMode({ page: mid, text: "#ffffff", contrast: "aa" })).toBe("dark");
    // At the easiest reading it's the page, as always.
    expect(ownThemeMode({ page: "#8a8a8a", text: "#ffffff" })).toBe("light");
  });

  it("keeps colours exactly as picked when asked, and says what falls short", () => {
    const look: OwnThemeLook = { page: "#808080", card: "#8a8a8a", text: "#999999", accent: "#7a7a7a", contrast: "off" };
    const t = ownThemeTokens(look);
    expect([t["--background"], t["--card"], t["--foreground"], t["--primary"]]).toEqual(["#808080", "#8a8a8a", "#999999", "#7a7a7a"]);
    const short = readingChecks(look).filter((c) => c.ratio < c.needed);
    expect(short.map((c) => c.label)).toEqual(expect.arrayContaining(["Text", "Links"]));
  });

  it("keeps every theme readable on all it brings, whatever is picked", () => {
    const random = seeded(7);
    for (let i = 0; i < 300; i++) {
      const level = i % 2 === 0 ? "aaa" : "aa";
      const look = randomLook(random, level);
      for (const check of readingChecks(look)) {
        expect(check.ratio + 0.01, `${check.label} ${JSON.stringify(look)}`).toBeGreaterThanOrEqual(check.needed);
      }
    }
  });

  it("takes colours set by hand, moved only as far as reading needs", () => {
    const look: OwnThemeLook = { ...theme(), contrast: "aa", more: { muted: "#6b5a4a", border: "#ff00ff", headings: "#9a3b2e", chart1: "#123456" } };
    const t = ownThemeTokens(look);
    expect(t["--muted-foreground"]).toBe("#6b5a4a");
    expect(t["--border"]).toBe("#ff00ff");
    expect(t["--own-heading"]).toBe("#9a3b2e");
    expect(t["--chart-1"]).toBe("#123456");
    // Quiet text too pale to read moves, keeping its hue.
    const pale = ownThemeTokens({ ...look, more: { muted: "#d8cfc4" } })["--muted-foreground"];
    expect(pale).not.toBe("#d8cfc4");
    expect(Math.abs(hexOklch(pale)[2] - hexOklch("#d8cfc4")[2])).toBeLessThan(20);
  });

  it("works out a top bar in a colour of its own, its words readable on it", () => {
    const bar = barTokens({ ...theme(), more: { bar: "#3a1d00" } })!;
    expect(bar["--background"]).toBe("#3a1d00");
    expect(contrast(bar["--foreground"], "#3a1d00")).toBeGreaterThanOrEqual(TEXT_RATIO);
    expect(contrast(bar["--muted-foreground"], "#3a1d00")).toBeGreaterThanOrEqual(QUIET_RATIO);
    expect(contrast(bar["--primary"], bar["--primary-foreground"])).toBeGreaterThanOrEqual(QUIET_RATIO);
    expect(barTokens(theme())).toBeNull();
  });

  it("writes glass, pictures, shapes and faces into the page, and nothing it can't trust", () => {
    const look: OwnThemeLook = {
      ...theme(),
      contrast: "aa",
      glass: { clarity: 50, frost: true, menus: true, bar: true, edge: 60 },
      background: { kind: "glow", colour: "#ff8800", strength: 40 },
      corners: 0,
      cards: "outlined",
      headingFont: "fraunces",
      bodyFont: "manrope",
      more: { headings: "#9a3b2e", bar: "#222222" },
    };
    const css = ownThemeCss("own-abcd1234", look);
    expect(css).toContain("--radius:0rem");
    expect(css).toContain("--page-gradient:radial-gradient(");
    expect(css).toContain("--glass:rgb(");
    expect(css).toContain("--heading-font:var(--font-fraunces)");
    expect(css).toContain(".theme-is-own-abcd1234 .surface{background-color:var(--glass)");
    expect(css).toContain("backdrop-filter:blur(14px)");
    expect(css).toContain(".theme-is-own-abcd1234 .top-bar{--background:#222222");
    expect(css).toContain(":root.theme-is-own-abcd1234:not([data-cards=\"flat\"]){--surface-shadow:");
    expect(css).toContain("outline:2px solid");
    expect(css).toContain("@layer base{.theme-is-own-abcd1234 :is(h1,h2,h3");
    expect(css).toContain('html.theme-is-own-abcd1234:not([data-body-font]){--font-sans:"Manrope"');
    expect(css).not.toMatch(/[<>]/);
    expect(ownThemeFonts([look, theme()])).toEqual(["fraunces", "manrope"]);
  });

  it("reads back only what it can trust beyond the colours", () => {
    expect(
      cleanLook({
        contrast: "aaa",
        more: { muted: "#ABCDEF", border: "red", bogus: "#000000" },
        background: { kind: "glow", colour: "#ff0000", strength: 250, direction: "middle" },
        glass: { clarity: 5, frost: "yes", edge: 500 },
        corners: 99,
        cards: "wobbly",
        headingFont: "lobster",
        bodyFont: "lobster",
      }),
    ).toEqual({
      more: { muted: "#abcdef" },
      background: { kind: "glow", colour: "#ff0000", strength: 100 },
      glass: { clarity: 10, frost: false, menus: true, bar: true, edge: 100 },
      corners: 28,
      headingFont: "lobster",
    });
    // The app's own corners are as good as none.
    expect(cleanLook({ corners: 10 })).toEqual({});
    expect(cleanThemeLook({ page: "#fff", card: "#ffffff", text: "#000000", accent: "#123456" })).toBeNull();
    const kept = parseOwnThemes([{ ...theme(), glass: { clarity: 40 }, background: { kind: "dots", colour: "#000000", strength: 12 } }])[0];
    expect(kept.glass).toEqual({ clarity: 40, frost: false, menus: true, bar: true, edge: 60 });
    expect(kept.background).toEqual({ kind: "dots", colour: "#000000", strength: 12 });
  });

  it("lists a theme with a picture behind the page on <html>", () => {
    const themes = [{ ...theme(), background: { kind: "grid" as const, colour: "#000000", strength: 10 } }, theme({ id: "own-plain001" })];
    const attr = ownThemeRefsAttribute(themes);
    expect(attr).toBe("own-abcd1234,l,#f6f1e7,b own-plain001,l,#f6f1e7");
    expect(parseOwnThemeRefsAttribute(attr)).toEqual(ownThemeRefs(themes));
    expect(parseOwnThemeRefsAttribute("own-abcd1234,l,#f6f1e7,x")).toEqual([]);
  });

  it("shares everything a theme brings, and a theme of four colours as before", () => {
    const look: OwnThemeLook & { name: string } = {
      ...theme(),
      name: "Night glass",
      contrast: "aa",
      glass: { clarity: 55, frost: true, menus: true, bar: false, edge: 70 },
      background: { kind: "gradient", colour: "#334455", strength: 80, direction: "middle" },
      corners: 18,
      cards: "floating",
      headingFont: "fraunces",
      more: { bar: "#101010", chart3: "#abcdef" },
    };
    const code = themeShareCode(look);
    expect(code).toMatch(/^MYREADS-THEME-2:[A-Za-z0-9_-]+$/);
    expect(readThemeShareCode(code)).toEqual({ ...cleanThemeLook(look), name: "Night glass" });
    expect(themeShareCode(theme())).toMatch(/^MYREADS-THEME-1:/);
    expect(readThemeShareCode("MYREADS-THEME-2:bm9wZQ")).toBeNull();
  });

  it("makes a twin of a whole theme, keeping its glass and shapes", () => {
    const look: OwnThemeLook = {
      ...theme(),
      contrast: "aa",
      glass: { clarity: 55, frost: false, menus: true, bar: true, edge: 70 },
      background: { kind: "glow", colour: "#ffb070", strength: 40 },
      corners: 4,
      cards: "outlined",
      more: { muted: "#6b5a4a", soft: "#efe6d6", border: "#cccccc" },
    };
    const twin = twinTheme(look);
    expect(ownThemeMode(twin)).toBe("dark");
    expect(twin.glass).toEqual(look.glass);
    expect(twin.corners).toBe(4);
    expect(twin.cards).toBe("outlined");
    expect(twin.contrast).toBe("aa");
    expect(twin.background?.kind).toBe("glow");
    expect(hexOklch(twin.more!.muted!)[0]).toBeGreaterThan(0.6);
    expect(hexOklch(twin.more!.soft!)[0]).toBeLessThan(0.4);
    expect(twin.more!.border).toBeUndefined();
    expect(ownThemeMode(twinTheme(twin))).toBe("light");
  });

  it("knows two themes look the same whatever their names", () => {
    const a = { ...theme(), glass: { clarity: 40, frost: false, menus: true, bar: true, edge: 60 } };
    expect(lookKey(a)).toBe(lookKey({ ...a, id: "own-other001", name: "Else" } as OwnThemeLook));
    expect(lookKey(a)).not.toBe(lookKey(theme()));
  });
});
