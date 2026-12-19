import { savePreferences } from "@/lib/actions/preferences";
import {
  lookChange,
  readLookHistory,
  recordLookChange,
  redoSteps,
  undoSteps,
  withoutRecording,
  writeLookHistory,
  type LookDiff,
} from "@/lib/look-history";
import { LOOK_KEYS, type LookPrefs } from "@/lib/looks";
import type { OwnThemeRef } from "@/lib/own-themes";
import { lookOf, lookPatch, type Preferences } from "@/lib/preferences";
import { mirrorPreferences } from "@/lib/preferences-html";
import { reportSaveFailure } from "@/lib/save-failure";
import { chosenThemeValue, showPageTheme, storeThemeSetting } from "@/lib/theme-choice";
import { parseThemeSetting, serializeThemeSetting, type ThemeSetting } from "@/lib/themes";

/**
 * Wearing a look (lib/looks.ts) in the browser: its settings on <html> at
 * once, its theme chosen as the palette menu would, then both saved.
 */

/** Sent on window when settings change outside the Account page's form,
 *  with the changed settings, for the form to show them. */
export const PREFS_CHANGED_EVENT = "myreads:prefs-changed";

/** Sent on window when a look is put on, with its name and what was worn
 *  before, for the Undo notice (components/look-undo.tsx). */
export const LOOK_WORN_EVENT = "myreads:look-worn";

export type WornLook = { name: string; theme: string; prefs: Partial<LookPrefs> };
export type LookWornDetail = { name: string; before: WornLook };

/** What's worn now, as a look. */
export function lookNow(prefs: Preferences, name = "What you wore before"): WornLook {
  return { name, theme: chosenThemeValue(), prefs: lookOf(prefs) };
}

/**
 * Puts `look` on. `prefs` is what's set now; `refs` the reader's own
 * themes. `save` keeps the settings (the Account page's form passes its
 * own, which also shows them in the form); otherwise they're saved here and
 * `refresh` draws the page again. `reveal` runs the theme switch, for the
 * palette menu's circle. With `announce`, the Undo notice offers to put
 * back what was worn before.
 */
export function wearLook(
  look: WornLook,
  {
    prefs,
    refs,
    save,
    refresh,
    reveal,
    announce = true,
  }: {
    prefs: Preferences;
    refs: OwnThemeRef[];
    save?: (patch: Partial<Preferences>) => void;
    refresh?: () => void;
    reveal?: (apply: () => void) => void;
    announce?: boolean;
  },
): void {
  const before = lookNow(prefs);
  const patch = lookPatch(look.prefs);
  const setting = look.theme ? parseThemeSetting(look.theme, refs) : null;
  // One step in the look's history (lib/look-history.ts), not one for the
  // theme and one for the settings. Undo's own wearing isn't one.
  if (announce) {
    recordLookChange(
      lookChange(
        { theme: before.theme, prefs: lookSettings(prefs) },
        { theme: setting ? serializeThemeSetting(setting) : undefined, prefs: patch },
        undefined,
        look.name,
      ),
    );
  }
  withoutRecording(() => putOn(patch, setting, { prefs, save, refresh, reveal }));
  if (announce) {
    window.dispatchEvent(
      new CustomEvent<LookWornDetail>(LOOK_WORN_EVENT, { detail: { name: look.name, before } }),
    );
  }
}

/** Every look setting as it's set now. */
function lookSettings(prefs: Preferences): Partial<LookPrefs> {
  return Object.fromEntries(LOOK_KEYS.map((k) => [k, prefs[k]])) as Partial<LookPrefs>;
}

/** The theme and settings on, saved, and told to the Account form. */
function putOn(
  patch: Partial<Preferences>,
  setting: ThemeSetting | null,
  {
    prefs,
    save,
    refresh,
    reveal,
  }: {
    prefs: Preferences;
    save?: (patch: Partial<Preferences>) => void;
    refresh?: () => void;
    reveal?: (apply: () => void) => void;
  },
): void {
  if (setting) storeThemeSetting(setting);
  // The settings go on <html> with the theme, inside the palette menu's
  // reveal when there is one, so the circle opens on the whole look.
  const mirror = () => mirrorPreferences(patch, prefs);
  let shown = false;
  showPageTheme((apply) => {
    shown = true;
    const both = () => {
      apply();
      mirror();
    };
    if (reveal) reveal(both);
    else both();
  });
  if (!shown) mirror();
  if (Object.keys(patch).length === 0) return;
  if (save) save(patch);
  else {
    savePreferences(patch)
      .then(() => refresh?.())
      .catch(reportSaveFailure);
  }
  window.dispatchEvent(new CustomEvent(PREFS_CHANGED_EVENT, { detail: patch }));
}

type StepContext = {
  prefs: Preferences;
  refs: OwnThemeRef[];
  refresh?: () => void;
  save?: (patch: Partial<Preferences>) => void;
};

/** Part of the look put back on as it was (or as it became): only what
 *  `diff` names changes. */
function putDiff(diff: LookDiff, { prefs, refs, refresh, save }: StepContext): void {
  const setting = diff.theme !== undefined ? parseThemeSetting(diff.theme, refs) : null;
  withoutRecording(() => putOn({ ...diff.prefs }, setting, { prefs, save, refresh }));
}

/** Goes back over the last `count` changes to the look made here. */
export function undoLook(count: number, ctx: StepContext): boolean {
  const history = readLookHistory();
  const step = undoSteps(history, count);
  if (!step) return false;
  putDiff(step.put, ctx);
  const n = Math.min(count, history.back.length);
  // The news names the oldest change gone back over: it's back to before that.
  writeLookHistory(step.history, { kind: "undo", change: history.back[n - 1], count: n });
  return true;
}

/** Makes the `count` changes last gone back over again. */
export function redoLook(count: number, ctx: StepContext): boolean {
  const history = readLookHistory();
  const step = redoSteps(history, count);
  if (!step) return false;
  putDiff(step.put, ctx);
  writeLookHistory(step.history, { kind: "redo", change: step.change, count: Math.min(count, history.forward.length) });
  return true;
}

/** Whether `look` is what's worn now: the same theme and every one of its
 *  settings. */
export function isWorn(look: Pick<WornLook, "theme" | "prefs">, prefs: Preferences, theme: string): boolean {
  if (look.theme && look.theme !== theme) return false;
  const patch = lookPatch(look.prefs);
  return (Object.keys(patch) as (keyof LookPrefs)[]).every((k) => prefs[k] === patch[k]);
}
