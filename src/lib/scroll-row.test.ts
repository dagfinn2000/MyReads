import { describe, expect, it } from "vitest";
import { revealBy } from "./scroll-row";

// A row 800px wide on screen, with 44px kept clear at each end.
const row = { left: 100, right: 900 };
const PAD = 44;

describe("revealBy", () => {
  it("leaves an item that already sits clear of both ends", () => {
    expect(revealBy(row, { left: 300, right: 396 }, PAD, PAD)).toBe(0);
    expect(revealBy(row, { left: 144, right: 240 }, PAD, PAD)).toBe(0);
    expect(revealBy(row, { left: 760, right: 856 }, PAD, PAD)).toBe(0);
  });

  it("scrolls right to bring a cover cut off at the far end clear of its fade", () => {
    // The last cover that fits halfway: 56px showing, 40px past the edge.
    expect(revealBy(row, { left: 844, right: 940 }, PAD, PAD)).toBe(84);
  });

  it("scrolls right for a cover wholly in view but under the fade", () => {
    expect(revealBy(row, { left: 790, right: 886 }, PAD, PAD)).toBe(30);
  });

  it("scrolls left for a cover under the near end", () => {
    expect(revealBy(row, { left: 60, right: 156 }, PAD, PAD)).toBe(-84);
    expect(revealBy(row, { left: 120, right: 216 }, PAD, PAD)).toBe(-24);
  });

  it("needs no room at the ends when the row has no fades", () => {
    expect(revealBy(row, { left: 800, right: 896 }, 0, 0)).toBe(0);
    expect(revealBy(row, { left: 844, right: 940 }, 0, 0)).toBe(40);
  });

  it("lines up the start of an item wider than the room between the ends", () => {
    expect(revealBy(row, { left: 400, right: 1200 }, PAD, PAD)).toBe(256);
    // Right to left, its start is its right edge.
    expect(revealBy(row, { left: -300, right: 500 }, PAD, PAD, true)).toBe(-356);
  });
});
