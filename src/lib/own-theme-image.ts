import { hexOklch, toHex } from "@/lib/colour";

/**
 * The main colours of a picture, for a theme made from a book's cover or a
 * photo (the theme studio). The picture is drawn small on a canvas in the
 * browser and never sent anywhere.
 */

/** How far apart (in OKLab) two colours must be to count as two. */
const DISTINCT = 0.09;

/**
 * Up to `count` colours from RGBA pixels, the most used first. Each pixel
 * lands in one of 512 buckets; the buckets are taken by weight (colourful
 * pixels weigh a little more than grey ones, as for a spine's colour, so
 * a cover's red title isn't lost to its white background), each averaged,
 * and one too like a colour already taken is passed over.
 */
export function paletteFromPixels(rgba: ArrayLike<number>, count = 6): string[] {
  const weight = new Float64Array(512);
  const sums = new Float64Array(512 * 3);
  const counts = new Uint32Array(512);
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] < 200) continue;
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    const bucket = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const max = Math.max(r, g, b);
    const saturation = max === 0 ? 0 : (max - Math.min(r, g, b)) / max;
    weight[bucket] += 1 + 1.5 * saturation;
    sums[bucket * 3] += r;
    sums[bucket * 3 + 1] += g;
    sums[bucket * 3 + 2] += b;
    counts[bucket]++;
  }
  const order = [...Array(512).keys()].filter((i) => counts[i] > 0).sort((a, b) => weight[b] - weight[a]);
  const taken: { hex: string; lab: [number, number, number] }[] = [];
  for (const i of order) {
    if (taken.length >= count) break;
    const n = counts[i];
    const hex = toHex([sums[i * 3] / n / 255, sums[i * 3 + 1] / n / 255, sums[i * 3 + 2] / n / 255]);
    const [L, C, h] = hexOklch(hex);
    const lab: [number, number, number] = [L, C * Math.cos((h * Math.PI) / 180), C * Math.sin((h * Math.PI) / 180)];
    const near = taken.some((t) => Math.hypot(t.lab[0] - lab[0], t.lab[1] - lab[1], t.lab[2] - lab[2]) < DISTINCT);
    if (!near) taken.push({ hex, lab });
  }
  return taken.map((t) => t.hex);
}

/** The colours of an image at `src` (a cover's address on this server, or
 *  an object URL for a photo), or [] when it can't be read. */
export function paletteFromImage(src: string): Promise<string[]> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => {
      try {
        const size = 64;
        const scale = Math.min(1, size / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return resolve([]);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(paletteFromPixels(ctx.getImageData(0, 0, w, h).data));
      } catch {
        // Another site's image without CORS can't be read.
        resolve([]);
      }
    };
    img.onerror = () => resolve([]);
    img.src = src;
  });
}
