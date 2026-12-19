import { describe, expect, it } from "vitest";
import {
  LOOK_GALLERY,
  LOOK_ID,
  LOOK_KEYS,
  MAX_LOOKS,
  cleanLookName,
  lookHighlights,
  lookShareCode,
  newLookId,
  readLookShareCode,
} from "@/lib/looks";
import { DEFAULT_PREFERENCES, cleanLookPrefs, cleanPreferencesPatch, lookOf, lookPatch, parsePreferences } from "@/lib/preferences";
import { THEMES, parseThemeSetting } from "@/lib/themes";
import { isWorn } from "@/lib/wear-look";
import { ownThemeRefs } from "@/lib/own-themes";

const ownTheme = { id: "own-abcd1234", name: "Harbour", page: "#f4efe6", card: "#fffaf1", text: "#2a2118", accent: "#1f5f8b" };

describe("the gallery of looks", () => {
  it("names themes that exist and settings that are valid", () => {
    const ids = new Set(THEMES.map((t) => t.id));
    for (const look of LOOK_GALLERY) {
      const setting = parseThemeSetting(look.theme);
      expect(setting, look.id).not.toBeNull();
      const named = setting!.kind === "auto" ? [setting!.light, setting!.dark] : [setting!.id];
      for (const id of named) expect(ids.has(id), `${look.id}: ${id}`).toBe(true);
      // Every setting survives cleaning as it is: a font in a slot it
      // can't fill, or a value that's gone, would come back changed.
      expect(cleanLookPrefs(look.prefs), look.id).toEqual(look.prefs);
      for (const key of Object.keys(look.prefs)) expect(LOOK_KEYS, `${look.id}: ${key}`).toContain(key);
    }
  });

  it("gives every look its own id, name and line", () => {
    expect(new Set(LOOK_GALLERY.map((l) => l.id)).size).toBe(LOOK_GALLERY.length);
    expect(new Set(LOOK_GALLERY.map((l) => l.name)).size).toBe(LOOK_GALLERY.length);
    for (const look of LOOK_GALLERY) {
      expect(look.blurb.length).toBeGreaterThan(10);
      expect(look.blurb.length).toBeLessThan(80);
    }
  });

  it("looks unlike one another: no two share a theme or the same settings", () => {
    expect(new Set(LOOK_GALLERY.map((l) => l.theme)).size).toBe(LOOK_GALLERY.length);
    const settings = LOOK_GALLERY.map((l) => JSON.stringify(lookPatch(l.prefs)));
    expect(new Set(settings).size).toBe(LOOK_GALLERY.length);
  });

  it("says what stands out in a few words", () => {
    const antiquarian = LOOK_GALLERY.find((l) => l.id === "antiquarian")!;
    const words = lookHighlights(antiquarian.prefs);
    expect(words.length).toBeGreaterThan(0);
    expect(words.length).toBeLessThanOrEqual(4);
    expect(words).toContain("marbled covers");
    expect(lookHighlights({})).toEqual([]);
  });
});

describe("a look's settings", () => {
  it("keeps only the look's own keys, made valid", () => {
    expect(cleanLookPrefs({ accent: "teal", textSize: "huge", dateFormat: "iso", looks: [] })).toEqual({
      accent: "teal",
      textSize: "normal",
    });
    expect(cleanLookPrefs(null)).toEqual({});
    expect(cleanLookPrefs([1, 2])).toEqual({});
  });

  it("puts every other look setting back to how MyReads comes when worn", () => {
    const patch = lookPatch({ accent: "teal" });
    expect(Object.keys(patch).sort()).toEqual(LOOK_KEYS.filter((k) => k !== "ownAccent").sort());
    expect(patch.accent).toBe("teal");
    expect(patch.background).toBe(DEFAULT_PREFERENCES.background);
  });

  it("keeps the reader's own colour with a look that wears it, and leaves it alone otherwise", () => {
    const own = parsePreferences({ accent: "own", ownAccent: "#3b6ea5" });
    expect(lookOf(own)).toEqual({ accent: "own", ownAccent: "#3b6ea5" });
    expect(lookPatch(lookOf(own)).ownAccent).toBe("#3b6ea5");
    expect(lookOf(parsePreferences({ accent: "teal", ownAccent: "#3b6ea5" }))).toEqual({ accent: "teal" });
    expect(lookPatch({ accent: "teal" })).not.toHaveProperty("ownAccent");
    expect(cleanLookPrefs({ ownAccent: "nope" })).toEqual({ ownAccent: "" });
  });

  it("keeps only the look's settings that differ from how MyReads comes", () => {
    const prefs = parsePreferences({ accent: "rose", coverArt: "marbled", dateFormat: "iso" });
    expect(lookOf(prefs)).toEqual({ accent: "rose", coverArt: "marbled" });
    expect(lookPatch(lookOf(prefs))).toEqual(lookPatch({ accent: "rose", coverArt: "marbled" }));
    for (const look of LOOK_GALLERY) expect(lookOf(lookPatch(look.prefs)), look.id).toEqual(look.prefs);
  });

  it("knows when a look is worn", () => {
    const look = { theme: "pebble", prefs: { accent: "sky" as const } };
    const prefs = { ...DEFAULT_PREFERENCES, accent: "sky" as const };
    expect(isWorn(look, prefs, "pebble")).toBe(true);
    expect(isWorn(look, prefs, "light")).toBe(false);
    expect(isWorn(look, { ...prefs, coverArt: "marbled" }, "pebble")).toBe(false);
    // A look that lost its theme is worn whatever the theme.
    expect(isWorn({ ...look, theme: "" }, prefs, "light")).toBe(true);
  });
});

