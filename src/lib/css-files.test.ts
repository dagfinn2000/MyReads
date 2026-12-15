import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** Files the app's own CSS names by address from public/: a font file
 *  whose name scripts/download-fonts.mjs may change, the marbled papers,
 *  theme pictures and textures. A missing one fails quietly in a browser. */
describe("files named in the CSS", () => {
  it("are all in public/", () => {
    const named = new Set<string>();
    for (const sheet of ["globals.css", "restyles.css"]) {
      const css = readFileSync(path.resolve(__dirname, "../app", sheet), "utf8");
      for (const m of css.matchAll(/url\(\s*["']?(\/(?:fonts|textures|themes|icons)\/[^"')\s]+)/g)) named.add(m[1]);
    }
    expect(named.size).toBeGreaterThan(10);
    for (const file of named) expect(existsSync(path.resolve(__dirname, "../../public", `.${file}`)), file).toBe(true);
  });
});
