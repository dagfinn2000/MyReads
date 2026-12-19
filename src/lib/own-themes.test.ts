import { describe, expect, it } from "vitest";
import { contrast, hexOklch } from "./colour";
import {
  DRAFT_THEME_ID,
  MAX_OWN_THEMES,
  OWN_THEME_ID,
  QUIET_RATIO,
  TEXT_RATIO,
  adjustedColours,
  cleanThemeName,
  colourSuggestions,
  coloursFromPalette,
  newOwnThemeId,
  ownThemeMode,
  ownThemeRefs,
  ownThemeRefsAttribute,
  ownThemeTokens,
  ownThemesCss,
  parseOwnThemeRefsAttribute,
  parseOwnThemes,
  randomTheme,
  readThemeShareCode,
  themeShareCode,
  twinColours,
  twinName,
  type OwnTheme,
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
