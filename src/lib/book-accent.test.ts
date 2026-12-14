import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DARK_MIN, LIGHT_MIN, bookAccent, contrast, hslHex, seasonIn } from "./book-accent";
import { coverArt } from "./cover-art";

describe("bookAccent", () => {
  it("keeps a cover's hue in shades that pass with button text on them", () => {
    for (const cover of ["#d62828", "#ffd400", "#1b2a4a", "#e8d9b0", "#2a9d8f", "#7b2cbf", "#f4a261", "#3a5a40"]) {
      const accent = bookAccent(cover);
      expect(accent, cover).not.toBeNull();
      expect(contrast(accent!.light, "#ffffff"), `${cover} light`).toBeGreaterThanOrEqual(LIGHT_MIN);
      expect(contrast(accent!.dark, "#111111"), `${cover} dark`).toBeGreaterThanOrEqual(DARK_MIN);
    }
  });

  it("stays readable as a link on a cream page and on a dark grey one", () => {
    for (const cover of ["#d62828", "#ffd400", "#2a9d8f", "#7b2cbf"]) {
      const { light, dark } = bookAccent(cover)!;
      expect(contrast(light, "#f5efe0"), cover).toBeGreaterThanOrEqual(4.5);
      expect(contrast(dark, "#262626"), cover).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("keeps the colour's family: a red cover gives a red accent", () => {
    const { light } = bookAccent("#d62828")!;
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(light.slice(i, i + 2), 16));
    expect(r).toBeGreaterThan(g + 40);
    expect(r).toBeGreaterThan(b + 40);
  });

  it("has nothing to follow on a grey cover or a colour it can't read", () => {
    expect(bookAccent("#808080")).toBeNull();
    expect(bookAccent("#111111")).toBeNull();
    expect(bookAccent("#fafafa")).toBeNull();
    expect(bookAccent("")).toBeNull();
    expect(bookAccent("rgb(1,2,3)")).toBeNull();
  });

  it("follows every drawn cover, which are never grey", () => {
    for (const title of ["Dune", "Middlemarch", "The Hobbit", "Piranesi", "Beloved", "Ulysses"]) {
      const art = coverArt(title);
      expect(bookAccent(hslHex(art.hue, art.saturation, art.lightness)), title).not.toBeNull();
    }
  });
});

describe("hslHex", () => {
  it("draws HSL as hex", () => {
    expect(hslHex(0, 100, 50)).toBe("#ff0000");
    expect(hslHex(120, 100, 25)).toBe("#008000");
    expect(hslHex(240, 100, 50)).toBe("#0000ff");
    expect(hslHex(0, 0, 50)).toBe("#808080");
  });
});

describe("seasonIn", () => {
  it("goes by the month where the reader is", () => {
    // 1 March 2026 at 00:30 in Oslo is still 28 February in New York.
    const at = new Date("2026-02-28T23:30:00Z");
    expect(seasonIn(at, "Europe/Oslo")).toBe("spring");
    expect(seasonIn(at, "America/New_York")).toBe("winter");
    expect(seasonIn(new Date("2026-07-01T12:00:00Z"), "UTC")).toBe("summer");
    expect(seasonIn(new Date("2026-10-01T12:00:00Z"), "UTC")).toBe("autumn");
  });
});

describe("the season's accent in globals.css", () => {
  const css = readFileSync(path.resolve(__dirname, "../app/globals.css"), "utf8");
  const shade = (dark: boolean, season: string) =>
    css.match(new RegExp(`^html${dark ? "\\.dark" : ""}\\[data-season="${season}"\\] \\{ --accent-season: (#[0-9a-f]{6}); \\}`, "m"))?.[1];

  it("has a shade for each season in each mode, passing like a book's", () => {
    for (const season of ["spring", "summer", "autumn", "winter"]) {
      const light = shade(false, season);
      const dark = shade(true, season);
      expect(light, season).toBeDefined();
      expect(dark, season).toBeDefined();
      expect(contrast(light!, "#ffffff"), `${season} light`).toBeGreaterThanOrEqual(LIGHT_MIN);
      expect(contrast(dark!, "#111111"), `${season} dark`).toBeGreaterThanOrEqual(DARK_MIN);
    }
  });
});
