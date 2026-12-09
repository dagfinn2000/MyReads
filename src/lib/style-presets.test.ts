import { describe, expect, it } from "vitest";
import { DEFAULT_PREFERENCES, cleanPreferencesPatch, type Preferences } from "@/lib/preferences";
import {
  GAUGE_STEPS,
  STYLE_KEYS,
  STYLE_PRESETS,
  STYLE_VALUES,
  currentStyle,
  nearestStyle,
  styleGauges,
  stylePatch,
  undoPatch,
  type StylePreset,
} from "@/lib/style-presets";

function picked(from: Preferences, style: StylePreset): Preferences {
  return { ...from, ...stylePatch(from, style) };
}

describe("styles", () => {
  it("knows MyReads as it comes as Standard", () => {
    expect(currentStyle(DEFAULT_PREFERENCES)).toBe("standard");
    expect(stylePatch(DEFAULT_PREFERENCES, "standard")).toEqual({});
  });

  it("ends up on the style picked, from any other, and a second pick changes nothing", () => {
    for (const from of STYLE_PRESETS) {
      const start = picked(DEFAULT_PREFERENCES, from);
      for (const style of STYLE_PRESETS) {
        const after = picked(start, style);
        expect(currentStyle(after), `${from} -> ${style}`).toBe(style);
        expect(stylePatch(after, style)).toEqual({});
      }
    }
  });

  it("tells every style apart", () => {
    for (const style of STYLE_PRESETS) {
      const after = picked(DEFAULT_PREFERENCES, style);
      const fitting = STYLE_PRESETS.filter((s) => Object.keys(stylePatch(after, s)).length === 0);
      expect(fitting).toEqual([style]);
    }
  });

  it("only sets the settings it's about, to values the account can keep", () => {
    for (const style of STYLE_PRESETS) {
      for (const from of [DEFAULT_PREFERENCES, picked(DEFAULT_PREFERENCES, "simple")]) {
        const patch = stylePatch(from, style);
        for (const key of Object.keys(patch)) expect(STYLE_KEYS).toContain(key);
        expect(cleanPreferencesPatch(patch)).toEqual(patch);
      }
      for (const key of Object.keys(STYLE_VALUES[style])) expect(STYLE_KEYS).toContain(key);
    }
  });

  it("leaves the theme, colours, background, fonts and sizes alone", () => {
    const own: Preferences = {
      ...DEFAULT_PREFERENCES,
      accent: "teal",
      background: "rain",
      cardStyle: "frosted",
      corners: "square",
      spacing: "compact",
      textSize: "larger",
      bodyFont: "theme",
      motion: "off",
      soundVolume: "loud",
      mutedSounds: ["rated"],
    };
    for (const style of STYLE_PRESETS) {
      const after = picked(own, style);
      for (const key of [
        "accent",
        "background",
        "cardStyle",
        "corners",
        "spacing",
        "textSize",
        "bodyFont",
        "motion",
        "soundVolume",
        "mutedSounds",
        "partThemes",
      ] as const) {
        expect(after[key], `${style} ${key}`).toEqual(own[key]);
      }
    }
  });

  it("keeps a choice that already fits: the ribbon's colour, the celebration", () => {
    const own: Preferences = { ...DEFAULT_PREFERENCES, progressRibbon: "navy", celebration: "petals" };
    expect(currentStyle(own)).toBe("standard");
    expect(stylePatch(own, "calm")).not.toHaveProperty("progressRibbon");
    expect(stylePatch(own, "calm")).not.toHaveProperty("celebration");
    expect(stylePatch(own, "everything")).not.toHaveProperty("progressRibbon");
    expect(stylePatch(own, "simple").progressRibbon).toBe("bar");
    // From no ribbon at all, a style with ribbons hangs the first colour.
    expect(stylePatch({ ...own, progressRibbon: "bar" }, "calm").progressRibbon).toBe("crimson");
  });

  it("puts everything back on Undo", () => {
    const start = picked(DEFAULT_PREFERENCES, "cosy");
    const patch = stylePatch(start, "simple");
    const undo = undoPatch(start, patch);
    expect(Object.keys(undo).sort()).toEqual(Object.keys(patch).sort());
    expect({ ...start, ...patch, ...undo }).toEqual(start);
  });

  it("says which style a mix of your own is nearest", () => {
    expect(currentStyle({ ...DEFAULT_PREFERENCES, coverTilt: "off" })).toBeNull();
    expect(nearestStyle({ ...DEFAULT_PREFERENCES, coverTilt: "off" })).toEqual({ style: "standard", away: 1 });
    // A tie goes to the quieter style.
    expect(nearestStyle({ ...DEFAULT_PREFERENCES, sounds: "on" })).toEqual({ style: "standard", away: 1 });
    expect(nearestStyle(picked(DEFAULT_PREFERENCES, "calm"))).toEqual({ style: "calm", away: 0 });
  });

  it("fills a card's gauges no further than the style goes", () => {
    expect(styleGauges("simple")).toEqual({ touches: 0, motion: 0, sound: 0 });
    expect(styleGauges("everything")).toEqual({
      touches: GAUGE_STEPS,
      motion: GAUGE_STEPS,
      sound: GAUGE_STEPS,
    });
    for (const style of STYLE_PRESETS) {
      const g = styleGauges(style);
      expect(g.sound > 0).toBe(STYLE_VALUES[style].sounds === "on");
      expect(g.touches).toBeLessThanOrEqual(GAUGE_STEPS);
      expect(g.motion).toBeLessThanOrEqual(GAUGE_STEPS);
    }
    expect(styleGauges("calm").motion).toBeLessThan(styleGauges("standard").motion);
    expect(styleGauges("cosy").touches).toBeGreaterThan(styleGauges("standard").touches);
  });
});
