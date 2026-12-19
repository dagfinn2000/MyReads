import { describe, expect, it } from "vitest";
import { colourWords } from "@/lib/colour";
import { findThemes, themeSearchText } from "@/lib/theme-search";
import { THEMES, ownThemeDefs } from "@/lib/themes";
import { MAX_FAVOURITE_THEMES, cleanPreferencesPatch, parsePreferences } from "@/lib/preferences";

const own = { id: "own-abcd1234", name: "Harbour", page: "#f4efe6", card: "#fffaf1", text: "#2a2118", accent: "#1f5f8b" };

describe("colourWords", () => {
  it("names a colour as a reader would", () => {
    expect(colourWords("#2e7d32")).toContain("green");
    expect(colourWords("#1565c0")).toContain("blue");
    expect(colourWords("#0b1f4a")).toContain("navy");
    expect(colourWords("#c62828")).toContain("red");
    expect(colourWords("#6d1b2b")).toContain("wine");
    expect(colourWords("#f9a825")).toContain("yellow");
    expect(colourWords("#ef6c00")).toContain("orange");
    expect(colourWords("#5d4037")).toContain("brown");
    expect(colourWords("#7b1fa2")).toContain("purple");
    expect(colourWords("#f48fb1")).toContain("pink");
    expect(colourWords("#00897b")).toContain("teal");
    expect(colourWords("#ffffff")).toBe("white");
    expect(colourWords("#0a0a0a")).toBe("black");
    expect(colourWords("#808080")).toContain("grey");
    expect(colourWords("#f6efdc")).toContain("cream");
    expect(colourWords("oklch(0.5 0 0)")).toBe("");
  });
});

describe("findThemes", () => {
  it("finds a theme by its name, first when the name starts with the words", () => {
    const found = findThemes(THEMES, "drac");
    expect(found[0].id).toBe("dracula");
    expect(findThemes(THEMES, "Desktop 95").map((t) => t.id)).toContain("desktop-95");
  });

  it("finds themes by colour, kind and mode, every word counting", () => {
    const green = findThemes(THEMES, "green");
    expect(green.length).toBeGreaterThan(5);
    const darkGlass = findThemes(THEMES, "dark glass");
    expect(darkGlass.length).toBeGreaterThan(0);
    expect(darkGlass.every((t) => t.mode === "dark" && t.category === "glass")).toBe(true);
    expect(findThemes(THEMES, "light glass").every((t) => t.mode === "light")).toBe(true);
  });

  it("ignores accents and case, and words that only sit inside another word", () => {
    expect(findThemes(THEMES, "DRÁCULA")[0].id).toBe("dracula");
    // "red" starts no word of "bordered".
    for (const t of findThemes(THEMES, "red")) expect(themeSearchText(t)).toMatch(/(^|[^a-z])red/);
  });

  it("finds favourites and the reader's own themes by those words", () => {
    const all = [...ownThemeDefs([own]), ...THEMES];
    expect(findThemes(all, "your own").map((t) => t.id)).toEqual([own.id]);
    expect(findThemes(all, "favourite", ["pebble", "dracula"]).map((t) => t.id).sort()).toEqual(["dracula", "pebble"]);
    expect(findThemes(all, "favorite", ["pebble"]).map((t) => t.id)).toEqual(["pebble"]);
  });

  it("gives every theme back for an empty search, and none for nonsense", () => {
    expect(findThemes(THEMES, "  ")).toHaveLength(THEMES.length);
    expect(findThemes(THEMES, "zzqx")).toEqual([]);
  });
});

describe("favourite themes", () => {
  it("keeps themes that exist, once each, at most forty", () => {
    const ids = THEMES.map((t) => t.id);
    const prefs = parsePreferences({ favouriteThemes: ["pebble", "pebble", "no-such", 7, own.id, ...ids], ownThemes: [own] });
    expect(prefs.favouriteThemes.slice(0, 2)).toEqual(["pebble", own.id]);
    expect(prefs.favouriteThemes).toHaveLength(MAX_FAVOURITE_THEMES);
    expect(new Set(prefs.favouriteThemes).size).toBe(MAX_FAVOURITE_THEMES);
  });

  it("drops an own theme that's gone, and checks a save against the stored ones", () => {
    expect(parsePreferences({ favouriteThemes: [own.id, "pebble"] }).favouriteThemes).toEqual(["pebble"]);
    expect(cleanPreferencesPatch({ favouriteThemes: [own.id] }, { ownThemes: [own] })).toEqual({ favouriteThemes: [own.id] });
    expect(cleanPreferencesPatch({ favouriteThemes: [own.id] })).toEqual({ favouriteThemes: [] });
  });
});
