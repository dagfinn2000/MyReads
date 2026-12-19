import { describe, expect, it } from "vitest";
import { isLookAudience, lookSnapshot, readSnapshot } from "@/lib/shared-looks";

const harbour = { id: "own-abcd1234", name: "Harbour", page: "#0f1c24", card: "#162a35", text: "#e6eef2", accent: "#7cc4d8" };
const paper = { id: "own-efgh5678", name: "Paper", page: "#f6f1e7", card: "#fffdf8", text: "#2a2118", accent: "#9a3b2e" };

describe("lookSnapshot", () => {
  it("carries the look's theme, its settings and only the own themes it wears", () => {
    const snapshot = lookSnapshot(
      { id: "look-aaaaaaaa", name: "Nights", theme: "own-abcd1234", prefs: { background: "stars" } },
      [harbour, paper],
    );
    expect(snapshot).toEqual({ name: "Nights", theme: "own-abcd1234", prefs: { background: "stars" }, ownThemes: [harbour] });
  });

  it("drops a theme the reader no longer has, keeping the settings", () => {
    const snapshot = lookSnapshot(
      { id: "look-aaaaaaaa", name: "Gone", theme: "own-zzzz0000", prefs: { coverArt: "cloth", bogus: 1 } as never },
      [harbour],
    );
    expect(snapshot).toEqual({ name: "Gone", theme: "", prefs: { coverArt: "cloth" }, ownThemes: [] });
  });
});

describe("readSnapshot", () => {
  it("checks a stored copy again", () => {
    expect(
      readSnapshot({
        theme: "auto:own-efgh5678:own-abcd1234",
        prefs: { waxSeal: "gold", nope: true, looks: [] },
        ownThemes: [harbour, paper, { id: "bad" }],
      }),
    ).toEqual({ theme: "auto:own-efgh5678:own-abcd1234", prefs: { waxSeal: "gold" }, ownThemes: [harbour, paper] });
  });

  it("survives garbage", () => {
    expect(readSnapshot(null)).toEqual({ theme: "", prefs: {}, ownThemes: [] });
    expect(readSnapshot({ theme: "no-such", prefs: "x", ownThemes: "y" })).toEqual({ theme: "", prefs: {}, ownThemes: [] });
  });
});

describe("isLookAudience", () => {
  it("takes friends and everyone only", () => {
    expect(isLookAudience("FRIENDS")).toBe(true);
    expect(isLookAudience("EVERYONE")).toBe(true);
    expect(isLookAudience("PRIVATE")).toBe(false);
    expect(isLookAudience(null)).toBe(false);
  });
});
