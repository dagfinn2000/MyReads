import { LOOK_KEYS, type LookKey, type LookPrefs } from "@/lib/looks";

/**
 * Look history: every change to the look made in this browser (the theme,
 * any of the look's settings, a look put on), so any of them can be undone
 * and redone, one at a time or back to a point. Each change keeps only
 * what it changed, before and after, so going back puts back just that and
 * leaves the rest as it is. Kept in localStorage: it's this device's
 * history, of what was changed here.
 *
 * The stacks are plain data, worked on by pure functions (undoSteps,
 * redoStep) that tests can drive; lib/wear-look.ts puts a step on.
 */

export const LOOK_HISTORY_KEY = "myreads-look-history";

/** Sent on window when the history changes in this tab; `detail` says why,
 *  for the notice at the foot of the page (components/look-undo.tsx). */
export const LOOK_HISTORY_EVENT = "myreads:look-history";

/** The most changes kept to go back through. */
export const MAX_LOOK_HISTORY = 40;

/** Changes to the same settings this close together are one step: a
 *  slider dragged, or a colour tried and tried again. */
export const MERGE_MS = 4000;

/** Part of the look: the theme setting as stored, and settings. */
export type LookDiff = { theme?: string; prefs?: Partial<LookPrefs> };

export type LookChange = {
  /** When it was made (last changed, for one made in several goes). */
  at: number;
  /** What it was: a look put on, by name; else the settings changed,
   *  and whether the theme was. */
  look?: string;
  keys?: LookKey[];
  before: LookDiff;
  after: LookDiff;
};

/** Changes to go back through (`back`, newest first) and ones gone back
 *  over, to redo (`forward`, next first). */
export type LookHistory = { back: LookChange[]; forward: LookChange[] };

export type LookHistoryNews = { kind: "undo" | "redo" | "record"; change: LookChange; count?: number };

const EMPTY: LookHistory = { back: [], forward: [] };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The change from `before` to `after`, or null when nothing changed. Only
 * look settings count, and only those that differ.
 */
export function lookChange(
  before: { theme: string; prefs: Partial<LookPrefs> },
  after: { theme?: string; prefs?: Partial<LookPrefs> },
  at = Date.now(),
  look?: string,
): LookChange | null {
  const out: LookChange = { at, before: {}, after: {} };
  if (look) out.look = look;
  if (after.theme !== undefined && after.theme !== before.theme) {
    out.before.theme = before.theme;
    out.after.theme = after.theme;
  }
  const keys = LOOK_KEYS.filter((k) => after.prefs && k in after.prefs && !same(after.prefs[k], before.prefs[k]));
  if (keys.length > 0) {
    out.keys = keys;
    out.before.prefs = Object.fromEntries(keys.map((k) => [k, before.prefs[k]])) as Partial<LookPrefs>;
    out.after.prefs = Object.fromEntries(keys.map((k) => [k, after.prefs![k]])) as Partial<LookPrefs>;
  }
  return out.before.theme === undefined && !out.keys ? null : out;
}

/** Whether `a` and `b` change the same things, to make one step of. */
function sameKind(a: LookChange, b: LookChange): boolean {
  return !a.look && !b.look && (a.before.theme === undefined) === (b.before.theme === undefined) && same(a.keys, b.keys);
}

/**
 * `history` with `change` made: on the back stack (one step with the last
 * if it changed the same things a moment ago), and nothing left to redo.
 */
export function recordChange(history: LookHistory, change: LookChange): LookHistory {
  const [last, ...rest] = history.back;
  if (last && sameKind(last, change) && change.at - last.at < MERGE_MS) {
    const merged = { ...last, at: change.at, after: change.after };
    // Back where it started: no step at all.
    const back = same(merged.before, merged.after) ? rest : [merged, ...rest];
    return { back, forward: [] };
  }
  return { back: [change, ...history.back].slice(0, MAX_LOOK_HISTORY), forward: [] };
}

/** Several changes' diffs as one: where two set the same thing, `later`
 *  in the list wins. */
function combine(diffs: LookDiff[]): LookDiff {
  const out: LookDiff = {};
  for (const d of diffs) {
    if (d.theme !== undefined) out.theme = d.theme;
    if (d.prefs) out.prefs = { ...out.prefs, ...d.prefs };
  }
  return out;
}

/**
 * Going back `count` changes: what to put on (each one's before, the
 * oldest winning) and the history after, with them ready to redo.
 */
export function undoSteps(history: LookHistory, count: number): { history: LookHistory; put: LookDiff } | null {
  const n = Math.min(count, history.back.length);
  if (n <= 0) return null;
  const undone = history.back.slice(0, n);
  return {
    put: combine(undone.map((c) => c.before)),
    history: { back: history.back.slice(n), forward: [...undone.reverse(), ...history.forward] },
  };
}

/** Redoing the `count` changes last gone back over: each one's after, the
 *  newest winning. */
