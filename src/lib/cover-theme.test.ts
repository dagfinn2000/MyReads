import { describe, expect, it } from "vitest";
import { contrast, over } from "@/lib/colour";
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
      expect([...found.keys()].filter((s) => !s.includes(".theme-is-gnome"))).toHaveLength(2);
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

  it("stands down under the restyles that paint their own surfaces", () => {
    const [light, dark] = [...blocks(coverColoursCss(["#8b1e3f"])).keys()];
    for (const s of [light, dark]) {
      for (const id of ["desktop-95", "card-catalogue", "terminal", "terminal-light", "crt-amber"]) {
        expect(s).toContain(`:not(.theme-is-${id})`);
      }
      expect(s).not.toContain("gnome");
    }
  });

  it("keeps the red readable on Gnome's tinted buttons", () => {
    for (const palette of [["#5a3a32", "#c9a66b"], ["#8b1e3f"], ["#f4d35e"], ["#1d4ed8"], ["#e11d48", "#fecdd3"]]) {
      const found = blocks(coverColoursCss(palette));
      const [light] = [...found.values()];
      const gnome = [...found.entries()].find(([s]) => s.includes(".theme-is-gnome"));
      if (gnome) expect(gnome[0]).toContain(":not(.dark)");
      const red = gnome?.[1]["--destructive"] ?? light["--destructive"];
      expect(contrast(red, over(light["--background"], "#c30000", 0.14))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(red, light["--card"])).toBeGreaterThanOrEqual(4.5);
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
