#!/usr/bin/env node
// Draws the pictures of four of the themes added on 2026-12-05 into
// public/themes:
//
//   herbarium.svg    a pressed fern and a sprig of flowers, mounted with
//                    strips of gummed linen, for a bottom left corner
//   observatory.svg  a corner of a star finder's brass dial, its hours and
//                    degrees engraved round it
//   speakeasy.svg    bottles on a back bar, lit from behind, for the foot
//                    of the window
//   next-dock.svg    four tiles of a 1990s workstation's dock
//
// No SVG filters (see the Golden Gate picture: the browser runs them again
// on every repaint); soft light is gradients. Anything scattered is placed
// by a seeded generator, so the pictures come out the same each run, and
// every number is rounded so the files stay small. Every outline is drawn
// on its own, so overlapping shapes never cut holes in each other.
//
//   node scripts/new-look-pictures.mjs
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public/themes");

/** A small seeded generator (mulberry32), so a picture is the same each run. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const r1 = (n) => Math.round(n * 10) / 10;
const svg = (w, h, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>\n`;
const write = (name, text) => {
  writeFileSync(path.join(OUT, name), text);
  console.log(`${name}: ${text.length} bytes`);
};
const rad = (deg) => (deg * Math.PI) / 180;

// ── Herbarium ───────────────────────────────────────────────────────────────
// A fern frond rising from the corner and leaning right, its leaflets in
// pairs that shorten towards the tip, and beside it a sprig of small
// flowers on a thinner stem. Both are pressed flat and faded, as a
// specimen kept for a hundred years would be: greens gone to olive, the
// flowers to a dusty violet. Three strips of gummed linen hold the stems
// down. The picture is drawn for a light page, with enough ink to be seen.
{
  const W = 600;
  const H = 760;
  const rnd = seeded(51);
  /** A point and the direction along a quadratic curve at t. */
  const quad = (p0, p1, p2, t) => {
    const u = 1 - t;
    const x = u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0];
    const y = u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1];
    const dx = 2 * u * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0]);
    const dy = 2 * u * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]);
    return [x, y, Math.atan2(dy, dx)];
  };
  /** A slender leaf from (x, y) pointing at angle a, with a few soft
   *  teeth along both edges, as a fern's pinna has. */
  const pinna = (x, y, a, len, wid, fill, lobes = 11) => {
    const pts = [];
    const n = lobes;
    const shape = (t) => wid * Math.sin(Math.PI * (0.12 + 0.88 * Math.min(1, t * 1.08)));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push([t * len, -shape(t) * (i % 2 ? 1.2 : 0.55)]);
    }
    for (let i = n; i >= 0; i--) {
      const t = i / n;
      pts.push([t * len, shape(t) * (i % 2 ? 0.55 : 1.2)]);
    }
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const abs = pts.map(([px, py]) => [x + px * ca - py * sa, y + px * sa + py * ca]);
    let d = `M${r1(abs[0][0])} ${r1(abs[0][1])}`;
    for (let i = 1; i < abs.length; i++) {
      const [px, py] = abs[i - 1];
      const [qx, qy] = abs[i];
      d += `Q${r1(px + (qx - px) * 0.5 + (rnd() - 0.5) * 1.2)} ${r1(py + (qy - py) * 0.5 + (rnd() - 0.5) * 1.2)} ${r1(qx)} ${r1(qy)}`;
    }
    const vein = `M${r1(x)} ${r1(y)}L${r1(x + len * 0.9 * ca)} ${r1(y + len * 0.9 * sa)}`;
    return `<path d="${d}Z" fill="${fill}"/><path d="${vein}" stroke="#5d5a37" stroke-opacity="0.45" stroke-width="0.8" fill="none"/>`;
  };

  // The fern.
  const f0 = [96, 752];
  const f1 = [150, 420];
  const f2 = [372, 96];
  let fern = `<path d="M${f0[0]} ${f0[1]}Q${f1[0]} ${f1[1]} ${f2[0]} ${f2[1]}" stroke="#6b6138" stroke-width="3.2" fill="none" stroke-linecap="round"/>`;
  const leaflets = 22;
  for (let i = 1; i <= leaflets; i++) {
    const t = 0.12 + (i / (leaflets + 1)) * 0.86;
    const [x, y, dir] = quad(f0, f1, f2, t);
    const len = 112 * Math.sin(Math.PI * (0.2 + 0.8 * (1 - t) ** 0.85)) * (0.92 + rnd() * 0.12) + 8;
    const wid = 4.5 + len * 0.06;
    const tone = ["#7d8a55", "#748250", "#86915c", "#6f7c4a"][i % 4];
    for (const side of [-1, 1]) {
      const a = dir + side * (rad(74) - t * rad(26)) + (rnd() - 0.5) * 0.08;
      fern += pinna(x + Math.cos(dir) * side * 3, y + Math.sin(dir) * side * 3, a, len * (side < 0 ? 1 : 0.94), wid, tone);
    }
  }
  // Its tip, a last small leaflet straight on.
  fern += pinna(f2[0] - 6, f2[1] + 8, rad(-56), 26, 5, "#86915c", 5);

  // The flowers: a thin stem with alternate leaves and four flowers at the
  // top, five petals each round a yellow eye.
  const s0 = [236, 756];
  const s1 = [300, 520];
  const s2 = [488, 296];
  let sprig = `<path d="M${s0[0]} ${s0[1]}Q${s1[0]} ${s1[1]} ${s2[0]} ${s2[1]}" stroke="#706642" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
  for (const [t, side, len] of [
    [0.2, 1, 64],
    [0.34, -1, 70],
    [0.48, 1, 58],
    [0.6, -1, 50],
    [0.72, 1, 40],
  ]) {
    const [x, y, dir] = quad(s0, s1, s2, t);
    sprig += pinna(x, y, dir + side * rad(48), len, 9, t < 0.4 ? "#7a8350" : "#828b58", 3);
  }
  const flower = (cx, cy, r, turn) => {
    let out = "";
    for (let k = 0; k < 5; k++) {
      const a = turn + (k * 2 * Math.PI) / 5;
      const px = cx + Math.cos(a) * r * 0.62;
      const py = cy + Math.sin(a) * r * 0.62;
      out += `<ellipse cx="${r1(px)}" cy="${r1(py)}" rx="${r1(r * 0.62)}" ry="${r1(r * 0.42)}" transform="rotate(${r1((a * 180) / Math.PI)} ${r1(px)} ${r1(py)})" fill="${k % 2 ? "#8a7aa6" : "#7f6f9c"}"/>`;
    }
    return out + `<circle cx="${r1(cx)}" cy="${r1(cy)}" r="${r1(r * 0.3)}" fill="#c4a248"/>`;
  };
  // Short stalks from the top of the stem to each flower.
  const top = quad(s0, s1, s2, 0.86);
  for (const [fx, fy, r, turn] of [
    [s2[0] + 6, s2[1] - 14, 20, 0.3],
    [s2[0] - 44, s2[1] - 30, 17, 1.1],
    [s2[0] + 40, s2[1] + 30, 16, 0.7],
    [s2[0] - 18, s2[1] + 44, 14, 1.6],
  ]) {
    sprig += `<path d="M${r1(top[0])} ${r1(top[1])}Q${r1((top[0] + fx) / 2 + 6)} ${r1((top[1] + fy) / 2)} ${r1(fx)} ${r1(fy)}" stroke="#706642" stroke-width="1.6" fill="none"/>`;
    sprig += flower(fx, fy, r, turn);
  }
  // A bud.
  sprig += `<ellipse cx="${s2[0] + 30}" cy="${s2[1] - 52}" rx="6" ry="10" transform="rotate(30 ${s2[0] + 30} ${s2[1] - 52})" fill="#8a7aa6"/><path d="M${s2[0] + 4} ${s2[1] - 14}Q${s2[0] + 18} ${s2[1] - 36} ${s2[0] + 26} ${s2[1] - 44}" stroke="#706642" stroke-width="1.4" fill="none"/>`;

  // Strips of gummed linen across the stems, each with a faint shadow.
  const strip = (cx, cy, w, h, turn) =>
    `<g transform="rotate(${turn} ${cx} ${cy})"><rect x="${cx - w / 2 + 1}" y="${cy - h / 2 + 1.5}" width="${w}" height="${h}" fill="#3a3320" fill-opacity="0.12"/><rect x="${cx - w / 2}" y="${cy - h / 2}" width="${w}" height="${h}" fill="#fbfaf3" stroke="#d6d0bd" stroke-width="0.8"/></g>`;
  const [ax, ay] = quad(f0, f1, f2, 0.1);
  const [bx, by] = quad(f0, f1, f2, 0.52);
  const [cx_, cy_] = quad(s0, s1, s2, 0.4);
  const strips = strip(r1(ax), r1(ay), 46, 13, -8) + strip(r1(bx), r1(by), 40, 12, 24) + strip(r1(cx_), r1(cy_), 40, 12, -16);

  write("herbarium.svg", svg(W, H, `<g stroke-linejoin="round">${fern}${sprig}</g>${strips}`));
}

