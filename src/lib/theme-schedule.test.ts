import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CLOCK_HOURS,
  THEME_INIT_SCRIPT,
  parseThemeSetting,
  rawSettingIds,
  repairThemeSetting,
  scheduledThemeId,
  serializeThemeSetting,
  themeSettingIds,
} from "@/lib/themes";

const at = (hour: number, day = 19) => new Date(2026, 11, day, hour, 30);

describe("themes that change by themselves", () => {
  it("reads and writes a theme for each time of day", () => {
    const raw = "clock:sepia-light:light:dracula:night-light";
    const setting = parseThemeSetting(raw);
    expect(setting).toEqual({ kind: "clock", morning: "sepia-light", day: "light", evening: "dracula", night: "night-light" });
    expect(serializeThemeSetting(setting!)).toBe(raw);
    expect(themeSettingIds(setting!)).toEqual(["sepia-light", "light", "dracula", "night-light"]);
    expect(rawSettingIds(raw)).toEqual(["sepia-light", "light", "dracula", "night-light"]);
    // Four themes that all exist, no more and no fewer.
    expect(parseThemeSetting("clock:light:dark:dracula")).toBeNull();
    expect(parseThemeSetting("clock:light:dark:dracula:light:dark")).toBeNull();
    expect(parseThemeSetting("clock:light:dark:nope:dark")).toBeNull();
    // Own themes count.
    const own = [{ id: "own-abcdefgh", mode: "dark" as const, page: "#101010" }];
    expect(parseThemeSetting("clock:light:light:own-abcdefgh:dark", own)?.kind).toBe("clock");
  });

  it("reads and writes a favourite a day, dropping themes since gone", () => {
    expect(parseThemeSetting("daily:dracula,pebble,sage")).toEqual({ kind: "daily", ids: ["dracula", "pebble", "sage"] });
    expect(parseThemeSetting("daily:dracula,gone,pebble,dracula")).toEqual({ kind: "daily", ids: ["dracula", "pebble"] });
    expect(parseThemeSetting("daily:dracula,gone")).toEqual({ kind: "fixed", id: "dracula" });
    expect(parseThemeSetting("daily:gone")).toBeNull();
    expect(serializeThemeSetting({ kind: "daily", ids: ["dracula", "pebble"] })).toBe("daily:dracula,pebble");
  });

  it("wears the theme for the time of day by the device's clock", () => {
    const raw = "clock:sepia-light:light:dracula:night-light";
    expect(CLOCK_HOURS).toEqual({ morning: 6, day: 11, evening: 17, night: 21 });
    const worn = (h: number) => scheduledThemeId(raw, at(h));
    expect([0, 5, 6, 10, 11, 16, 17, 20, 21, 23].map(worn)).toEqual([
      "night-light",
      "night-light",
      "sepia-light",
      "sepia-light",
      "light",
      "light",
      "dracula",
      "dracula",
      "night-light",
      "night-light",
    ]);
    expect(scheduledThemeId("dracula", at(9))).toBeNull();
    expect(scheduledThemeId("auto:light:dark", at(9))).toBeNull();
  });

  it("wears each favourite in turn, a new one each day from midnight", () => {
    const raw = "daily:dracula,pebble,sage";
    const days = [17, 18, 19, 20, 21, 22].map((d) => scheduledThemeId(raw, at(10, d)));
    expect(new Set(days.slice(0, 3)).size).toBe(3);
    expect(days.slice(3)).toEqual(days.slice(0, 3));
    // The same all day, from just after midnight to just before the next.
    expect(scheduledThemeId(raw, new Date(2026, 11, 19, 0, 1))).toBe(scheduledThemeId(raw, new Date(2026, 11, 19, 23, 59)));
    expect(scheduledThemeId(raw, new Date(2026, 11, 19, 23, 59))).not.toBe(scheduledThemeId(raw, new Date(2026, 11, 20, 0, 1)));
  });

  it("puts a setting right when one of its themes is gone", () => {
    expect(repairThemeSetting("clock:gone:light:gone:dracula")).toEqual({
      kind: "clock",
      morning: "light",
      day: "light",
      evening: "dark",
      night: "dracula",
    });
    expect(repairThemeSetting("auto:gone:dracula")).toEqual({ kind: "auto", light: "light", dark: "dracula" });
    expect(repairThemeSetting("daily:gone,pebble,sage")).toEqual({ kind: "daily", ids: ["pebble", "sage"] });
    expect(repairThemeSetting("gone")).toBeNull();
    expect(repairThemeSetting("dracula")).toEqual({ kind: "fixed", id: "dracula" });
  });
});

/** Just enough of a page for the pre-paint script. */
function fakePage(attrs: Record<string, string>) {
  const html = new Map(Object.entries(attrs));
  const classes = new Set<string>();
  const element = (map: Map<string, string>) => ({
    getAttribute: (name: string) => map.get(name) ?? null,
    setAttribute: (name: string, value: string) => void map.set(name, String(value)),
    removeAttribute: (name: string) => void map.delete(name),
  });
  const document = {
    documentElement: {
      ...element(html),
      get className() {
        return [...classes].join(" ");
      },
      classList: { toggle: (name: string, on: boolean) => void (on ? classes.add(name) : classes.delete(name)) },
    },
    querySelector: () => null,
    createElement: () => element(new Map()),
    head: { appendChild: () => {} },
  };
  const storage = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
  };
  const window = { matchMedia: () => ({ matches: false, addEventListener: () => {} }) };
  new Function("document", "localStorage", "window", "location", THEME_INIT_SCRIPT)(document, localStorage, window, {
    pathname: "/books",
  });
  return { html, classes, storage };
}

describe("the pre-paint script with a theme that changes by itself", () => {
  afterEach(() => vi.useRealTimers());

  it("wears the one for now before the first paint, and keeps the setting", () => {
    const raw = "clock:sepia-light:light:dracula:night-light";
    vi.useFakeTimers();
    vi.setSystemTime(at(18));
    const evening = fakePage({ "data-theme-schedule": raw });
    expect(evening.html.get("data-theme")).toBe("dracula");
    expect(evening.classes.has("dark")).toBe(true);
    expect(evening.html.get("data-theme-schedule")).toBe(raw);
    expect(evening.html.get("data-theme-account")).toBe(raw);
    expect(evening.storage.get("myreads-theme")).toBe(raw);

    vi.setSystemTime(at(8));
    const morning = fakePage({ "data-theme-schedule": raw });
    expect(morning.html.get("data-theme")).toBe("sepia-light");
    expect(morning.classes.has("dark")).toBe(false);
  });

  it("passes over a schedule naming a theme that's gone", () => {
    const page = fakePage({ "data-theme-schedule": "clock:light:light:gone:dark" });
    expect(page.html.get("data-theme")).toBe("light");
    expect(page.html.get("data-theme-account")).toBe("light");
  });

  it("wears today's favourite", () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(12));
    const page = fakePage({ "data-theme-schedule": "daily:dracula,pebble,sage" });
    expect(page.html.get("data-theme")).toBe(scheduledThemeId("daily:dracula,pebble,sage", at(12)));
  });
});