export function redoSteps(
  history: LookHistory,
  count = 1,
): { history: LookHistory; put: LookDiff; change: LookChange } | null {
  const n = Math.min(count, history.forward.length);
  if (n <= 0) return null;
  const redone = history.forward.slice(0, n);
  return {
    put: combine(redone.map((c) => c.after)),
    change: redone[n - 1],
    history: { back: [...[...redone].reverse(), ...history.back].slice(0, MAX_LOOK_HISTORY), forward: history.forward.slice(n) },
  };
}

/** A stored history, or an empty one; anything malformed is dropped. */
export function parseLookHistory(raw: string | null): LookHistory {
  if (!raw) return EMPTY;
  try {
    const o = JSON.parse(raw) as LookHistory;
    const ok = (c: LookChange) =>
      !!c && typeof c === "object" && typeof c.at === "number" && !!c.before && !!c.after;
    if (!o || !Array.isArray(o.back) || !Array.isArray(o.forward)) return EMPTY;
    return { back: o.back.filter(ok).slice(0, MAX_LOOK_HISTORY), forward: o.forward.filter(ok).slice(0, MAX_LOOK_HISTORY) };
  } catch {
    return EMPTY;
  }
}

/* ── In the browser ─────────────────────────────────────────────────────── */

export function readLookHistory(): LookHistory {
  try {
    return parseLookHistory(localStorage.getItem(LOOK_HISTORY_KEY));
  } catch {
    return EMPTY;
  }
}

export function writeLookHistory(history: LookHistory, news?: LookHistoryNews): void {
  try {
    if (history.back.length === 0 && history.forward.length === 0) localStorage.removeItem(LOOK_HISTORY_KEY);
    else localStorage.setItem(LOOK_HISTORY_KEY, JSON.stringify(history));
  } catch {}
  window.dispatchEvent(new CustomEvent<LookHistoryNews | undefined>(LOOK_HISTORY_EVENT, { detail: news }));
}

/** While above zero, changes aren't recorded: going back and forward
 *  through the history, and the parts of a look put on. */
let quiet = 0;

/** Runs `fn` without recording what it changes. */
export function withoutRecording<T>(fn: () => T): T {
  quiet++;
  try {
    return fn();
  } finally {
    quiet--;
  }
}

/** Records a change to the look made here (null: nothing changed). */
export function recordLookChange(change: LookChange | null): void {
  if (!change || quiet > 0 || typeof window === "undefined") return;
  writeLookHistory(recordChange(readLookHistory(), change), { kind: "record", change });
}

/** What each look setting is called, as the Account page names it. */
export const LOOK_KEY_LABELS: Record<LookKey, string> = {
  accent: "Accent colour",
  ownAccent: "Accent colour",
  background: "Background",
  cardStyle: "Cards",
  corners: "Corners",
  spacing: "Spacing",
  dividers: "Dividers",
  rowEdges: "Rows that scroll sideways",
  timeOfDay: "Light through the day",
  bookBackdrop: "Behind a book’s page",
  coverTone: "Cover colours",
  coverArt: "Books without a cover",
  progressRibbon: "Reading progress on covers",
  spineFill: "Reading progress on spines",
  upNextLook: "Up next on Now reading",
  shelfWood: "Bookcases",
  shelfWear: "Shelf wear",
  dogEars: "Dog-eared corners",
  giltEdges: "Gilt edges",
  starFinish: "Rating stars",
  bookplate: "Bookplate",
  waxSeal: "Wax seal",
  coverShadows: "Shadows under covers",
  textSize: "Text size",
  bodyFont: "Font",
  headingFont: "Headings",
  longTextFont: "Long text",
  typography: "Book typography",
  ownWords: "Your own words",
  writingPaper: "Writing boxes",
};

/** A change in a few words; `themeWords` names a stored theme setting. */
export function describeChange(change: LookChange, themeWords: (setting: string) => string): string {
  if (change.look) return `Wore ${change.look}`;
  const parts: string[] = [];
  if (change.after.theme !== undefined) parts.push(`Theme: ${themeWords(change.after.theme)}`);
  const labels = [...new Set((change.keys ?? []).map((k) => LOOK_KEY_LABELS[k]))];
  if (labels.length > 3) parts.push(`${labels.slice(0, 2).join(", ")} and ${labels.length - 2} more`);
  else if (labels.length > 0) parts.push(labels.length === 1 ? labels[0] : `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`);
  return parts.join("; ");
}

/** A stored theme setting in words: one theme's name, a light and dark
 *  pair, or one that changes by itself. */
export function themeSettingWords(setting: string, nameOf: (id: string) => string): string {
  if (setting.startsWith("auto:")) {
    const [light, dark] = setting.slice(5).split(":");
    return `${nameOf(light)} by day, ${nameOf(dark)} by night`;
  }
  if (setting.startsWith("clock:")) return "one for each time of day";
  if (setting.startsWith("daily:")) return "a different favourite each day";
  return nameOf(setting);
}
