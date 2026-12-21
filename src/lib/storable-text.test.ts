import { describe, expect, it } from "vitest";
import { storable, storableWriteArgs } from "@/lib/storable-text";

describe("storable", () => {
  it("takes NULs out of strings, however deep, and leaves everything else", () => {
    const when = new Date("2026-12-21T00:00:00Z");
    const bytes = Buffer.from("a\u0000b");
    expect(
      storable({
        title: "Dune\u0000",
        authors: ["Frank\u0000 Herbert", "x"],
        page: 12,
        finished: when,
        cover: bytes,
        notes: { create: [{ text: "a\u0000\u0000b", page: null }] },
      }),
    ).toEqual({
      title: "Dune",
      authors: ["Frank Herbert", "x"],
      page: 12,
      finished: when,
      cover: bytes,
      notes: { create: [{ text: "ab", page: null }] },
    });
  });

  it("takes out half an emoji and leaves whole ones", () => {
    const cut = "Beach reads 🏖️🌊".slice(0, 16);
    expect(cut.isWellFormed()).toBe(false);
    expect(storable({ tags: [cut, "🌊"], half: "\udc00x" })).toEqual({ tags: ["Beach reads 🏖️", "🌊"], half: "x" });
  });

  it("hands back the very same value when there's nothing to take out", () => {
    const data = { title: "Dune", authors: ["Frank Herbert"], fields: { signed: true, mood: "🌊" } };
    expect(storable(data)).toBe(data);
  });
});

describe("storableWriteArgs", () => {
  it("cleans what a write writes, never what it looks up", () => {
    expect(
      storableWriteArgs({
        where: { id: "b1\u0000", userId: "u" },
        create: { title: "New\u0000" },
        update: { title: "Old\u0000" },
      }),
    ).toEqual({ where: { id: "b1\u0000", userId: "u" }, create: { title: "New" }, update: { title: "Old" } });
    expect(storableWriteArgs({ data: [{ word: "nu\u0000ll" }] })).toEqual({ data: [{ word: "null" }] });
  });

  it("leaves arguments with no NUL as they came", () => {
    const args = { where: { id: "b1" }, data: { title: "Dune" } };
    expect(storableWriteArgs(args)).toBe(args);
    expect(storableWriteArgs(undefined)).toBeUndefined();
  });
});
