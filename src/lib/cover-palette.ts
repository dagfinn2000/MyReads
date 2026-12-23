import fs from "node:fs/promises";
import { coverFilePath } from "@/lib/covers";
import { paletteFromPixels } from "@/lib/own-theme-image";
import { cachedCoverFile } from "@/lib/rainbow";
import { coverArt } from "@/lib/cover-art";
import { hslHex } from "@/lib/book-accent";
import { PICTURE_LIMITS } from "@/lib/picture-size";

/**
 * A cached cover's main colours, read on the server for a book's page in
 * its cover's colours (lib/cover-theme.ts), the way the theme studio reads
 * them in the browser: the cover drawn small, its colours bucketed
 * (paletteFromPixels). A cover's file is named by its content, so what's
 * read once holds; the last few hundred are kept in memory.
 */
const MAX_KEPT = 300;
const kept = new Map<string, string[]>();

export async function coverPalette(file: string): Promise<string[]> {
  const known = kept.get(file);
  if (known) return known;
  let palette: string[] = [];
  try {
    const { default: sharp } = await import("sharp");
    const data = await sharp(await fs.readFile(coverFilePath(file)), PICTURE_LIMITS)
      .resize(32, 48, { fit: "fill" })
      .ensureAlpha()
      .raw()
      .toBuffer();
    palette = paletteFromPixels(data, 6);
  } catch {
    // Missing or unreadable: the page keeps the reader's theme.
  }
  if (kept.size >= MAX_KEPT) kept.delete(kept.keys().next().value!);
  kept.set(file, palette);
  return palette;
}

/** The palette of a book's cover by its address: [] for a picture on
 *  another site, which the server doesn't keep. */
export async function coverFilePalette(coverUrl: string): Promise<string[]> {
  const file = cachedCoverFile(coverUrl);
  return file ? coverPalette(file) : [];
}

/** The colour a book without a cover image is drawn in. */
export function drawnCoverColour(title: string): string {
  const art = coverArt(title);
  return hslHex(art.hue, art.saturation, art.lightness);
}
