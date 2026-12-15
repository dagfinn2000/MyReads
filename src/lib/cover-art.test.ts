import { describe, expect, it } from "vitest";
import { coverArt, marbledPaper } from "@/lib/cover-art";

describe("coverArt", () => {
  it("gives a title the same cover every time, whatever its case or spacing", () => {
    expect(coverArt("Jane Eyre")).toEqual(coverArt("Jane Eyre"));
    expect(coverArt("  jane eyre ")).toEqual(coverArt("Jane Eyre"));
  });

  it("keeps every colour in the band the cover text is readable on", () => {
    const titles = ["The Hobbit", "Sult", "Kristin Lavransdatter", "", "Æ Ø Å", "1984"];
    for (let i = 0; i < 200; i++) titles.push(`Book ${i}`);
    for (const title of titles) {
      const art = coverArt(title);
      expect(art.hue).toBeGreaterThanOrEqual(0);
      expect(art.hue).toBeLessThan(360);
      expect(art.saturation).toBeGreaterThanOrEqual(26);
      expect(art.saturation).toBeLessThanOrEqual(47);
      expect(art.lightness).toBeGreaterThanOrEqual(22);
      expect(art.lightness).toBeLessThanOrEqual(32);
      expect([0, 1, 2]).toContain(art.layout);
    }
  });

  it("shrinks the title when a word would not fit across the cover", () => {
    expect(coverArt("Sult").titleSize).toBe(11.5);
    expect(coverArt("Kristin Lavransdatter").titleSize).toBeLessThan(11.5);
    expect(coverArt("Kristin Lavransdatter").titleSize * 13 * 0.6).toBeLessThanOrEqual(70);
  });

  it("spreads different titles around the colour wheel", () => {
    const hues = new Set(
      Array.from({ length: 50 }, (_, i) => Math.floor(coverArt(`Title ${i}`).hue / 30)),
    );
    // 50 titles should touch most of the twelve 30° slices.
    expect(hues.size).toBeGreaterThanOrEqual(9);
  });
});

describe("marbledPaper", () => {
  it("binds a book in a paper of its own leather's colours, cut from anywhere on the sheet", () => {
    const papers = new Set<number>();
    for (let i = 0; i < 300; i++) {
      const title = `Book ${i}`;
      const { paper, x, y } = marbledPaper(title);
      expect(paper).toBeGreaterThanOrEqual(1);
      expect(paper).toBeLessThanOrEqual(12);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(100);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(100);
      papers.add(paper);
      // Green leather (hue 100-170) gets the green papers, indigo (190-245)
      // the indigo ones.
      const { hue } = coverArt(title);
      if (hue >= 100 && hue <= 170) expect([5, 6]).toContain(paper);
      if (hue >= 190 && hue <= 245) expect([7, 8]).toContain(paper);
    }
    expect(papers.size).toBe(12);
    expect(marbledPaper("  the hobbit")).toEqual(marbledPaper("The Hobbit"));
  });
});
