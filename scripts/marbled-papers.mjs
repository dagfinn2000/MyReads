#!/usr/bin/env node
/**
 * Marbles the papers for "Books without a cover: Marbled boards"
 * (globals.css "Marbled boards"): public/textures/marbled-<n>.webp.
 *
 * Each paper is made the way a marbler makes one, in arithmetic rather than
 * on a bath of size: drops of colour fall one after another, each pushing
 * the paint already there out of its way (so the first colours end up as
 * fine veins between the later ones), then rakes, combs and a stylus are
 * drawn through. A drop of radius r at c moves every point p outside it to
 * c + (p - c)·√(1 + r²/|p - c|²); a tine drawn along a line moves points
 * along the line by z·u^d, d being their distance from it. The picture is
 * worked out backwards: for each pixel, every stroke is undone from the
 * last to the first until the point lands inside a drop, whose colour it
 * is, or is left on the bare size. (After A. Jaffer and S. Lu, "Mathematical
 * Marbling", IEEE CG&A 2012.)
 *
 * Six palettes of traditional colours, each marbled two ways. The papers
 * are drawn larger than a cover and each cover shows a part of one, so no
 * two books look stamped from the same sheet.
 *
 * Change a recipe here, then run:
 *   node scripts/marbled-papers.mjs [n,n...]
 *
 * Needs Playwright and its Chromium for the WebP encoder, which the app
 * itself doesn't:
 *   npm install --no-save playwright && npx playwright install chromium
 */

import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import path from "node:path";

const OUT = path.resolve(import.meta.dirname, "../public/textures");
/** Pixels across and down; a cover shows about two thirds of a paper. */
const W = 432;
const H = 648;
/** Samples per pixel, each way. */
const AA = Number(process.env.MARBLE_AA ?? 2);
const QUALITY = 0.72;

/** Seeded, so every run draws the same papers. */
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

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Traditional colours: the size the drops float on, the vein colour that
 *  goes down first, and the colours after it, each with how much of it. */
const PALETTES = {
  // Victorian: crimson, Prussian blue and gold ochre.
  victorian: { size: "#efe4cc", vein: "#1b1a22", colours: [["#8c2b2b", 3], ["#203a63", 3], ["#c8a04a", 2], ["#e9dcc0", 1]] },
  // Antique: umber, ochre and olive, browned like an old ledger's boards.
  antique: { size: "#eadcbc", vein: "#2a1d12", colours: [["#6e4a2a", 3], ["#b88a3e", 3], ["#6f6a38", 2], ["#e4d3ad", 1]] },
  // Indigo and slate blue on cream.
  indigo: { size: "#e9e6dc", vein: "#101a2e", colours: [["#25345e", 3], ["#7d98b6", 3], ["#3d5a7a", 2], ["#d8d6cb", 1]] },
  // Bottle green, sage and gold.
  green: { size: "#ebe6cf", vein: "#0f1f18", colours: [["#22503e", 3], ["#8ea489", 3], ["#c2a24e", 2], ["#e2dcc0", 1]] },
  // Madder rose and plum.
  rose: { size: "#f0e2d6", vein: "#2a1220", colours: [["#8f2f47", 3], ["#d49aa2", 3], ["#5a2742", 2], ["#ead7cb", 1]] },
  // Plum, lavender and old gold.
  plum: { size: "#ece4da", vein: "#1c1226", colours: [["#4d2b58", 3], ["#a493b8", 3], ["#b8944c", 2], ["#e3d9d0", 1]] },
};

/** Each paper: a palette and a way of marbling it, in the order
 *  lib/cover-art.ts marbledPaper picks them by hue: two papers to each
 *  palette, crimson, ochre, green, indigo, plum and rose. */
const PAPERS = [
  ["victorian", "stone"],
  ["victorian", "nonpareil"],
  ["antique", "chevron"],
  ["antique", "stone"],
  ["green", "nonpareil"],
  ["green", "curl"],
  ["indigo", "stone"],
  ["indigo", "chevron"],
  ["plum", "curl"],
  ["plum", "nonpareil"],
  ["rose", "chevron"],
  ["rose", "curl"],
];

/** The bath reaches a little past the paper on every side. */
const MARGIN = 60;
const BATH = (W + 2 * MARGIN) * (H + 2 * MARGIN);

