import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keepCardHeights, restoreCardHeights } from "@/lib/card-heights";

/** A card as tall as it is told to be, that remembers its stand-in height. */
const card = (height: number) => ({
  getBoundingClientRect: () => ({ height }),
  style: { containIntrinsicBlockSize: "" },
});
type Card = ReturnType<typeof card>;

let shown: Card[] = [];
let changed: () => void = () => {};
let watching = 0;
const standIns = () => shown.map((c) => c.style.containIntrinsicBlockSize);

/** Another page, with cards not drawn yet (all a guessed 252 high). */
const open = (href: string, cards: Card[]) => {
  const [pathname, search] = href.split("?");
  vi.stubGlobal("window", { location: { pathname, search: search ? `?${search}` : "" }, setTimeout, clearTimeout });
  shown = cards;
};
const undrawn = (n: number) => Array.from({ length: n }, () => card(252));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("document", { body: {}, querySelectorAll: () => shown });
  vi.stubGlobal(
    "MutationObserver",
    class {
      constructor(callback: () => void) {
        changed = () => watching > 0 && callback();
      }
      observe() {
        watching++;
      }
      disconnect() {
        watching--;
      }
    },
  );
});
afterEach(() => {
  vi.runAllTimers();
  expect(watching).toBe(0);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("card heights", () => {
  it("gives the cards of a page gone back to the heights they had", () => {
    open("/authors", [card(295), card(239), card(271)]);
    keepCardHeights();
    open("/books/1", []);
    open("/authors", undrawn(4));
    restoreCardHeights("/authors");
    // The fourth wasn't there before: it keeps the stylesheet's guess.
    expect(standIns()).toEqual(["auto 295px", "auto 239px", "auto 271px", ""]);
  });

  it("waits for a page that is drawn a moment later, and leaves the one before it alone", () => {
    open("/books?shelf=READ", [card(400), card(410)]);
    keepCardHeights();
    open("/books/1", undrawn(2));
    restoreCardHeights("/books?shelf=READ");
    changed();
    expect(standIns()).toEqual(["", ""]);
    open("/books?shelf=READ", undrawn(1));
    changed();
    expect(standIns()).toEqual(["auto 400px"]);
    // More of the page arrives.
    shown.push(card(252));
    changed();
    expect(standIns()).toEqual(["auto 400px", "auto 410px"]);
  });

  it("has nothing to give a page not left before, or left without cards", () => {
    open("/series", []);
    keepCardHeights();
    open("/series", undrawn(2));
    restoreCardHeights("/series");
    expect(standIns()).toEqual(["", ""]);
    expect(watching).toBe(0);
  });

  it("stops watching after a while, and when another page is gone back to", () => {
    open("/quotes", [card(120)]);
    keepCardHeights();
    restoreCardHeights("/quotes");
    restoreCardHeights("/quotes");
    expect(watching).toBe(1);
    vi.advanceTimersByTime(5_000);
    expect(watching).toBe(0);
  });

  it("remembers the last twenty pages", () => {
    for (let i = 0; i < 21; i++) {
      open(`/books?page=${i}`, [card(300 + i)]);
      keepCardHeights();
    }
    open("/books?page=0", undrawn(1));
    restoreCardHeights("/books?page=0");
    expect(standIns()).toEqual([""]);
    open("/books?page=1", undrawn(1));
    restoreCardHeights("/books?page=1");
    expect(standIns()).toEqual(["auto 301px"]);
  });
});
