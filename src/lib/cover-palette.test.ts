import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hexOklch } from "@/lib/colour";
import { coverFilePalette, coverPalette, drawnCoverColour } from "@/lib/cover-palette";

let dir = "";
const saved = process.env.COVERS_DIR;
beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "cover-palette-"));
  process.env.COVERS_DIR = dir;
  // A red cover with a cream band.
  const red = await sharp({ create: { width: 60, height: 90, channels: 3, background: "#a3122a" } })
    .composite([{ input: { create: { width: 60, height: 20, channels: 3, background: "#f2e8cf" } }, top: 35, left: 0 }])
    .png()
    .toBuffer();
  await fs.writeFile(path.join(dir, "red.png"), red);
});
afterAll(async () => {
  if (saved === undefined) delete process.env.COVERS_DIR;
  else process.env.COVERS_DIR = saved;
  await fs.rm(dir, { recursive: true, force: true });
});

describe("coverPalette", () => {
  it("reads a kept cover's main colours, most used first", async () => {
    const palette = await coverPalette("red.png");
    expect(palette.length).toBeGreaterThanOrEqual(2);
    const [L, C, h] = hexOklch(palette[0]);
    expect(C).toBeGreaterThan(0.1);
    expect(h < 40 || h > 340).toBe(true);
    expect(L).toBeLessThan(0.6);
    expect(await coverFilePalette("/api/covers/red.png")).toEqual(palette);
  });

  it("gives nothing for a missing file or a cover on another site", async () => {
    expect(await coverPalette("missing.png")).toEqual([]);
    expect(await coverFilePalette("https://covers.example/1.jpg")).toEqual([]);
  });

  it("gives a book without a cover the colour it's drawn in", () => {
    expect(drawnCoverColour("Dune")).toMatch(/^#[0-9a-f]{6}$/);
    expect(drawnCoverColour(" dune ")).toBe(drawnCoverColour("Dune"));
  });
});
