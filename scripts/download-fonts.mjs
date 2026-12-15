#!/usr/bin/env node
/**
 * Fetches the faces of src/lib/fonts.ts that come in public/fonts/ (the
 * ones with `google`) from Google Fonts, with their licences, and writes
 * what the app needs to load them:
 *
 *   public/fonts/<id>/*.woff2       the files, named by what's in them
 *   public/fonts/<id>/OFL.txt       the face's licence (or LICENSE.txt, UFL.txt)
 *   src/lib/font-files.json         each face's @font-face rules and the file
 *                                   to preload, for the root layout
 *   public/fonts/all.css            every face's rules, for the picker
 *
 * Only Latin and Latin Extended come (every language written in Latin
 * letters); any other letter is drawn by the face's fallback. Variable
 * faces come whole, in one file per style; others in regular and bold.
 * A face for headings only that has one weight says it has them all, so
 * the browser never thickens it into a smudged bold.
 *
 *   node scripts/download-fonts.mjs             fetch faces that aren't here yet
 *   node scripts/download-fonts.mjs lato jost   fetch these again
 *   node scripts/download-fonts.mjs --all       fetch every face again
 *
 * Behind a proxy, Node's fetch needs NODE_USE_ENV_PROXY=1 (Node 22.21+).
 * Run it after adding a face to FONTS, and commit what it writes.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Node reads the catalogue's types away by itself (22.18+); it says so once.
process.removeAllListeners("warning");
const { FONTS, HEADING_ONLY_KINDS } = await import("../src/lib/fonts.ts");

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "public", "fonts");
const MANIFEST = join(ROOT, "src", "lib", "font-files.json");
const SUBSETS = ["latin-ext", "latin"];
// A browser that takes woff2 and variable faces, so Google sends those.
const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
// What each family has (weights, styles, axes): next/font's copy of
// Google's list, which comes with Next.
const FAMILIES = createRequire(import.meta.url)("next/dist/compiled/@next/font/dist/google/font-data.json");

const args = process.argv.slice(2);
const all = args.includes("--all");
const asked = new Set(args.filter((a) => !a.startsWith("--")));

const faces = FONTS.filter((f) => f.google);
for (const id of asked) {
  if (!faces.some((f) => f.id === id)) throw new Error(`No face "${id}" in src/lib/fonts.ts comes in public/fonts.`);
}

const manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, "utf8")) : {};
const next = {};

async function get(url, as) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { "user-agent": USER_AGENT } });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      return as === "text" ? await res.text() : Buffer.from(await res.arrayBuffer());
    } catch (err) {
      if (attempt === 4) throw new Error(`${url}: ${err.message}`);
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    }
  }
}

/** The family's part of a Google Fonts CSS address, and whether its weight
 *  is a range (a variable face). */
function request(face) {
  const family = FAMILIES[face.google];
  if (!family) throw new Error(`Google Fonts has no family "${face.google}" (${face.id}).`);
  const axis = family.axes?.find((a) => a.tag === "wght");
  let weights;
  if (axis) {
    weights = [`${axis.min}..${axis.max}`];
  } else {
    const have = family.weights.map(Number);
    weights = [400, 700].filter((w) => have.includes(w));
    if (weights.length === 0) weights = [have.reduce((a, b) => (Math.abs(b - 400) < Math.abs(a - 400) ? b : a))];
  }
  const italic = face.italic && family.styles.includes("italic");
  const name = face.google.replace(/ /g, "+");
  const spec = italic
    ? `ital,wght@${[0, 1].flatMap((i) => weights.map((w) => `${i},${w}`)).join(";")}`
    : `wght@${weights.join(";")}`;
  return { query: `${name}:${spec}`, variable: !!axis, weights };
}

/** The blocks of Google's CSS: each subset's comment, then its rule. */
function blocks(css) {
  const out = [];
  for (const [, subset, body] of css.matchAll(/\/\*\s*([\w-]+)\s*\*\/\s*@font-face\s*\{([^}]*)\}/g)) {
    const prop = (name) => body.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1].trim();
    out.push({
      subset,
      style: prop("font-style"),
      weight: prop("font-weight"),
      url: body.match(/url\((https:[^)]+)\)/)?.[1],
      range: prop("unicode-range"),
    });
  }
  return out;
}