// ── Observatory ─────────────────────────────────────────────────────────────
// A quarter of a star finder's dial, its centre in the bottom left corner:
// an outer rim of brass with the degrees engraved round it (a tick for each,
// longer every five and ten), a ring of hours in Roman numerals, and inside
// them the dark disc of the sky with a few faint stars. The brass is drawn
// dim, as a lamp low in the room would light it.
{
  const S = 640;
  const cx = 0;
  const cy = S;
  const at = (r, deg) => [cx + r * Math.sin(rad(deg)), cy - r * Math.cos(rad(deg))];
  const arcBand = (r0, rOut, fill) => {
    const [a0x, a0y] = at(rOut, -2);
    const [a1x, a1y] = at(rOut, 92);
    const [b1x, b1y] = at(r0, 92);
    const [b0x, b0y] = at(r0, -2);
    return `<path d="M${r1(a0x)} ${r1(a0y)}A${rOut} ${rOut} 0 0 1 ${r1(a1x)} ${r1(a1y)}L${r1(b1x)} ${r1(b1y)}A${r0} ${r0} 0 0 0 ${r1(b0x)} ${r1(b0y)}Z" fill="${fill}"/>`;
  };
  const circle = (r, stroke, w, extra = "") =>
    `<path d="M${r1(at(r, -2)[0])} ${r1(at(r, -2)[1])}A${r} ${r} 0 0 1 ${r1(at(r, 92)[0])} ${r1(at(r, 92)[1])}" stroke="${stroke}" stroke-width="${w}" fill="none"${extra}/>`;
  const defs = `<defs><radialGradient id="brass" cx="0" cy="${S}" r="${S}" gradientUnits="userSpaceOnUse"><stop offset="0.6" stop-color="#7a5c2c"/><stop offset="0.8" stop-color="#b8924e"/><stop offset="0.9" stop-color="#cfae6a"/><stop offset="1" stop-color="#8f6d36"/></radialGradient><linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1"><stop offset="0.3" stop-color="#f4dca0" stop-opacity="0.22"/><stop offset="0.55" stop-color="#f4dca0" stop-opacity="0"/></linearGradient></defs>`;
  let body = "";
  // The brass: the rim (degrees) and the hours ring, a groove between.
  body += arcBand(472, 610, "url(#brass)");
  body += arcBand(472, 610, "url(#sheen)");
  body += circle(540, "#2c1f0c", 1.6, ' stroke-opacity="0.8"');
  body += circle(544, "#f0d898", 0.8, ' stroke-opacity="0.35"');
  body += circle(608, "#2c1f0c", 1.4, ' stroke-opacity="0.7"');
  body += circle(474, "#2c1f0c", 1.4, ' stroke-opacity="0.7"');
  // Degrees: a tick for each, longer each 5 and 10, from the outer edge in.
  let ticks = "";
  for (let d = 0; d <= 90; d++) {
    const len = d % 10 === 0 ? 26 : d % 5 === 0 ? 18 : 10;
    const [x0, y0] = at(606, d);
    const [x1, y1] = at(606 - len, d);
    ticks += `M${r1(x0)} ${r1(y0)}L${r1(x1)} ${r1(y1)}`;
  }
  body += `<path d="${ticks}" stroke="#2c1f0c" stroke-width="1.3" stroke-opacity="0.85"/>`;
  // Hours: a tick each quarter hour (3.75°), and the hour's number between.
  let hourTicks = "";
  for (let q = 0; q <= 24; q++) {
    const d = q * 3.75;
    const len = q % 4 === 0 ? 20 : q % 2 === 0 ? 12 : 7;
    const [x0, y0] = at(538, d);
    const [x1, y1] = at(538 - len, d);
    hourTicks += `M${r1(x0)} ${r1(y0)}L${r1(x1)} ${r1(y1)}`;
  }
  body += `<path d="${hourTicks}" stroke="#2c1f0c" stroke-width="1.3" stroke-opacity="0.85"/>`;
  // Roman numerals from strokes: I, V and X, upright along the radius.
  const glyph = { I: [[[0, 0], [0, 16]]], V: [[[-5, 0], [0, 16], [5, 0]]], X: [[[-5, 0], [5, 16]], [[5, 0], [-5, 16]]] };
  const width = { I: 4, V: 12, X: 12 };
  const numeral = (text, deg) => {
    const total = [...text].reduce((s, ch) => s + width[ch] + 3, -3);
    let x = -total / 2;
    let d = "";
    for (const ch of text) {
      const mid = x + width[ch] / 2;
      for (const stroke of glyph[ch]) d += "M" + stroke.map(([px, py]) => `${r1(mid + px)} ${r1(py - 8)}`).join("L");
      x += width[ch] + 3;
    }
    const [px, py] = at(497, deg);
    return `<path d="${d}" transform="translate(${r1(px)} ${r1(py)}) rotate(${r1(deg)})" stroke="#2c1f0c" stroke-width="1.7" stroke-opacity="0.85" fill="none" stroke-linecap="square"/>`;
  };
  ["I", "II", "III", "IV", "V", "VI"].forEach((n, i) => {
    body += numeral(n, 7.5 + i * 15);
  });
  // The sky: a few faint stars inside the dial, and the curve of the
  // horizon window's edge.
  const rnd = seeded(7);
  let stars = "";
  for (let i = 0; i < 34; i++) {
    const r = 80 + rnd() * 360;
    const d = 4 + rnd() * 82;
    const [x, y] = at(r, d);
    const size = rnd() < 0.15 ? 2.1 : rnd() < 0.5 ? 1.4 : 0.9;
    stars += `<circle cx="${r1(x)}" cy="${r1(y)}" r="${size}"/>`;
  }
  body += `<g fill="#e8eef0" fill-opacity="0.5">${stars}</g>`;
  body += `<path d="M0 ${S - 430}C180 ${S - 420} 360 ${S - 300} 430 ${S}" stroke="#cfae6a" stroke-opacity="0.32" stroke-width="1.4" fill="none"/>`;
  write("observatory.svg", svg(S, S, defs + `<g opacity="0.62">${body}</g>`));
}