/** The strokes, in the order made. Coordinates are in pixels of the paper. */
function recipe(paletteName, pattern, rand) {
  const pal = PALETTES[paletteName];
  const ops = [];
  /** A drop, its colour a shade lighter or darker than the pot's now and
   *  then, as paint is never quite even. */
  const drop = (x, y, r, colour) => {
    const [cr, cg, cb] = rgb(colour);
    const k = 1 + (rand() - 0.5) * 0.1;
    ops.push({ kind: "drop", x, y, r2: r * r, colour: [cr * k, cg * k, cb * k] });
  };
  /** Sprinkles one colour over the bath until its drops would cover
   *  `cover` of it, drops of about radius r. */
  const sprinkle = (colour, cover, r) => {
    const n = Math.round((BATH * cover) / (Math.PI * r * r));
    for (let i = 0; i < n; i++) {
      drop(-MARGIN + rand() * (W + 2 * MARGIN), -MARGIN + rand() * (H + 2 * MARGIN), r * (0.7 + rand() * 0.6), colour);
    }
  };
  /** Stone: the vein colour first, then each colour in turn, more than
   *  covering the bath between them, so the size is all pushed out and the
   *  first colours are left as veins between the last ones. */
  const stone = (scale) => {
    sprinkle(pal.vein, 0.35, 9 * scale);
    pal.colours.forEach(([c, share], i) => sprinkle(c, 0.22 * share, (16 - i * 1.5) * scale));
  };
  /** Tines across the whole bath, `spacing` apart, at `angle`, each moving
   *  the paint `z` along itself; `sharp` is how far from a tine the pull
   *  has halved. `shift` moves the tines across by part of a spacing. */
  const comb = (angle, spacing, z, sharp, shift = rand()) => {
    ops.push({
      kind: "comb",
      mx: Math.cos(angle),
      my: Math.sin(angle),
      spacing,
      z,
      u: Math.pow(0.5, 1 / sharp),
      offset: shift * spacing,
    });
  };
  /** Gel-git: a rake drawn back and forth across, its tines between the
   *  last pass's, which pulls the stone into fine stripes. */
  const gelGit = (angle, spacing, z, passes) => {
    const shift = rand();
    for (let i = 0; i < passes; i++) comb(angle + (i % 2) * Math.PI, spacing, z, spacing / 3, shift + i / 2);
  };
  /** A stylus turned in a circle: paint near it swirls round, less so
   *  further away. */
  const curl = (x, y, turn, reach) => ops.push({ kind: "curl", x, y, turn, u: Math.pow(0.5, 1 / reach) });

  if (pattern === "stone") {
    // Turkish stone: drops alone.
    stone(0.85);
  } else if (pattern === "nonpareil") {
    // Stripes, then a fine comb drawn down through them: rows of small
    // arches.
    stone(0.6);
    gelGit(0, 18, 90, 6);
    comb(Math.PI / 2, 13, 26, 6);
  } else if (pattern === "chevron") {
    // Stripes, then a wide rake back and forth across them: zigzags.
    stone(0.75);
    gelGit(0, 22, 70, 4);
    gelGit(Math.PI / 2, 64, 46, 2);
  } else if (pattern === "curl") {
    // French curl: combed, then a stylus turned in rows of curls.
    stone(0.75);
    gelGit(Math.PI / 2, 40, 50, 2);
    comb(0, 14, 20, 4);
    const step = 120;
    for (let y = step / 2; y < H + step; y += step) {
      for (let x = (y / step) % 2 ? step / 2 : 0; x < W + step; x += step) {
        curl(x + (rand() - 0.5) * 18, y + (rand() - 0.5) * 18, 3.6 + rand() * 1.2, 22);
      }
    }
  }
  return { ops, size: rgb(pal.size) };
}

/** The colour at (x, y): every stroke undone, last first. */
function colourAt(ops, size, x, y) {
  for (let i = ops.length - 1; i >= 0; i--) {
    const op = ops[i];
    if (op.kind === "drop") {
      const dx = x - op.x;
      const dy = y - op.y;
      const d2 = dx * dx + dy * dy;
      if (d2 <= op.r2) return op.colour;
      const k = Math.sqrt(1 - op.r2 / d2);
      x = op.x + dx * k;
      y = op.y + dy * k;
    } else if (op.kind === "comb") {
      // The pull is along the tines, so it leaves a point's distance from
      // them as it was: undoing it is moving the point back.
      const across = -x * op.my + y * op.mx + op.offset;
      const m = ((across % op.spacing) + op.spacing) % op.spacing;
      const shift = op.z * Math.pow(op.u, Math.min(m, op.spacing - m));
      x -= shift * op.mx;
      y -= shift * op.my;
    } else {
      const dx = x - op.x;
      const dy = y - op.y;
      const a = -op.turn * Math.pow(op.u, Math.sqrt(dx * dx + dy * dy));
      const c = Math.cos(a);
      const s = Math.sin(a);
      x = op.x + dx * c - dy * s;
      y = op.y + dx * s + dy * c;
    }
  }
  return size;
}

function marble(index) {
  const [palette, pattern] = PAPERS[index];
  const rand = random(0x6d617262 + index * 7919);
  const { ops, size } = recipe(palette, pattern, rand);
  const px = new Uint8ClampedArray(W * H * 4);
  const grain = random(index + 1);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < AA; sy++) {
        for (let sx = 0; sx < AA; sx++) {
          const c = colourAt(ops, size, x + (sx + 0.5) / AA, y + (sy + 0.5) / AA);
          r += c[0];
          g += c[1];
          b += c[2];
        }
      }
      // The paper's own tooth: a little unevenness, pixel to pixel.
      const n = (grain() - 0.5) * 6;
      const o = (y * W + x) * 4;
      px[o] = r / (AA * AA) + n;
      px[o + 1] = g / (AA * AA) + n;
      px[o + 2] = b / (AA * AA) + n;
      px[o + 3] = 255;
    }
  }
  return px;
}

let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)("playwright"));
} catch {
  console.error("Needs Playwright: npm install --no-save playwright && npx playwright install chromium");
  process.exit(1);
}

const only = process.argv[2]?.split(",").map(Number);
const browser = await chromium.launch();
const page = await browser.newPage();
for (let i = 0; i < PAPERS.length; i++) {
  if (only && !only.includes(i + 1)) continue;
  const pixels = Buffer.from(marble(i).buffer).toString("base64");
  const webp = await page.evaluate(
    ({ pixels, W, H, QUALITY }) => {
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      const bytes = Uint8ClampedArray.from(atob(pixels), (c) => c.charCodeAt(0));
      canvas.getContext("2d").putImageData(new ImageData(bytes, W, H), 0, 0);
      return canvas.toDataURL("image/webp", QUALITY).split(",")[1];
    },
    { pixels, W, H, QUALITY },
  );
  const file = path.join(OUT, `marbled-${i + 1}.webp`);
  writeFileSync(file, Buffer.from(webp, "base64"));
  console.log(`${path.relative(process.cwd(), file)}  ${PAPERS[i].join(" ")}  ${Math.round(Buffer.from(webp, "base64").length / 1024)} KB`);
}
await browser.close();
