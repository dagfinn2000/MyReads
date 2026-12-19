import { describe, expect, it } from "vitest";
import { ReadingStatus } from "@/lib/enums";
import { DEFAULT_LIBRARY_VIEW, parseLibraryView } from "@/lib/library-view";
import {
  isShelfScope,
  ownViewScopes,
  parseShelfViews,
  shelfLinkParams,
  shelfScope,
  shelfThemesAttribute,
  shelfViewOf,
  type ShelfLinkViews,
} from "@/lib/shelf-views";
import { shelfScopeOf } from "@/lib/themes";

describe("shelf keys", () => {
  it("names a shelf by id, a status tab by status and an own status under it", () => {
    expect(shelfScopeOf("shelfId=cmx123&shelf=READ")).toBe("shelf:cmx123");
    expect(shelfScopeOf("?shelf=READ")).toBe("status:READ");
    expect(shelfScopeOf("shelf=READ&statusKey=reread")).toBe("status:READ:reread");
    expect(shelfScopeOf("shelf=READ&statusKey=Bad-Key")).toBe("status:READ");
    expect(shelfScopeOf("")).toBe("");
    expect(shelfScopeOf("shelf=all")).toBe("");
    expect(shelfScopeOf("shelf=BOGUS")).toBe("");
    expect(shelfScopeOf("shelfId=../x")).toBe("");
  });

  it("makes the same key from the page's parsed filters", () => {
    expect(shelfScope({ shelf: "all", statusKey: "", shelfId: "" })).toBe("");
    expect(shelfScope({ shelf: "DNF", statusKey: "", shelfId: "" })).toBe("status:DNF");
    expect(shelfScope({ shelf: "READ", statusKey: "x1", shelfId: "abc" })).toBe("shelf:abc");
  });

  it("knows every status tab, before the page's code has loaded too", () => {
    for (const status of Object.values(ReadingStatus)) {
      expect(shelfScopeOf(`shelf=${status}`)).toBe(`status:${status}`);
      expect(isShelfScope(`status:${status}`)).toBe(true);
    }
  });

  it("only takes keys a shelf can have", () => {
    expect(isShelfScope("status:READ")).toBe(true);
    expect(isShelfScope("status:READ:reread")).toBe(true);
    expect(isShelfScope("shelf:cmx123")).toBe(true);
    expect(isShelfScope("status:all")).toBe(false);
    expect(isShelfScope("__proto__")).toBe(false);
    expect(isShelfScope("")).toBe(false);
    expect(isShelfScope(undefined)).toBe(false);
  });
});

describe("parseShelfViews", () => {
  it("keeps good entries and drops the rest", () => {
    const views = parseShelfViews({
      "status:READ": { view: { layout: "list", cover3d: true, bogus: 1 }, theme: "terminal" },
      "shelf:abc": { theme: "no-such-theme" },
      "shelf:def": { view: {} },
      nope: { theme: "terminal" },
      "status:WANT_TO_READ": "list",
    });
    expect(views).toEqual({
      "status:READ": { view: { layout: "list" }, theme: "terminal" },
      "shelf:def": { view: {} },
    });
    expect(parseShelfViews(null)).toEqual({});
    expect(parseShelfViews([])).toEqual({});
  });

  it("keeps an own theme only while the reader has it", () => {
    const raw = { "status:READ": { theme: "own-abcd1234" } };
    expect(parseShelfViews(raw)).toEqual({});
    expect(parseShelfViews(raw, [{ id: "own-abcd1234", mode: "dark", page: "#111111" }])).toEqual(raw);
  });

  it("lists the themes for the page and the shelves with their own view", () => {
    const views = parseShelfViews({
      "status:READ": { view: { layout: "list" } },
      "shelf:abc": { theme: "auto:light:dark" },
    });
    expect(shelfThemesAttribute(views)).toBe('{"shelf:abc":"auto:light:dark"}');
    expect(shelfThemesAttribute({})).toBeUndefined();
    expect(ownViewScopes(views)).toEqual(["status:READ"]);
  });
});

describe("shelfViewOf", () => {
  const library = parseLibraryView({ layout: "grid", sort: "title", cover3d: true });

  it("is the library's view without a view of its own", () => {
    expect(shelfViewOf(library, undefined)).toBe(library);
    expect(shelfViewOf(library, { theme: "terminal" })).toBe(library);
  });

  it("lays the shelf's own over the library's, keeping 3D covers", () => {
    const view = shelfViewOf(library, { view: { layout: "list", sort: "rating", cover3d: false } });
    expect(view).toEqual({ ...DEFAULT_LIBRARY_VIEW, layout: "list", sort: "rating", cover3d: true });
  });
});

describe("shelfLinkParams", () => {
  const views: ShelfLinkViews = {
    current: "",
    own: ["status:READ"],
    library: { group: "none", sort: "createdAt", dir: "desc" },
  };
  const link = (query: string, v: ShelfLinkViews | null = views) => {
    const params = new URLSearchParams(query);
    shelfLinkParams(params, v ?? undefined);
    return params.toString();
  };

  it("lets a shelf with its own view open its own way", () => {
    expect(link("shelf=READ&sort=title&dir=asc&group=none")).toBe("shelf=READ");
  });

  it("takes the library's sort from such a shelf to one without", () => {
    const fromRead = { ...views, current: "status:READ" };
    expect(link("sort=title&dir=asc&group=author", fromRead)).toBe(
      "sort=createdAt&dir=desc&group=none",
    );
  });

  it("keeps the sort between shelves without one, and with no views at all", () => {
    expect(link("shelf=WANT_TO_READ&sort=title&dir=asc&group=none")).toBe(
      "shelf=WANT_TO_READ&sort=title&dir=asc&group=none",
    );
    expect(link("shelf=READ&sort=title", null)).toBe("shelf=READ&sort=title");
  });
});