// ── Speakeasy ───────────────────────────────────────────────────────────────
// The back bar of a hidden bar: a shelf of bottles, lit from below and
// behind so their glass glows amber, green and brown and their shoulders
// catch a line of light, standing on a shelf with a brass edge. The strip
// is drawn wide and repeats across a wider window; the light behind dims
// towards its ends so the joins don't show. Bottles are dark against the
// glow, so the page's light writing still reads over them.
{
  const W = 4800;
  const H = 360;
  const shelf = 300;
  const rnd = seeded(1923);
  const defs = `<defs><linearGradient id="glow" x1="0" y1="0" x2="0" y2="1"><stop offset="0.25" stop-color="#f0a050" stop-opacity="0"/><stop offset="0.75" stop-color="#f0a050" stop-opacity="0.24"/><stop offset="0.83" stop-color="#f0a050" stop-opacity="0.32"/></linearGradient><radialGradient id="lamp" cx="0.5" cy="1" r="0.5"><stop offset="0" stop-color="#ffbe6e" stop-opacity="0.22"/><stop offset="1" stop-color="#ffbe6e" stop-opacity="0"/></radialGradient><linearGradient id="board" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a1510"/><stop offset="1" stop-color="#120a0b"/></linearGradient></defs>`;
  let back = `<rect x="0" y="0" width="${W}" height="${shelf}" fill="url(#glow)"/>`;
  // Lamps under the shelf, every so often, each a pool of light up the wall.
  for (let x = 300; x < W; x += 600 + Math.round(rnd() * 80 - 40)) {
    back += `<ellipse cx="${x}" cy="${shelf}" rx="300" ry="230" fill="url(#lamp)"/>`;
  }
  const glass = [
    ["#5a3112", "#f2a54e"],
    ["#22361c", "#b8d27a"],
    ["#43251a", "#e9b27a"],
    ["#4a2a10", "#f6c06a"],
    ["#3c2f1c", "#f3d79a"],
  ];
  /** One bottle's outline: body, shoulder and neck, standing at (x, shelf). */
  const bottle = (x, kind, h, w) => {
    const half = w / 2;
    const neck = kind === "flask" ? w * 0.2 : kind === "squat" ? w * 0.26 : w * 0.17;
    const shoulder = kind === "wine" ? h * 0.58 : kind === "square" ? h * 0.7 : kind === "flask" ? h * 0.48 : h * 0.62;
    const top = shelf - h;
    const sh = shelf - shoulder;
    const nk = kind === "wine" ? top + h * 0.06 : top + h * 0.1;
    const lip = top;
    const round = kind === "square" ? 3 : kind === "flask" ? half : half * 0.45;
    const d =
      `M${r1(x - half)} ${shelf}` +
      `L${r1(x - half)} ${r1(sh + round)}` +
      `Q${r1(x - half)} ${r1(sh)} ${r1(x - neck)} ${r1(sh - (kind === "wine" ? h * 0.16 : h * 0.05))}` +
      `L${r1(x - neck)} ${r1(nk)}` +
      `L${r1(x - neck - 1.5)} ${r1(lip)}` +
      `L${r1(x + neck + 1.5)} ${r1(lip)}` +
      `L${r1(x + neck)} ${r1(nk)}` +
      `L${r1(x + neck)} ${r1(sh - (kind === "wine" ? h * 0.16 : h * 0.05))}` +
      `Q${r1(x + half)} ${r1(sh)} ${r1(x + half)} ${r1(sh + round)}` +
      `L${r1(x + half)} ${shelf}Z`;
    return { d, sh, half, neck, top };
  };
  let bottles = "";
  let x = 40;
  while (x < W - 60) {
    const kind = ["wine", "square", "squat", "flask", "wine", "tall"][Math.floor(rnd() * 6)];
    const h = kind === "squat" ? 110 + rnd() * 30 : kind === "flask" ? 120 + rnd() * 30 : 160 + rnd() * 70;
    const w = kind === "squat" ? 62 + rnd() * 14 : kind === "flask" ? 70 + rnd() * 16 : kind === "square" ? 54 + rnd() * 10 : 40 + rnd() * 10;
    const [fill, light] = glass[Math.floor(rnd() * glass.length)];
    const b = bottle(x + w / 2, kind, h, w);
    bottles += `<path d="${b.d}" fill="${fill}" fill-opacity="0.9"/>`;
    // The glass catching the light: a line up one side and over the shoulder.
    bottles += `<path d="M${r1(x + w * 0.2)} ${shelf - 14}L${r1(x + w * 0.2)} ${r1(b.sh + 10)}" stroke="${light}" stroke-opacity="0.32" stroke-width="2.2" stroke-linecap="round"/>`;
    // A label on most.
    if (rnd() < 0.7) {
      const lh = Math.min(46, h * 0.26);
      bottles += `<rect x="${r1(x + w * 0.16)}" y="${r1(shelf - h * 0.42)}" width="${r1(w * 0.68)}" height="${r1(lh)}" fill="#1a0f0d" fill-opacity="0.7"/>`;
    }
    x += w + 10 + rnd() * 26;
    // Now and then a gap, as on a bar where some have been taken down.
    if (rnd() < 0.12) x += 50 + rnd() * 60;
  }
  const board = `<rect x="0" y="${shelf}" width="${W}" height="${H - shelf}" fill="url(#board)"/><rect x="0" y="${shelf}" width="${W}" height="3" fill="#c9a25a" fill-opacity="0.75"/><rect x="0" y="${shelf + 3}" width="${W}" height="1" fill="#000000" fill-opacity="0.5"/>`;
  write("speakeasy.svg", svg(W, H, defs + back + bottles + board));
}