describe("saved looks", () => {
  it("are checked on the way in: ids, names, themes, at most twenty", () => {
    const many = Array.from({ length: MAX_LOOKS + 5 }, (_, i) => ({
      id: `look-${String(i).padStart(8, "0")}`,
      name: `Look ${i}`,
      theme: "pebble",
      prefs: { accent: "teal" },
    }));
    const prefs = parsePreferences({
      looks: [
        { id: "nope", name: "Bad id", theme: "light", prefs: {} },
        { id: "look-aaaaaaaa", name: "  ", theme: "no-such-theme", prefs: { accent: "teal", dateFormat: "iso" } },
        { id: "look-aaaaaaaa", name: "Twice", theme: "light", prefs: {} },
        ...many,
      ],
    });
    expect(prefs.looks).toHaveLength(MAX_LOOKS);
    expect(prefs.looks[0]).toEqual({ id: "look-aaaaaaaa", name: "My look", theme: "", prefs: { accent: "teal" } });
    expect(prefs.looks[1].theme).toBe("pebble");
  });

  it("keep a theme of the reader's own while it's there, and lose only the theme when it goes", () => {
    const look = { id: "look-bbbbbbbb", name: "Harbour days", theme: ownTheme.id, prefs: { accent: "theme" } };
    expect(parsePreferences({ ownThemes: [ownTheme], looks: [look] }).looks[0].theme).toBe(ownTheme.id);
    expect(parsePreferences({ looks: [look] }).looks[0]).toEqual({ ...look, theme: "" });
    // A patch is checked against the own themes already saved.
    expect(cleanPreferencesPatch({ looks: [look] }, { ownThemes: [ownTheme] }).looks?.[0].theme).toBe(ownTheme.id);
    expect(cleanPreferencesPatch({ looks: [look] }).looks?.[0].theme).toBe("");
  });

  it("get fresh ids and tidy names", () => {
    expect(newLookId()).toMatch(LOOK_ID);
    expect(newLookId()).not.toBe(newLookId());
    expect(cleanLookName("  Sunday   mornings ")).toBe("Sunday mornings");
    expect(cleanLookName("x".repeat(60))).toHaveLength(40);
    expect(cleanLookName(5)).toBe("My look");
  });
});

describe("sharing a look", () => {
  it("round-trips a look and the own themes it wears", () => {
    const shared = { name: "Harbour days", theme: `auto:${ownTheme.id}:dark`, prefs: { accent: "teal" }, ownThemes: [ownTheme] };
    const code = lookShareCode(shared);
    expect(code.startsWith("MYREADS-LOOK-1:")).toBe(true);
    expect(readLookShareCode(code)).toEqual(shared);
    // Pasted with spaces and line breaks from a message.
    expect(readLookShareCode(`Try this: ${code.slice(0, 20)}\n ${code.slice(20)}`)).toEqual(shared);
  });

  it("is a theme the reader can wear once the own theme joins theirs", () => {
    const read = readLookShareCode(
      lookShareCode({ name: "N", theme: ownTheme.id, prefs: {}, ownThemes: [ownTheme] }),
    )!;
    expect(parseThemeSetting(read.theme)).toBeNull();
    expect(parseThemeSetting(read.theme, ownThemeRefs([ownTheme]))).toEqual({ kind: "fixed", id: ownTheme.id });
  });

  it("refuses what isn't a look's code", () => {
    expect(readLookShareCode("hello")).toBeNull();
    expect(readLookShareCode("MYREADS-LOOK-1:!!!")).toBeNull();
    expect(readLookShareCode("MYREADS-LOOK-1:" + btoa(JSON.stringify({ theme: 3, prefs: {} })))).toBeNull();
    expect(readLookShareCode("MYREADS-LOOK-1:" + btoa(JSON.stringify({ theme: "light", prefs: [] })))).toBeNull();
  });

  it("carries at most two own themes and a sane name", () => {
    const many = Array.from({ length: 5 }, (_, i) => ({ ...ownTheme, id: `own-0000000${i}` }));
    const read = readLookShareCode(lookShareCode({ name: "   ", theme: "light", prefs: {}, ownThemes: many }))!;
    expect(read.ownThemes).toHaveLength(2);
    expect(read.name).toBe("My look");
  });
});