async function licence(face) {
  const dir = face.google.toLowerCase().replace(/[^a-z0-9]/g, "");
  for (const [folder, file, kind] of [
    ["ofl", "OFL.txt", "OFL-1.1"],
    ["apache", "LICENSE.txt", "Apache-2.0"],
    ["ufl", "UFL.txt", "UFL-1.0"],
  ]) {
    const text = await get(`https://raw.githubusercontent.com/google/fonts/main/${folder}/${dir}/${file}`, "text");
    if (text) return { file, kind, text };
  }
  // A few families (Tinos) have only their METADATA.pb there: the OFL's own
  // words, under the copyright lines it names.
  const meta = await get(`https://raw.githubusercontent.com/google/fonts/main/ofl/${dir}/METADATA.pb`, "text");
  if (meta?.includes('license: "OFL"')) {
    const owners = [...new Set([...meta.matchAll(/copyright: "([^"]+)"/g)].map((m) => m[1]))];
    const ofl = await get("https://raw.githubusercontent.com/google/fonts/main/ofl/lato/OFL.txt", "text");
    const terms = ofl.slice(ofl.indexOf("This Font Software is licensed"));
    return { file: "OFL.txt", kind: "OFL-1.1", text: `${owners.join("\n")}\n\n${terms}` };
  }
  throw new Error(`No licence found for ${face.google} in github.com/google/fonts.`);
}

async function download(face) {
  const { query, variable, weights } = request(face);
  const css = await get(`https://fonts.googleapis.com/css2?family=${query}&display=swap`, "text");
  if (!css) throw new Error(`Google Fonts doesn't serve ${query}.`);
  const kept = blocks(css).filter((b) => SUBSETS.includes(b.subset));
  if (!kept.some((b) => b.subset === "latin")) throw new Error(`${face.google} came without Latin letters.`);

  const dir = join(OUT, face.id);
  mkdirSync(dir, { recursive: true });
  const written = new Set();
  // One weight for headings: claim every weight, so a bold heading is the
  // face as drawn rather than one the browser thickens.
  const oneWeight = !variable && weights.length === 1 && HEADING_ONLY_KINDS.includes(face.kind);
  const rules = [];
  let preload = null;
  let firstLatin = null;
  for (const b of kept) {
    const data = await get(b.url, "buffer");
    const hash = createHash("sha256").update(data).digest("hex").slice(0, 10);
    const file = `${b.subset}-${b.style}-${b.weight.replace(/ /g, "-")}.${hash}.woff2`;
    writeFileSync(join(dir, file), data);
    written.add(file);
    const href = `/fonts/${face.id}/${file}`;
    rules.push(
      `@font-face{font-family:"${face.google}";font-style:${b.style};font-weight:${oneWeight ? "100 900" : b.weight};` +
        `font-display:swap;src:url(${href}) format("woff2");unicode-range:${b.range}}`,
    );
    // The file a page with the face picked asks for first: upright Latin,
    // regular weight.
    if (b.subset === "latin" && b.style === "normal") {
      firstLatin ??= href;
      if (b.weight === "400" || /^\d+ \d+$/.test(b.weight)) preload ??= href;
    }
  }
  const { file, kind, text } = await licence(face);
  writeFileSync(join(dir, file), text.replace(/\r\n?/g, "\n"));
  written.add(file);
  for (const old of readdirSync(dir)) if (!written.has(old)) rmSync(join(dir, old));

  return { css: rules.join("\n"), preload: preload ?? firstLatin, licence: kind };
}

for (const face of faces) {
  const have = manifest[face.id];
  const fresh = all || asked.has(face.id) || !have || !existsSync(join(ROOT, "public", have.preload));
  if (!fresh) {
    next[face.id] = have;
    continue;
  }
  process.stdout.write(`${face.id}… `);
  next[face.id] = await download(face);
  console.log("done");
}

// Faces no longer in the catalogue.
for (const entry of existsSync(OUT) ? readdirSync(OUT, { withFileTypes: true }) : []) {
  if (entry.isDirectory() && !next[entry.name]) rmSync(join(OUT, entry.name), { recursive: true });
}

writeFileSync(MANIFEST, JSON.stringify(next, null, 2) + "\n");
writeFileSync(
  join(OUT, "all.css"),
  "/* Every face in public/fonts, for the font picker (scripts/download-fonts.mjs writes it). */\n" +
    faces.map((f) => next[f.id].css).join("\n") +
    "\n",
);
console.log(`${faces.length} faces in public/fonts.`);
