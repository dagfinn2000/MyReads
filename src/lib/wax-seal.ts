import { seedOf, seeded } from "@/lib/quote-card";

/**
 * A wax seal on a finished book's reading card (components/wax-seal.tsx,
 * Look > Covers and books > Wax seal). Wax spreads a little differently
 * each time a seal is pressed, so each book's seal has its own edge and
 * sits at its own slant, worked out from the book's id: the same book's
 * seal looks the same every time.
 *
 * The seal is drawn in a 100 × 100 box round its centre.
 */

export interface SealShape {
  /** The spread wax's edge: a closed, smooth path. */
  outline: string;
  /** Degrees, a few to the left as a hand presses it. */
  tilt: number;
}

/** How many bulges the spread wax has, and how far out they reach. */
const LOBES = 11;
const REACH = [42, 47.5] as const;

const at = (n: number) => n.toFixed(1);

export function sealShape(seed: string): SealShape {
  const random = seeded(seedOf(`seal:${seed}`));
  const points: [number, number][] = [];
  for (let i = 0; i < LOBES; i++) {
    const angle = (i / LOBES) * Math.PI * 2 + (random() - 0.5) * 0.25;
    const r = REACH[0] + random() * (REACH[1] - REACH[0]);
    points.push([50 + r * Math.cos(angle), 50 + r * Math.sin(angle)]);
  }
  // A closed Catmull-Rom curve through the points, as cubic Béziers.
  let outline = `M${at(points[0][0])} ${at(points[0][1])}`;
  for (let i = 0; i < LOBES; i++) {
    const [p0, p1, p2, p3] = [-1, 0, 1, 2].map((d) => points[(i + d + LOBES) % LOBES]);
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    outline += `C${at(c1[0])} ${at(c1[1])} ${at(c2[0])} ${at(c2[1])} ${at(p2[0])} ${at(p2[1])}`;
  }
  return { outline: outline + "Z", tilt: -(4 + Math.floor(random() * 11)) };
}

/** The beads round the pressed disc's edge, as a seal's matrix has them. */
export const SEAL_BEADS: readonly (readonly [number, number])[] = Array.from({ length: 28 }, (_, i) => {
  const angle = (i / 28) * Math.PI * 2;
  return [Number(at(50 + 27.5 * Math.cos(angle))), Number(at(50 + 27.5 * Math.sin(angle)))] as const;
});

/** The open book in the middle of the seal, the bookplate's book (components/bookplate.tsx). */
export const SEAL_BOOK =
  "M50 33.5C45.4 31.2 39.8 30.9 34.3 32.2V46.9C39.8 45.6 45.4 46 50 48.4C54.6 46 60.2 45.6 65.7 46.9V32.2C60.2 30.9 54.6 31.2 50 33.5ZM50 33.5V48.4";
