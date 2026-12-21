import { describe, expect, it } from "vitest";
import { parseFilters } from "@/lib/library-filters";
import { withTagRenamed } from "@/lib/tag-references";

const filters = (query: string | null) => {
  const f = parseFilters(Object.fromEntries(new URLSearchParams(query ?? "")));
  return { tag: f.tag, tagMatch: f.tagMatch, notTag: f.notTag };
};

describe("withTagRenamed", () => {
  it("renames the tag among those asked for and those left out", () => {
    expect(filters(withTagRenamed("tag=scifi,classic&tagMatch=all", "scifi", "science fiction"))).toEqual({
      tag: "science fiction,classic",
      tagMatch: "all",
      notTag: "",
    });
    expect(filters(withTagRenamed("shelf=READ&notTag=private", "private", "personal")).notTag).toBe("personal");
  });

  it("names a tag once when it merges into one that's there", () => {
    expect(filters(withTagRenamed("tag=scifi,sf", "scifi", "sf")).tag).toBe("sf");
  });

  it("leaves a query that doesn't name the tag alone", () => {
    expect(withTagRenamed("tag=scifi-classics&q=scifi", "scifi", "sf")).toBeNull();
    expect(withTagRenamed("shelf=READ", "scifi", "sf")).toBeNull();
  });

  it("never turns asking for a tag into only leaving one out", () => {
    // "family but not private", then the two are merged, either way round.
    expect(filters(withTagRenamed("tag=family&notTag=private", "family", "private"))).toMatchObject({
      tag: "family",
      notTag: "private",
    });
    expect(filters(withTagRenamed("tag=family&notTag=private", "private", "family"))).toMatchObject({
      tag: "private",
      notTag: "family",
    });
    // Other tags asked for still count.
    expect(filters(withTagRenamed("tag=family,trips&notTag=private", "family", "private"))).toMatchObject({
      tag: "family,trips",
      notTag: "private",
    });
  });
});
