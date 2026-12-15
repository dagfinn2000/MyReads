#!/usr/bin/env node
/**
 * Draws public/textures/wood-grain.webp, the boards at the back of the
 * wooden bookcases ("Bookcases" in Look > Covers and books; globals.css
 * "Wooden bookcases").
 *
 * Six upright boards side by side, each its own piece of flat-sawn wood:
 * long grain lines that drift and wander down the board, bunching here and
 * there into the arch of a growth ring, over a fine streak of pores. It is
 * grey, light where the wood is plain and darker along the grain, so one
 * picture serves every wood: the bookcase multiplies it over its own
 * colour. Its top runs on into its bottom, so a tall bookcase shows no
 * seam where the picture starts again; across, the boards meet at a joint.
 *
 * Change it here, then run:
 *   node scripts/wood-grain.mjs
 *
 * Needs Playwright and its Chromium for the WebP encoder, which the app
 * itself doesn't:
 *   npm install --no-save playwright && npx playwright install chromium
 */

import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import path from "node:path";

const OUT = path.resolve(import.meta.dirname, "../public/textures/wood-grain.webp");
const BOARD = 180;
const BOARDS = 6;
const W = BOARD * BOARDS;
const H = 900;
const QUALITY = 0.8;

/** Seeded, so every run draws the same wood. */
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth noise along one line that comes back to where it started after
 *  `period`: random values at `steps` even points, eased between. */
function loop(rand, period, steps) {
  const v = Array.from({ length: steps }, () => rand() * 2 - 1);
  return (y) => {
    const t = (((y / period) % 1) + 1) % 1 * steps;
    const i = Math.floor(t);
    const f = t - i;
    const s = f * f * (3 - 2 * f);
    return v[i % steps] * (1 - s) + v[(i + 1) % steps] * s;
  };
}

const px = new Uint8ClampedArray(W * H * 4);
for (let b = 0; b < BOARDS; b++) {
  const rand = random(0x776f6f64 + b * 104729);
  // How the grain drifts across the board as it runs down it: slow, wide
  // swings and smaller wanders, and where the rings bunch into an arch.
  const drift = loop(rand, H, 3);
  const wander = loop(rand, H, 9);
  const ripple = loop(rand, H, 31);
  const archAt = rand() * H;
  const archDepth = 30 + rand() * 50;
  const spacing = 5 + rand() * 4;
  const tone = 0.9 + rand() * 0.08;
  // The pores: fine streaks down the board, each its own shade.
  const pores = Float32Array.from({ length: BOARD }, () => rand());
  const ringShade = loop(rand, 97, 13);
  for (let y = 0; y < H; y++) {
    const dy = Math.min(Math.abs(y - archAt), H - Math.abs(y - archAt));
    const arch = archDepth * Math.exp(-((dy / 140) ** 2));
    const shift = drift(y) * 40 + wander(y) * 9 + ripple(y) * 1.6;
    for (let x = 0; x < BOARD; x++) {
      const across = x - BOARD / 2;
      // The rings, curving round the heart of the arch.
      const u = across + shift + (arch * across * across) / (BOARD * BOARD) * 4;
      const ring = u / spacing;
      const f = ring - Math.floor(ring);
      // Latewood: a dark line at the end of each year's ring, sharp on
      // one side and fading into the next year on the other.
      const late = Math.pow(1 - f, 6) * (0.55 + 0.45 * ringShade(Math.floor(ring) * 7));
      let v = tone - late * 0.26 - (pores[x] < 0.18 ? 0.035 : 0) - pores[(x + y * 3) % BOARD] * 0.012;
      // The joint between boards: a dark groove with a catch of light.
      if (x === 0) v *= 0.62;
      else if (x === 1) v *= 0.85;
      else if (x === BOARD - 1) v *= 1.04;
      const o = (y * W + b * BOARD + x) * 4;
      const c = Math.max(0, Math.min(1, v)) * 255;
      px[o] = c;
      px[o + 1] = c;
      px[o + 2] = c;
      px[o + 3] = 255;
    }
  }
}

let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)("playwright"));
} catch {
  console.error("Needs Playwright: npm install --no-save playwright && npx playwright install chromium");
  process.exit(1);
}
const browser = await chromium.launch();
const page = await browser.newPage();
const webp = await page.evaluate(
  ({ pixels, W, H, QUALITY }) => {
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const bytes = Uint8ClampedArray.from(atob(pixels), (c) => c.charCodeAt(0));
    canvas.getContext("2d").putImageData(new ImageData(bytes, W, H), 0, 0);
    return canvas.toDataURL("image/webp", QUALITY).split(",")[1];
  },
  { pixels: Buffer.from(px.buffer).toString("base64"), W, H, QUALITY },
);
await browser.close();
const bytes = Buffer.from(webp, "base64");
writeFileSync(OUT, bytes);
console.log(`${path.relative(process.cwd(), OUT)}  ${Math.round(bytes.length / 1024)} KB`);
