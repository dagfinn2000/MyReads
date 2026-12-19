import { describe, expect, it } from "vitest";
import type { BookField } from "@/lib/book-fields";
import { cardExtras, publishedYear } from "@/lib/card-details";
import { DEFAULT_LIBRARY_VIEW } from "@/lib/library-view";

const FIELDS: BookField[] = [
  { id: "shelf", name: "Shelf", type: "text", options: [] },
  { id: "signed", name: "Signed", type: "yesno", options: [] },
  { id: "paid", name: "Paid", type: "number", options: [] },
];

const BOOK = {
  publishedDate: "1965-08-01",
  format: "AUDIOBOOK" as const,
  moods: ["dark", "tense"],
  tags: ["classic"],
  fields: { shelf: "Hall", signed: true, paid: 12.5, gone: "x" },
};

describe("publishedYear", () => {
  it("takes the year from any catalogue date", () => {
    expect(publishedYear("1965")).toBe("1965");
    expect(publishedYear("1965-08")).toBe("1965");
    expect(publishedYear("1965-08-01")).toBe("1965");
    expect(publishedYear("800")).toBe("800");
    expect(publishedYear("")).toBeNull();
    expect(publishedYear(null)).toBeNull();
    expect(publishedYear("circa 1900")).toBeNull();
  });
});

describe("cardExtras", () => {
  it("sends nothing the reader doesn't show", () => {
    expect(cardExtras(BOOK, DEFAULT_LIBRARY_VIEW, FIELDS)).toEqual({});
  });

  it("sends each detail that is switched on", () => {
    const display = {
      ...DEFAULT_LIBRARY_VIEW,
      showPublished: true,
      showFormat: true,
      showMoods: true,
      showTags: true,
    };
    expect(cardExtras(BOOK, display, FIELDS)).toEqual({
      publishedYear: "1965",
      format: "AUDIOBOOK",
      moods: ["dark", "tense"],
      tags: ["classic"],
    });
  });

  it("leaves out empty lists", () => {
    const display = { ...DEFAULT_LIBRARY_VIEW, showMoods: true, showTags: true };
    expect(cardExtras({ moods: [], tags: [] }, display, FIELDS)).toEqual({});
  });

  it("writes the chosen fields in the account's field order, formatted", () => {
    const display = { ...DEFAULT_LIBRARY_VIEW, showFields: ["paid", "shelf", "signed", "gone"] };
    expect(cardExtras(BOOK, display, FIELDS).fieldLines).toEqual([
      "Shelf: Hall",
      "Signed: Yes",
      "Paid: 12.5",
    ]);
  });

  it("skips fields the book has no value for", () => {
    const display = { ...DEFAULT_LIBRARY_VIEW, showFields: ["shelf"] };
    expect(cardExtras({ fields: { paid: 3 } }, display, FIELDS)).toEqual({});
    expect(cardExtras({ fields: null }, display, FIELDS)).toEqual({});
  });
});
