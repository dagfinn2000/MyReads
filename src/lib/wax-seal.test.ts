import { describe, expect, it } from "vitest";
import { SEAL_BEADS, sealShape } from "@/lib/wax-seal";

/** The end points of each curve in an outline. */
const ends = (outline: string) =>
  [...outline.matchAll(/C(?:[\d.]+ ){4}([\d.]+) ([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);

describe("wax seals", () => {
  it("are the same for the same book every time", () => {
    expect(sealShape("seed2")).toEqual(sealShape("seed2"));
  });

  it("spread differently and sit at their own slant from book to book", () => {
    const shapes = Array.from({ length: 40 }, (_, i) => sealShape(`book${i}`));
    expect(new Set(shapes.map((s) => s.outline)).size).toBe(40);
    expect(new Set(shapes.map((s) => s.tilt)).size).toBeGreaterThan(5);
    for (const { tilt } of shapes) {
      expect(tilt).toBeLessThanOrEqual(-4);
      expect(tilt).toBeGreaterThanOrEqual(-14);
    }
  });

  it("keep the wax round the pressed disc and inside the box", () => {
    for (let i = 0; i < 40; i++) {
      const { outline } = sealShape(`book${i}`);
      expect(outline).toMatch(/^M[\d.]+ [\d.]+(C[\d. ]+){11}Z$/);
      for (const [x, y] of ends(outline)) {
        const r = Math.hypot(x - 50, y - 50);
        expect(r).toBeGreaterThan(41.5);
        expect(r).toBeLessThan(48);
      }
    }
  });

  it("ring the disc with beads", () => {
    expect(SEAL_BEADS).toHaveLength(28);
    for (const [x, y] of SEAL_BEADS) expect(Math.hypot(x - 50, y - 50)).toBeCloseTo(27.5, 0);
  });
});
