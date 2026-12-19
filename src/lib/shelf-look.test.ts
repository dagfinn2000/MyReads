import { describe, expect, it, vi } from "vitest";
import {
  SHELF_COLOURS,
  SHELF_EMOJI,
  cleanEmoji,
  cleanShelfLook,
  shelfColour,
  shelfLookStyle,
} from "@/lib/shelf-look";
import { parseDraft, serializeDraft } from "@/lib/smart-shelf-draft";

describe("a shelf's emoji", () => {
  it("takes one emoji, of any kind", () => {
    for (const emoji of [
      "📚",
      "❤️", // with a variation selector
      "🧙🏽‍♀️", // skin tone, joined with a zero-width joiner
      "👨‍👩‍👧‍👦", // a family
      "🇳🇴", // a flag
      "🏳️‍🌈",
      "1️⃣", // a keycap
      "🏴󠁧󠁢󠁳󠁣󠁴󠁿", // a subdivision flag, with tags
    ]) {
      expect(cleanEmoji(emoji), emoji).toBe(emoji);
    }
  });

  it("drops spaces round it", () => {
    expect(cleanEmoji("  🐉 ")).toBe("🐉");
  });

  it("refuses words, two emoji, letters, digits and nothing", () => {
    for (const raw of ["", "  ", "a", "Æ", "7", "📚📚", "📚 books", "books", "🐉!", "<b>", "\u200D", null, 3, {}]) {
      expect(cleanEmoji(raw), String(raw)).toBeNull();
    }
  });

  it("counts characters the same where there's no Intl.Segmenter", async () => {
    vi.resetModules();
    const { Segmenter: _, ...rest } = Intl as typeof Intl & { Segmenter?: unknown };
    vi.stubGlobal("Intl", rest);
    try {
      const { cleanEmoji: withoutSegmenter } = await import("@/lib/shelf-look");
      for (const emoji of ["📚", "❤️", "🧙🏽‍♀️", "👨‍👩‍👧‍👦", "🇳🇴", "🏳️‍🌈", "1️⃣", "🏴󠁧󠁢󠁳󠁣󠁴󠁿"]) {
        expect(withoutSegmenter(emoji), emoji).toBe(emoji);
      }
      for (const raw of ["📚📚", "🇳🇴🇸🇪", "🐉!", "📚 b"]) expect(withoutSegmenter(raw), raw).toBeNull();
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });

  it("refuses something too long to be one", () => {
    expect(cleanEmoji("👍".repeat(20))).toBeNull();
  });

  it("offers only emoji it takes, each once", () => {
    for (const emoji of SHELF_EMOJI) expect(cleanEmoji(emoji), emoji).toBe(emoji);
    expect(new Set(SHELF_EMOJI).size).toBe(SHELF_EMOJI.length);
  });
});

describe("a shelf's colour", () => {
  it("is one of the known keys, or none", () => {
    expect(shelfColour("moss")?.name).toBe("Moss");
    expect(shelfColour("chartreuse")).toBeNull();
    expect(shelfColour("")).toBeNull();
    expect(shelfColour(null)).toBeNull();
  });

  it("has distinct keys and names, and hues on the wheel", () => {
    expect(new Set(SHELF_COLOURS.map((c) => c.key)).size).toBe(SHELF_COLOURS.length);
    expect(new Set(SHELF_COLOURS.map((c) => c.name)).size).toBe(SHELF_COLOURS.length);
    for (const c of SHELF_COLOURS) {
      expect(c.hue).toBeGreaterThanOrEqual(0);
      expect(c.hue).toBeLessThan(360);
      expect(c.chroma).toBeGreaterThan(0);
      expect(c.chroma).toBeLessThanOrEqual(0.15);
    }
  });

  it("is given to an element as a hue and a strength", () => {
    expect(shelfLookStyle("rose")).toEqual({ "--shelf-h": 12, "--shelf-c": 0.13 });
    expect(shelfLookStyle("nope")).toBeUndefined();
    expect(shelfLookStyle(null)).toBeUndefined();
  });
});

describe("a look sent in", () => {
  it("keeps what's good and makes the rest none", () => {
    expect(cleanShelfLook({ emoji: "🌿", colour: "moss" })).toEqual({ emoji: "🌿", colour: "moss" });
    expect(cleanShelfLook({ emoji: "leaf", colour: "#00ff00" })).toEqual({ emoji: null, colour: null });
    expect(cleanShelfLook({ emoji: null, colour: null })).toEqual({ emoji: null, colour: null });
  });

  it("leaves out a half that wasn't sent, so it stays as it is", () => {
    expect(cleanShelfLook({ colour: "teal" })).toEqual({ colour: "teal" });
    expect(cleanShelfLook({ emoji: "🌊" })).toEqual({ emoji: "🌊" });
    expect(cleanShelfLook(null)).toEqual({});
    expect(cleanShelfLook("📚")).toEqual({});
  });
});

describe("a new smart shelf's draft", () => {
  it("keeps the emoji and colour chosen with its name", () => {
    const value = serializeDraft({ id: null, name: "Short", emoji: "⏳", colour: "ochre" });
    expect(parseDraft(value)).toEqual({ id: null, name: "Short", emoji: "⏳", colour: "ochre" });
  });

  it("reads a draft without them, as made before", () => {
    expect(parseDraft(JSON.stringify({ id: null, name: "Short" }))).toEqual({ id: null, name: "Short" });
    expect(serializeDraft({ id: "x", name: "Short", emoji: null, colour: null })).toBe('{"id":"x","name":"Short"}');
  });
});
