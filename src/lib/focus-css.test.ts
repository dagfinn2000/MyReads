import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) =>
  readFileSync(path.resolve(__dirname, "../app", file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const globals = read("globals.css");
const restyles = read("restyles.css");
const rules = (css: string) => [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector: selector.trim(), body }));

describe("the keyboard focus ring", () => {
  it("rings what the keyboard is on in the theme's accent, ahead of the themes", () => {
    // --primary is tested at 4.5:1 on every theme's page (themes.test.ts),
    // so a ring in it always shows. Placed before the themes so a theme
    // that draws focus its own way still can.
    const ring = rules(globals).find(({ selector }) => selector.includes(':focus-visible:not([tabindex="-1"])'));
    expect(ring?.body).toMatch(/outline:\s*2px solid var\(--primary\)/);
    expect(globals.indexOf(':focus-visible:not([tabindex="-1"])')).toBeLessThan(globals.indexOf(".theme-is-"));
  });

  it("draws it inside menu choices and rows that would cut it off", () => {
    const inside = rules(globals).find(({ selector }) => selector.includes("[data-focus-inside] :focus-visible"));
    expect(inside?.selector).toContain('[role="option"]:focus-visible');
    expect(inside?.selector).toContain('[role="menuitem"]:focus-visible');
    expect(inside?.body).toMatch(/outline-offset:\s*-2px/);
  });

  it("is never just taken away: a theme that hides it draws its own", () => {
    // Before the ring above, 118 of the 204 themes showed nothing (or a
    // faint grey halo) on a focused control. A theme may swap the outline
    // for a glow, a border or a fill, in the same rule.
    const bare: string[] = [];
    for (const [file, css] of [["globals.css", globals], ["restyles.css", restyles]] as const) {
      for (const { selector, body } of rules(css)) {
        if (!selector.includes(":focus-visible") || !/outline(-style)?:\s*(none|0)\b/.test(body)) continue;
        if (/box-shadow|border(-[a-z]+)?-color|border:|background|text-decoration/.test(body)) continue;
        bare.push(`${file}: ${selector}`);
      }
    }
    expect(bare).toEqual([
      // Its thumb gets the ring (the next rule).
      'restyles.css: .theme-is-hyprland button[role="switch"]:focus-visible',
      // The window's gradient border lights up (the rule before).
      'restyles.css: .theme-is-hyprland .surface:not([data-slot="card"]):focus-visible',
    ]);
  });
});
