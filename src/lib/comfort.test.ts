import { describe, expect, it } from "vitest";
import {
  ACCOUNT_TEXT_PX,
  COMFORT_INIT_SCRIPT,
  COMFORT_LIMITS,
  COMFORT_STOPS,
  USUAL_COMFORT,
  comfortStop,
  leadingWords,
  parseComfort,
  shownComfort,
  textSizeWords,
  trackingWords,
} from "@/lib/comfort";

const parse = (value: unknown) => parseComfort(JSON.stringify(value), COMFORT_LIMITS);

/** Just enough of a page for the pre-paint script. */
function fakePage(stored: string | null) {
  const attrs = new Map<string, string>();
  const props = new Map<string, string>();
  const listeners: ((e: { key: string; newValue: string | null }) => void)[] = [];
  const document = {
    documentElement: {
      setAttribute: (name: string, value: string) => void attrs.set(name, value),
      removeAttribute: (name: string) => void attrs.delete(name),
      style: {
        setProperty: (name: string, value: string) => void props.set(name, value),
        removeProperty: (name: string) => void props.delete(name),
      },
    },
  };
  const localStorage = { getItem: (key: string) => (key === "myreads-comfort" ? stored : null) };
  const window = { addEventListener: (_: string, fn: (typeof listeners)[number]) => void listeners.push(fn) };
  new Function("document", "localStorage", "window", COMFORT_INIT_SCRIPT)(document, localStorage, window);
  const storage = (key: string, newValue: string | null) => listeners.forEach((fn) => fn({ key, newValue }));
  return { attrs, props, storage };
}

describe("reading comfort", () => {
  it("reads what it stored, and nothing else", () => {
    expect(parse({ px: 18, leading: 1.1, tracking: 0.01 })).toEqual({ px: 18, leading: 1.1, tracking: 0.01 });
    expect(parseComfort(null, COMFORT_LIMITS)).toBeNull();
    expect(parseComfort("{not json", COMFORT_LIMITS)).toBeNull();
    expect(parse([18, 1, 0])).toBeNull();
    expect(parse({ px: 18, leading: 1 })).toBeNull();
    expect(parse({ px: "18", leading: 1, tracking: 0 })).toBeNull();
    expect(parse({ px: Number.NaN, leading: 1, tracking: 0 })).toBeNull();
  });

  it("keeps values within bounds and on their steps", () => {
    expect(parse({ px: 99, leading: 0.1, tracking: -1 })).toEqual({ px: 26, leading: 0.9, tracking: 0 });
    expect(parse({ px: 17.4, leading: 1.07, tracking: 0.033 })).toEqual({ px: 17, leading: 1.05, tracking: 0.03 });
  });

  it("has stops a slider can show as they are, from small to large", () => {
    for (const stop of COMFORT_STOPS) expect(parse(stop.comfort)).toEqual(stop.comfort);
    const sizes = COMFORT_STOPS.map((s) => s.comfort.px);
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
    expect(new Set(COMFORT_STOPS.map((s) => s.name)).size).toBe(COMFORT_STOPS.length);
    expect(COMFORT_STOPS.find((s) => s.name === "Usual")?.comfort).toEqual(USUAL_COMFORT);
  });

  it("finds the stop a setting is, or the nearest by text size", () => {
    expect(comfortStop(COMFORT_STOPS[4].comfort)).toBe(4);
    expect(comfortStop({ px: 19, leading: 1, tracking: 0 })).toBe(3);
    expect(comfortStop({ px: 26, leading: 1.5, tracking: 0.1 })).toBe(COMFORT_STOPS.length - 1);
  });

  it("shows the account's text size until this device has its own", () => {
    expect(shownComfort(null, "larger")).toEqual({ ...USUAL_COMFORT, px: ACCOUNT_TEXT_PX.larger });
    expect(shownComfort(null, "unknown")).toEqual(USUAL_COMFORT);
    const own = { px: 22, leading: 1.2, tracking: 0.02 };
    expect(shownComfort(own, "normal")).toBe(own);
  });

  it("says its values in words", () => {
    expect(textSizeWords(18)).toBe("113%");
    expect(leadingWords(1)).toBe("Usual");
    expect(leadingWords(1.25)).toBe("125%");
    expect(trackingWords(0)).toBe("None");
    expect(trackingWords(0.02)).toBe("+2%");
  });
});

describe("the reading comfort pre-paint script", () => {
  it("puts this device's setting on <html> before the first paint", () => {
    const page = fakePage(JSON.stringify({ px: 20, leading: 1.15, tracking: 0.01 }));
    expect(page.attrs.has("data-comfort")).toBe(true);
    expect(page.attrs.has("data-comfort-spaced")).toBe(true);
    expect(page.props.get("--comfort-scale")).toBe("1.25");
    expect(page.props.get("--comfort-leading")).toBe("1.15");
    expect(page.props.get("--comfort-tracking")).toBe("0.01em");
  });

  it("leaves <html> alone without one, and letter spacing off without any", () => {
    expect(fakePage(null).attrs.size).toBe(0);
    expect(fakePage("rubbish").props.size).toBe(0);
    const plain = fakePage(JSON.stringify({ px: 18, leading: 1, tracking: 0 }));
    expect(plain.attrs.has("data-comfort")).toBe(true);
    expect(plain.attrs.has("data-comfort-spaced")).toBe(false);
  });

  it("follows another tab changing it", () => {
    const page = fakePage(null);
    page.storage("myreads-comfort", JSON.stringify({ px: 24, leading: 1.25, tracking: 0.02 }));
    expect(page.props.get("--comfort-scale")).toBe("1.5");
    page.storage("myreads-theme", "dracula");
    expect(page.props.get("--comfort-scale")).toBe("1.5");
    page.storage("myreads-comfort", null);
    expect(page.attrs.size).toBe(0);
    expect(page.props.size).toBe(0);
  });
});
