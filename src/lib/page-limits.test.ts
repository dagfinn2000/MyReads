import { describe, expect, it } from "vitest";
import { onePage, pageNumber } from "@/lib/page-limits";

/** Lists shown a page at a time: any `?page=` lands on a page there is. */

describe("pageNumber", () => {
  it("reads the page asked for, kept within the pages there are", () => {
    expect(pageNumber("2", 5)).toBe(2);
    expect(pageNumber(["3", "4"], 5)).toBe(3);
    expect(pageNumber("99", 5)).toBe(5);
    expect(pageNumber("0", 5)).toBe(1);
    expect(pageNumber("-4", 5)).toBe(1);
    expect(pageNumber("two", 5)).toBe(1);
    expect(pageNumber(undefined, 5)).toBe(1);
    expect(pageNumber("3", 0)).toBe(1);
  });
});

describe("onePage", () => {
  const list = Array.from({ length: 125 }, (_, i) => i);

  it("cuts the list into pages", () => {
    expect(onePage(list, undefined, 60)).toMatchObject({ page: 1, pages: 3 });
    expect(onePage(list, undefined, 60).items).toEqual(list.slice(0, 60));
    expect(onePage(list, "3", 60).items).toEqual([120, 121, 122, 123, 124]);
  });

  it("is one empty page for an empty list", () => {
    expect(onePage([], "4", 60)).toEqual({ items: [], page: 1, pages: 1 });
  });
});
