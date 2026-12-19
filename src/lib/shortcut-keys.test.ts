import { describe, expect, it } from "vitest";
import { cleanPreferencesPatch, parsePreferences } from "@/lib/preferences";
import {
  DEFAULT_SHORTCUT_KEYS,
  SHORTCUT_IDS,
  isGoShortcut,
  isShortcutKey,
  keyTakenBy,
  parseShortcutKeys,
  resolveShortcutKeys,
  withShortcutKey,
} from "./shortcut-keys";

describe("the usual keys", () => {
  it("give no two shortcuts of a kind the same key, and never g alone", () => {
    for (const go of [true, false]) {
      const keys = SHORTCUT_IDS.filter((id) => isGoShortcut(id) === go).map((id) => DEFAULT_SHORTCUT_KEYS[id]);
      expect(new Set(keys).size).toBe(keys.length);
    }
    for (const id of SHORTCUT_IDS) expect(isShortcutKey(DEFAULT_SHORTCUT_KEYS[id], id)).toBe(true);
  });
});

describe("a reader's own keys", () => {
  it("keep only real shortcuts, keys they can take, and changes", () => {
    expect(parseShortcutKeys({ add: "a", log: "", theme: "t", bogus: "x" })).toEqual({ add: "a", log: "" });
    expect(parseShortcutKeys({ add: "Enter", search: " ", help: "ab", log: 7, theme: "\u0007" })).toEqual({});
    expect(parseShortcutKeys(null)).toEqual({});
    expect(parseShortcutKeys(["a"])).toEqual({});
  });

  it("take letters of any alphabet, capitals and signs", () => {
    expect(parseShortcutKeys({ add: "ø", log: "L", theme: "#", "go:stats": "å" })).toEqual({
      add: "ø",
      log: "L",
      theme: "#",
      "go:stats": "å",
    });
  });

  it("never take g on its own, which starts the Go to keys, but can after it", () => {
    expect(isShortcutKey("g", "add")).toBe(false);
    expect(isShortcutKey("g", "go:stats")).toBe(true);
    expect(parseShortcutKeys({ add: "g", "go:stats": "g" })).toEqual({ "go:stats": "g" });
  });

  it("go back to the usual key where two would clash", () => {
    // n is Add book's: a change to n for Log pages can't stand.
    expect(parseShortcutKeys({ log: "n" })).toEqual({});
    // Add book moved off n first, it can.
    expect(parseShortcutKeys({ add: "a", log: "n" })).toEqual({ add: "a", log: "n" });
    // Two changes to the same key: neither stands.
    expect(parseShortcutKeys({ add: "x", log: "x" })).toEqual({});
    // A key both a single key and a g key may have.
    expect(parseShortcutKeys({ add: "s" })).toEqual({ add: "s" });
    // Turned off never clashes.
    expect(parseShortcutKeys({ add: "", log: "" })).toEqual({ add: "", log: "" });
  });

  it("find which shortcut has a key already, among their own kind", () => {
    const keys = resolveShortcutKeys({ add: "a" });
    expect(keyTakenBy(keys, "log", "a")).toBe("add");
    expect(keyTakenBy(keys, "log", "n")).toBeNull();
    expect(keyTakenBy(keys, "go:series", "s")).toBe("go:stats");
    expect(keyTakenBy(keys, "log", "s")).toBeNull();
    expect(keyTakenBy(keys, "log", "")).toBeNull();
  });

  it("drop a change put back to the usual key", () => {
    expect(withShortcutKey({ add: "a" }, "add", "n")).toEqual({});
    expect(withShortcutKey({}, "log", "")).toEqual({ log: "" });
  });

  it("are saved through preferences, cleaned the same way", () => {
    expect(parsePreferences({}).shortcutKeys).toEqual({});
    expect(cleanPreferencesPatch({ shortcutKeys: { add: "a", log: "a", theme: "T" } })).toEqual({
      shortcutKeys: { theme: "T" },
    });
  });
});
