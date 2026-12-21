import { describe, expect, it } from "vitest";
import { keepUnseenItems, knownItems } from "@/lib/own-lists";
import { DEFAULT_PREFERENCES, type Preferences } from "@/lib/preferences";

/**
 * Saving a list from a page that has an old copy of it: what the page
 * never knew about stays, and only that.
 */

const place = { id: "a1", name: "Place", type: "choice" as const, options: ["Loft", "Den"] };
const price = { id: "b2", name: "Price", type: "number" as const, options: [] };
const signed = { id: "c3", name: "Signed", type: "yesno" as const, options: [] };

const page = (customFields: Preferences["customFields"]): Preferences => ({ ...DEFAULT_PREFERENCES, customFields });

describe("knownItems", () => {
  it("names the items and options of the lists a save replaces, and nothing for other settings", () => {
    expect(knownItems({ customFields: [] }, page([place, price]))).toEqual({
      customFields: ["a1", "a1=Loft", "a1=Den", "b2"],
    });
    expect(knownItems({ customFields: [place] }, page([]))).toEqual({ customFields: [] });
    expect(knownItems({ planPace: 30 }, page([place]))).toBeUndefined();
  });
});

describe("keepUnseenItems", () => {
  const known = (fields: Preferences["customFields"]) => knownItems({ customFields: [] }, page(fields))!.customFields!;
  const save = (stored: unknown, sent: unknown, had: Preferences["customFields"]) =>
    keepUnseenItems("customFields", stored, sent, known(had));

  it("saves what the page sent when nothing changed elsewhere", () => {
    const renamed = { ...place, name: "Where" };
    expect(save([place, price], [renamed, price], [place, price])).toEqual([renamed, price]);
    expect(save([place, price], [price], [place, price])).toEqual([price]);
    expect(save([place, price], [price, place], [place, price])).toEqual([price, place]);
    expect(save(undefined, [place], [])).toEqual([place]);
  });

  it("keeps an item added elsewhere, before the ones being added here", () => {
    expect(save([place, signed], [{ ...place, name: "Where" }], [place])).toEqual([
      { ...place, name: "Where" },
      signed,
    ]);
    expect(save([place, signed], [place, price], [place])).toEqual([place, signed, price]);
    // And the one the page takes away goes.
    expect(save([place, signed], [], [place])).toEqual([signed]);
  });

  it("keeps an option added elsewhere, and takes away the one the page removed", () => {
    const more = { ...place, options: ["Loft", "Den", "Hall"] };
    expect(save([more], [{ ...place, name: "Where" }], [place])).toEqual([{ ...more, name: "Where" }]);
    expect(save([more], [{ ...place, options: ["Den", "Cellar"] }], [place])).toEqual([
      { ...place, options: ["Den", "Hall", "Cellar"] },
    ]);
  });
});
