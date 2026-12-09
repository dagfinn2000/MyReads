import { describe, expect, it } from "vitest";
import type { KeyboardEvent } from "react";
import { radioGroupKeyDown, rovingTabIndex } from "@/lib/radio-group";

/** A row of stand-in radios, the second one chosen, and what happened. */
function row(count = 4, checked = 1) {
  const log: string[] = [];
  const radios = Array.from({ length: count }, (_, i) => ({
    i,
    contains: (n: unknown) => n === radios[i],
    focus: () => log.push(`focus ${i}`),
    click: () => log.push(`click ${i}`),
    getAttribute: (name: string) => (name === "aria-checked" ? String(i === checked) : null),
  }));
  const press = (key: string, from = checked, mods: Partial<KeyboardEvent> = {}) => {
    let prevented = false;
    radioGroupKeyDown({
      key,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      ...mods,
      target: radios[from],
      currentTarget: { querySelectorAll: () => radios },
      preventDefault: () => (prevented = true),
    } as unknown as KeyboardEvent<HTMLElement>);
    return prevented;
  };
  return { log, press };
}

describe("radioGroupKeyDown", () => {
  it("moves the choice with the arrows, round the ends", () => {
    const { log, press } = row();
    expect(press("ArrowRight")).toBe(true);
    expect(press("ArrowDown")).toBe(true);
    expect(press("ArrowLeft", 0)).toBe(true);
    expect(press("ArrowUp", 0)).toBe(true);
    expect(log).toEqual(["focus 2", "click 2", "focus 2", "click 2", "focus 3", "click 3", "focus 3", "click 3"]);
  });

  it("goes to the first and last with Home and End", () => {
    const { log, press } = row();
    press("Home", 2);
    press("End");
    expect(log).toEqual(["focus 0", "click 0", "focus 3", "click 3"]);
  });

  it("only focuses a radio that is already chosen", () => {
    const { log, press } = row(4, 1);
    press("ArrowRight", 0);
    expect(log).toEqual(["focus 1"]);
  });

  it("leaves other keys, and arrows with a modifier, to the page", () => {
    const { log, press } = row();
    expect(press("Enter")).toBe(false);
    expect(press("ArrowRight", 1, { altKey: true })).toBe(false);
    expect(log).toEqual([]);
  });
});

describe("rovingTabIndex", () => {
  it("lets Tab stop on the chosen radio only", () => {
    expect([true, false, false].map((c, i) => rovingTabIndex(c, i === 0, true))).toEqual([0, -1, -1]);
    expect([false, false, true].map((c, i) => rovingTabIndex(c, i === 0, true))).toEqual([-1, -1, 0]);
  });

  it("stops on the first while nothing is chosen", () => {
    expect([false, false].map((c, i) => rovingTabIndex(c, i === 0, false))).toEqual([0, -1]);
  });
});