// ── NeXT's dock ─────────────────────────────────────────────────────────────
// Four tiles down the right edge of the window, each a light grey square
// with a white edge at its top left and a black one at its bottom right,
// and a small picture on each in the four greys: an open book (the app),
// a notepad and pencil, a clock and the recycler.
{
  const T = 64;
  const tile = (y, art) =>
    `<g transform="translate(0 ${y})"><rect width="${T}" height="${T}" fill="#aaaaaa"/><path d="M0 ${T}V0H${T}" stroke="#ffffff" stroke-width="2" fill="none"/><path d="M1 ${T - 1}H${T - 1}V1" stroke="#000000" stroke-width="2" fill="none"/><path d="M2 ${T - 3}H${T - 3}V2" stroke="#555555" stroke-width="1" fill="none"/>${art}</g>`;
  const book =
    `<path d="M32 20C26 16 18 15 12 16V46C18 45 26 46 32 50Z" fill="#ffffff" stroke="#000000" stroke-width="1.5" stroke-linejoin="round"/>` +
    `<path d="M32 20C38 16 46 15 52 16V46C46 45 38 46 32 50Z" fill="#dddddd" stroke="#000000" stroke-width="1.5" stroke-linejoin="round"/>` +
    `<path d="M16 23H28M16 28H28M16 33H27M36 23H48M36 28H48M36 33H47" stroke="#555555" stroke-width="1.2"/>`;
  const notepad =
    `<rect x="16" y="14" width="28" height="36" fill="#ffffff" stroke="#000000" stroke-width="1.5"/>` +
    `<path d="M20 22H40M20 28H40M20 34H40M20 40H34" stroke="#555555" stroke-width="1.2"/>` +
    `<path d="M50 18L54 22L36 44L31 45L32 40Z" fill="#555555" stroke="#000000" stroke-width="1.3" stroke-linejoin="round"/>`;
  const clock =
    `<circle cx="32" cy="32" r="18" fill="#ffffff" stroke="#000000" stroke-width="1.8"/>` +
    `<path d="M32 18V21M32 43V46M18 32H21M43 32H46" stroke="#000000" stroke-width="1.5"/>` +
    `<path d="M32 32V23M32 32L39 36" stroke="#000000" stroke-width="2" stroke-linecap="round"/>`;
  const recycler =
    `<path d="M20 22H44L41 50H23Z" fill="#555555" stroke="#000000" stroke-width="1.5" stroke-linejoin="round"/>` +
    `<path d="M18 18H46V22H18Z" fill="#dddddd" stroke="#000000" stroke-width="1.5"/>` +
    `<path d="M27 26L28 46M32 26V46M37 26L36 46" stroke="#aaaaaa" stroke-width="1.4"/>`;
  write("next-dock.svg", svg(T, T * 4, tile(0, book) + tile(T, notepad) + tile(T * 2, clock) + tile(T * 3, recycler)));
}
