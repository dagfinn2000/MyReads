import { describe, expect, it } from "vitest";
import { contrast } from "@/lib/colour";
import { coverColoursCss } from "@/lib/cover-theme";

/** The tokens of each block, by its selector. */
function blocks(css: string): Map<string, Record<string, string>> {
  return new Map(
    [...css.matchAll(/([^{}\n]+)\{([^}]*)\}/g)].map((m) => [
      m[1],
      Object.fromEntries(m[2].split(";").map((d) => d.split(":") as [string, string])),
    ]),
  );
}

describe("coverColoursCss", () => {
  it("makes a light and a dark page from a cover's colours, every token readable", () => {
    for (const palette of [["#8b1e3f", "#f3e9d2", "#1d3557"], ["#f4d35e"], ["#222222", "#eeeeee"], ["#0b6e4f", "#ff6b35"]]) {
      const found = blocks(coverColoursCss(palette));
      expect(found.size).toBe(2);
      const [light, dark] = [...found.values()];
      for (const t of [light, dark]) {
        expect(contrast(t["--foreground"], t["--background"])).toBeGreaterThanOrEqual(7);
        expect(contrast(t["--foreground"], t["--card"])).toBeGreaterThanOrEqual(7);
        expect(contrast(t["--muted-foreground"], t["--card"])).toBeGreaterThanOrEqual(4.5);
        expect(contrast(t["--primary"], t["--card"])).toBeGreaterThanOrEqual(4.5);
        expect(contrast(t["--primary-foreground"], t["--primary"])).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(light["--background"], "#ffffff")).toBeLessThan(1.3);
      expect(contrast(dark["--background"], "#000000")).toBeLessThan(2);
    }
  });

  it("wears the light page in light themes and the dark one in dark, standing down for a try-on or a pick", () => {
    const [light, dark] = [...blocks(coverColoursCss(["#8b1e3f"])).keys()];
    expect(light).toContain(":not(.dark)");
    expect(dark).toMatch(/\.dark$/);
    for (const s of [light, dark]) {
      expect(s).toContain(":not([data-theme-preview])");
      expect(s).toContain(':not([data-cover-colours="off"])');
    }
  });

  it("keeps the cover's hue in the page", () => {
    const [light] = [...blocks(coverColoursCss(["#1d4ed8"])).values()];
    const [r, , b] = [1, 3, 5].map((i) => parseInt(light["--background"].slice(i, i + 2), 16));
    expect(b).toBeGreaterThan(r);
  });

  it("makes nothing from nothing, or from anything that isn't a colour code", () => {
    expect(coverColoursCss([])).toBe("");
    expect(coverColoursCss(["red}html{color:red"])).toBe("");
  });
});
