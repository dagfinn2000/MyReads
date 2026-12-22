import { describe, expect, it } from "vitest";
import {
  busyMessage,
  firstOf,
  takeRestoreTurn,
  tooManyJsonValues,
  withinBudget,
  zipEntriesAtMost,
} from "@/lib/restore-limits";

/**
 * The limits a restore checks before it reads a backup: they must refuse
 * what was written to hold the server up, at once, and never a real
 * library.
 */

const bytes = (text: string) => new TextEncoder().encode(text);

describe("tooManyJsonValues", () => {
  it("counts what opens or separates a value", () => {
    expect(tooManyJsonValues(bytes('{"a":[1,2]}'), 4)).toBe(false); // { : [ ,
    expect(tooManyJsonValues(bytes('{"a":[1,2,3]}'), 4)).toBe(true);
  });

  it("lets a real library through and stops a file of empty objects", () => {
    const real = JSON.stringify({
      books: Array.from({ length: 2000 }, (_, i) => ({
        title: `Book ${i}`,
        authors: ["Someone"],
        progress: Array.from({ length: 10 }, (_, k) => ({ page: k * 30, date: "2020-01-01" })),
      })),
    });
    expect(tooManyJsonValues(bytes(real), 200_000)).toBe(false);
    expect(tooManyJsonValues(bytes(`[${"{},".repeat(100_000)}{}]`), 200_000)).toBe(true);
  });

  it("stops counting at the limit, so a huge file costs no more", () => {
    const huge = new Uint8Array(50_000_000).fill(0x2c);
    const started = performance.now();
    expect(tooManyJsonValues(huge, 1000)).toBe(true);
    expect(performance.now() - started).toBeLessThan(50);
  });
});

describe("zipEntriesAtMost", () => {
  const header = [0x50, 0x4b, 0x01, 0x02];

  it("counts central directory headers anywhere in the zip", () => {
    const zip = new Uint8Array([1, ...header, 9, 9, ...header, ...header, 0x50, 0x4b]);
    expect(zipEntriesAtMost(zip)).toBe(3);
  });

  it("stops at the limit", () => {
    const many = new Uint8Array(Array.from({ length: 1000 }, () => header).flat());
    expect(zipEntriesAtMost(many, 10)).toBe(10);
  });

  it("reads a view into a larger buffer only where it points", () => {
    const backing = new Uint8Array([...header, 0, ...header, 0, ...header]);
    expect(zipEntriesAtMost(backing.subarray(5))).toBe(2);
  });
});

describe("withinBudget", () => {
  it("takes a value of ordinary settings", () => {
    expect(
      withinBudget({
        findLinks: [{ name: "Library", url: "https://example.org/?q={isbn}" }],
        customFields: Array.from({ length: 20 }, (_, i) => ({ id: `f${i}`, options: ["a", "b"] })),
      }),
    ).toBe(true);
  });

  it("refuses a list with more entries than the budget", () => {
    expect(withinBudget({ findLinks: new Array(1_000_000).fill({ name: "n", url: "https://[" }) })).toBe(false);
  });

  it("refuses an object with too many keys, and too much text", () => {
    const keys = Object.fromEntries(Array.from({ length: 30_000 }, (_, i) => [`k${i}`, 1]));
    expect(withinBudget(keys)).toBe(false);
    expect(withinBudget({ css: "x".repeat(2_000_000) })).toBe(false);
  });

  it("refuses deep nesting without walking all of it", () => {
    let deep: unknown = 1;
    for (let i = 0; i < 100_000; i++) deep = [deep];
    expect(withinBudget(deep)).toBe(false);
  });

  it("answers at once however big the value is", () => {
    const huge = new Array(5_000_000).fill(0);
    const started = performance.now();
    expect(withinBudget(huge)).toBe(false);
    expect(performance.now() - started).toBeLessThan(20);
  });
});

describe("firstOf", () => {
  it("cuts a long list and leaves anything else alone", () => {
    expect(firstOf(2)([1, 2, 3])).toEqual([1, 2]);
    expect(firstOf(5)([1, 2, 3])).toEqual([1, 2, 3]);
    expect(firstOf(2)("abc")).toBe("abc");
    expect(firstOf(2)(null)).toBeNull();
  });
});

describe("takeRestoreTurn", () => {
  it("gives one account one turn at a time", () => {
    const turn = takeRestoreTurn("acct-1", { big: false });
    expect(typeof turn).toBe("object");
    expect(takeRestoreTurn("acct-1", { big: false })).toBe("account");
    expect(takeRestoreTurn("acct-1", { big: true })).toBe("account");
    (turn as { release: () => void }).release();
    const again = takeRestoreTurn("acct-1", { big: false });
    expect(typeof again).toBe("object");
    (again as { release: () => void }).release();
  });

  it("lets one big restore run on the server, beside small imports", () => {
    const big = takeRestoreTurn("acct-a", { big: true }) as { release: () => void };
    expect(takeRestoreTurn("acct-b", { big: true })).toBe("server");
    const small = takeRestoreTurn("acct-b", { big: false }) as { release: () => void };
    expect(typeof small).toBe("object");
    small.release();
    big.release();
    const next = takeRestoreTurn("acct-b", { big: true }) as { release: () => void };
    expect(typeof next).toBe("object");
    next.release();
  });

  it("releases once, however often it is called", () => {
    const first = takeRestoreTurn("acct-x", { big: true }) as { release: () => void };
    first.release();
    const second = takeRestoreTurn("acct-x", { big: true }) as { release: () => void };
    first.release(); // must not free the second turn
    expect(takeRestoreTurn("acct-x", { big: false })).toBe("account");
    expect(takeRestoreTurn("acct-y", { big: true })).toBe("server");
    second.release();
  });

  it("says why there's no turn", () => {
    expect(busyMessage("account")).toMatch(/already running for this account/);
    expect(busyMessage("server")).toMatch(/another backup/);
  });
});
