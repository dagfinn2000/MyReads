import { describe, expect, it } from "vitest";
import { LOOK_KEYS } from "@/lib/looks";
import {
  LOOK_KEY_LABELS,
  MAX_LOOK_HISTORY,
  MERGE_MS,
  describeChange,
  lookChange,
  parseLookHistory,
  recordChange,
  redoSteps,
  themeSettingWords,
  undoSteps,
  type LookHistory,
} from "./look-history";

const EMPTY: LookHistory = { back: [], forward: [] };
const now = { theme: "light", prefs: { accent: "theme", corners: "default", cardStyle: "cards" } } as const;

/** Changes made one after another, a minute apart. */
function made(...changes: Parameters<typeof lookChange>[1][]) {
  let history = EMPTY;
  let state = { theme: now.theme as string, prefs: { ...now.prefs } as Record<string, unknown> };
  changes.forEach((after, i) => {
    const change = lookChange(state as never, after, 60_000 * (i + 1));
    if (change) history = recordChange(history, change);
    state = { theme: after.theme ?? state.theme, prefs: { ...state.prefs, ...after.prefs } };
  });
  return history;
}

describe("a change to the look", () => {
  it("keeps only what changed, before and after", () => {
    const change = lookChange(now as never, { theme: "midnight", prefs: { accent: "rose", corners: "default" } as never }, 5);
    expect(change).toEqual({
      at: 5,
      keys: ["accent"],
      before: { theme: "light", prefs: { accent: "theme" } },
      after: { theme: "midnight", prefs: { accent: "rose" } },
    });
  });

  it("is nothing when nothing changed, or only settings outside the look", () => {
    expect(lookChange(now as never, { theme: "light" })).toBeNull();
    expect(lookChange(now as never, { prefs: { corners: "default" } as never })).toBeNull();
    expect(lookChange(now as never, { prefs: { timeZone: "Europe/Oslo" } as never })).toBeNull();
  });
});

describe("the look's history", () => {
  it("goes back one change at a time, newest first, and forward again", () => {
    const history = made({ theme: "midnight" }, { prefs: { accent: "rose" } as never }, { theme: "terminal" });
    expect(history.back).toHaveLength(3);
    const one = undoSteps(history, 1)!;
    expect(one.put).toEqual({ theme: "midnight" });
    const two = undoSteps(one.history, 1)!;
    expect(two.put).toEqual({ prefs: { accent: "theme" } });
    expect(two.history.forward.map((c) => c.after)).toEqual([{ prefs: { accent: "rose" } }, { theme: "terminal" }]);
    const again = redoSteps(two.history)!;
    expect(again.put).toEqual({ prefs: { accent: "rose" } });
    expect(again.history.back).toHaveLength(2);
    expect(redoSteps(again.history)!.put).toEqual({ theme: "terminal" });
  });

  it("goes back to before any change in one go, the oldest's before winning", () => {
    const history = made({ theme: "midnight" }, { prefs: { accent: "rose" } as never }, { theme: "terminal" });
    const jump = undoSteps(history, 3)!;
    expect(jump.put).toEqual({ theme: "light", prefs: { accent: "theme" } });
    expect(jump.history.back).toEqual([]);
    // Redone in one go too, the newest's after winning.
    expect(redoSteps(jump.history, 3)!.put).toEqual({ theme: "terminal", prefs: { accent: "rose" } });
    expect(redoSteps(jump.history, 3)!.history).toEqual(history);
    expect(undoSteps(EMPTY, 1)).toBeNull();
    expect(redoSteps(history)).toBeNull();
  });

  it("forgets what was gone back over once something new changes", () => {
    const history = made({ theme: "midnight" }, { theme: "terminal" });
    const back = undoSteps(history, 1)!.history;
    const change = lookChange({ theme: "midnight", prefs: {} }, { prefs: { corners: "square" } as never }, 10 * 60_000);
    expect(recordChange(back, change!).forward).toEqual([]);
  });

  it("makes one step of the same setting changed again a moment later", () => {
    const first = lookChange(now as never, { prefs: { accent: "rose" } as never }, 1000)!;
    const second = lookChange({ ...now, prefs: { ...now.prefs, accent: "rose" } } as never, { prefs: { accent: "teal" } as never }, 1000 + MERGE_MS - 1)!;
    const history = recordChange(recordChange(EMPTY, first), second);
    expect(history.back).toHaveLength(1);
    expect(history.back[0].before).toEqual({ prefs: { accent: "theme" } });
    expect(history.back[0].after).toEqual({ prefs: { accent: "teal" } });
    // Later than that, a step of its own.
    const later = { ...second, at: 1000 + MERGE_MS * 3 };
    expect(recordChange(recordChange(EMPTY, first), later).back).toHaveLength(2);
    // Changed back to how it was: no step at all.
    const undone = lookChange({ ...now, prefs: { ...now.prefs, accent: "rose" } } as never, { prefs: { accent: "theme" } as never }, 2000)!;
    expect(recordChange(recordChange(EMPTY, first), undone).back).toEqual([]);
  });

  it("never makes one step of two looks put on", () => {
    const a = lookChange(now as never, { theme: "kyoto" }, 1000, "Kyoto")!;
    const b = lookChange({ ...now, theme: "kyoto" } as never, { theme: "nordic" }, 1500, "Nordic")!;
    expect(recordChange(recordChange(EMPTY, a), b).back).toHaveLength(2);
  });

  it("keeps the last forty changes", () => {
    let history = EMPTY;
    for (let i = 0; i < MAX_LOOK_HISTORY + 5; i++) {
      history = recordChange(history, lookChange({ theme: `t${i}`, prefs: {} }, { theme: `t${i + 1}` }, i * MERGE_MS * 2, `Look ${i}`)!);
    }
    expect(history.back).toHaveLength(MAX_LOOK_HISTORY);
    expect(history.back[0].look).toBe(`Look ${MAX_LOOK_HISTORY + 4}`);
  });

  it("reads what it stored, and nothing malformed", () => {
    const history = made({ theme: "midnight" });
    expect(parseLookHistory(JSON.stringify(history))).toEqual(history);
    expect(parseLookHistory(null)).toEqual(EMPTY);
    expect(parseLookHistory("{nope")).toEqual(EMPTY);
    expect(parseLookHistory(JSON.stringify({ back: [{ at: "x" }, null], forward: [] }))).toEqual(EMPTY);
  });
});

describe("describing a change", () => {
  const names: Record<string, string> = { midnight: "Midnight", "sepia-light": "Sepia Light", "night-light": "Night Light" };
  const words = (setting: string) => themeSettingWords(setting, (id) => names[id] ?? id);

  it("names a look, the theme and the settings", () => {
    expect(describeChange(lookChange(now as never, { theme: "midnight" }, 0, "Kyoto")!, words)).toBe("Wore Kyoto");
    expect(describeChange(lookChange(now as never, { theme: "midnight" })!, words)).toBe("Theme: Midnight");
    expect(describeChange(lookChange(now as never, { theme: "auto:sepia-light:night-light" })!, words)).toBe(
      "Theme: Sepia Light by day, Night Light by night",
    );
    expect(describeChange(lookChange(now as never, { prefs: { accent: "rose" } as never })!, words)).toBe("Accent colour");
    expect(
      describeChange(lookChange(now as never, { prefs: { accent: "rose", corners: "square", cardStyle: "flat" } as never })!, words),
    ).toBe("Accent colour, Cards and Corners");
  });

  it("has a name for every look setting", () => {
    for (const key of LOOK_KEYS) expect(LOOK_KEY_LABELS[key]).toBeTruthy();
  });
});
