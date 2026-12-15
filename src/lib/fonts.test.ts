import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  FONTS,
  FONT_SLOTS,
  HEADING_ONLY_KINDS,
  fontFamily,
  fontStyle,
  fontsFor,
  longTextIsSerif,
  pickFont,
} from "@/lib/fonts";
import FILES from "@/lib/font-files.json";
import { pickedFontFiles } from "@/lib/font-files";

const app = (file: string) => readFileSync(join(__dirname, "..", "app", file), "utf8");
const PUBLIC = join(__dirname, "..", "..", "public");
const files: Record<string, { css: string; preload: string; licence: string }> = FILES;

describe("fonts", () => {
  it("gives every face its own id", () => {
    expect(new Set(FONTS.map((f) => f.id)).size).toBe(FONTS.length);
    expect(FONTS.some((f) => f.id === "theme")).toBe(false);
  });

  it("only names CSS variables that next/font defines", () => {
    const defined = new Set(
      [...(app("layout.tsx") + app("fonts.ts")).matchAll(/variable: "(--font-[a-z0-9-]+)"/g)].map((m) => m[1]),
    );
    for (const font of FONTS) {
      for (const [, name] of font.face.matchAll(/var\((--font-[a-z0-9-]+)\)/g)) {
        expect(defined, `${font.id} uses ${name}`).toContain(name);
      }
    }
  });

  it("puts every face of app/fonts.ts on <html>", () => {
    const fonts = app("fonts.ts");
    const declared = [...fonts.matchAll(/^const (\w+) = \w+\(\{/gm)].map((m) => m[1]);
    const listed = fonts.slice(fonts.indexOf("PICKABLE_FONT_VARIABLES"));
    for (const name of declared) expect(listed, name).toContain(`  ${name},`);
    expect(app("layout.tsx")).toContain("PICKABLE_FONT_VARIABLES,");
  });

  it("offers script, display and fun faces for headings only", () => {
    expect(fontsFor("heading").length).toBe(FONTS.length);
    for (const kind of HEADING_ONLY_KINDS) {
      expect(fontsFor("body").some((f) => f.kind === kind)).toBe(false);
      expect(fontsFor("long").some((f) => f.kind === kind)).toBe(false);
    }
    expect(fontsFor("heading").length).toBeGreaterThan(150);
    for (const slot of FONT_SLOTS) expect(fontsFor(slot).length).toBeGreaterThan(90);
  });

  it("has the files, rules and licence of every face that comes in public/fonts", () => {
    const shipped = FONTS.filter((f) => f.google);
    expect(Object.keys(files).sort()).toEqual(shipped.map((f) => f.id).sort());
    const all = readFileSync(join(PUBLIC, "fonts", "all.css"), "utf8");
    for (const font of shipped) {
      const { css, preload, licence } = files[font.id];
      expect(font.face, font.id).toBe(`"${font.google}"`);
      expect(all, font.id).toContain(css);
      expect(preload, font.id).toMatch(new RegExp(`^/fonts/${font.id}/latin-normal-[^/]+\\.woff2$`));
      expect(licence, font.id).toMatch(/^(OFL-1\.1|Apache-2\.0|UFL-1\.0)$/);
      const dir = join(PUBLIC, "fonts", font.id);
      expect(readdirSync(dir).some((f) => /^(OFL|LICENSE|UFL)\.txt$/.test(f)), `${font.id} licence`).toBe(true);
      const rules = css.split("\n");
      for (const rule of rules) {
        expect(rule, font.id).toMatch(new RegExp(`^@font-face\\{font-family:"${font.google}";`));
        const url = rule.match(/url\((\/fonts\/[^)]+)\)/)?.[1];
        expect(url && existsSync(join(PUBLIC, url)), `${font.id}: ${url}`).toBe(true);
        expect(rule).toContain("font-display:swap");
      }
      // Latin, and its extended letters where the face has them.
      expect(rules.some((r) => r.includes("/latin-normal-"))).toBe(true);
      if (font.italic) expect(rules.some((r) => r.includes("-italic-")), `${font.id} italic`).toBe(true);
    }
  });

  it("never names a face in public/fonts as next/font does", () => {
    const loaded = new Set(
      [...(app("layout.tsx") + app("fonts.ts")).matchAll(/^const \w+ = (\w+)\(\{/gm)].map((m) => m[1].replace(/_/g, " ")),
    );
    expect(loaded.size).toBeGreaterThan(20);
    for (const font of FONTS) if (font.google) expect(loaded.has(font.google), font.google).toBe(false);
  });

  it("puts the picked faces' rules in the page, each once", () => {
    expect(pickedFontFiles({ bodyFont: "theme", headingFont: "inter", longTextFont: "device-serif" })).toEqual({
      css: "",
      preloads: [],
    });
    const { css, preloads } = pickedFontFiles({ bodyFont: "lato", headingFont: "lobster", longTextFont: "lato" });
    expect(css).toBe(`${files.lato.css}\n${files.lobster.css}`);
    expect(preloads).toEqual([files.lato.preload, files.lobster.preload]);
  });

  it("lets a heading face with one weight be bold as drawn", () => {
    // Lobster has one weight: every weight is that one, so a bold heading
    // isn't thickened. Lora is variable, with weights of its own.
    expect(files.lobster.css).toContain("font-weight:100 900");
    expect(files.lora.css).toContain("font-weight:400 700");
    expect(files["special-elite"].css).toContain("font-weight:400;");
  });

  it("reads stored picks, old ones too", () => {
    expect(pickFont("heading", "serif")).toBe("literata");
    expect(pickFont("heading", "rounded")).toBe("nunito");
    expect(pickFont("heading", "sans")).toBe("theme");
    expect(pickFont("long", "serif")).toBe("device-serif");
    expect(pickFont("long", "sans")).toBe("theme");
    // "serif" was never a body choice.
    expect(pickFont("body", "serif")).toBe("theme");
    expect(pickFont("body", "lora")).toBe("lora");
    expect(pickFont("body", "caveat")).toBe("theme");
    expect(pickFont("long", "caveat")).toBe("caveat");
    expect(pickFont("heading", 3)).toBe("theme");
    expect(pickFont("heading", "url(x)")).toBe("theme");
  });

  it("sets a custom property only for the slots picked", () => {
    expect(fontStyle({ bodyFont: "theme", headingFont: "theme", longTextFont: "theme" })).toEqual({});
    expect(fontStyle({ bodyFont: "lexend", headingFont: "cinzel", longTextFont: "theme" })).toEqual({
      "--body-face": '"Lexend", ui-sans-serif, system-ui, sans-serif',
      "--heading-face": "var(--font-cinzel), ui-serif, Georgia, serif",
    });
    expect(fontFamily(FONTS.find((f) => f.id === "device-serif")!)).toMatch(/^ui-serif, "Iowan Old Style"/);
  });

  it("knows when long text is set in a serif, picked for it or for everything", () => {
    expect(longTextIsSerif({ bodyFont: "theme", longTextFont: "theme" })).toBe(false);
    expect(longTextIsSerif({ bodyFont: "theme", longTextFont: "lora" })).toBe(true);
    expect(longTextIsSerif({ bodyFont: "lora", longTextFont: "theme" })).toBe(true);
    expect(longTextIsSerif({ bodyFont: "lora", longTextFont: "inter" })).toBe(false);
    expect(longTextIsSerif({ bodyFont: "theme", longTextFont: "bitter" })).toBe(true);
  });
});
