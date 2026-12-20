import { saveTheme } from "@/lib/actions/theme";
import { lookChange, recordLookChange } from "@/lib/look-history";
import { reportSaveFailure } from "@/lib/save-failure";
import {
  DEVICE_THEME_STORAGE_KEY,
  PART_OF_SECTION,
  THEME_STORAGE_KEY,
  applyTheme,
  pageThemeChange,
  pageThemeSetting,
  parseThemeSetting,
  serializeThemeSetting,
  type ThemeSetting,
} from "@/lib/themes";
import { fontById, loadAllFontRules } from "@/lib/fonts";
import { ownThemeFonts, ownThemeRefsAttribute, ownThemesCss, type OwnTheme, type OwnThemeRef } from "@/lib/own-themes";

/**
 * Choosing a theme from anywhere in the browser: the palette menu, and the
 * reader's own themes on the Account page. The choice lives on <html>
 * (`data-theme-account`, or `data-theme-device` while "Only on this
 * device" is on), in localStorage, and on the account.
 */

function store(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // private-mode storage failure just means the choice won't persist
  }
}

/** The theme chosen for everywhere: this device's own, or else the
 *  account's, as stored. */
export function chosenThemeValue(): string {
  const root = document.documentElement;
  return root.getAttribute("data-theme-device") ?? root.getAttribute("data-theme-account") ?? "light";
}

/** The page's theme worked out again after what it's made from changed;
 *  `change` does the switch, for the palette menu to reveal it in a
 *  circle. */
export function showPageTheme(change: (apply: () => void) => void = (apply) => apply()): void {
  const next = pageThemeChange(document.documentElement.getAttribute("data-section") ?? "");
  if (next) change(() => applyTheme(next));
}

/** Keeps `setting` as the theme for everywhere: on this device alone
 *  while "Only on this device" is on, otherwise on the account. Doesn't
 *  show it; showPageTheme does. */
export function storeThemeSetting(setting: ThemeSetting): void {
  const value = serializeThemeSetting(setting);
  const root = document.documentElement;
  // A step in the look's history, to undo (lib/look-history.ts).
  recordLookChange(lookChange({ theme: chosenThemeValue(), prefs: {} }, { theme: value }));
  if (root.hasAttribute("data-theme-device")) {
    root.setAttribute("data-theme-device", value);
    store(DEVICE_THEME_STORAGE_KEY, value);
  } else {
    root.setAttribute("data-theme-account", value);
    store(THEME_STORAGE_KEY, value);
    // Fire-and-forget account sync; a no-op when signed out (login page)
    // and nothing the picker needs to wait for. If it fails, the notice
    // says so: the theme holds on this page but not the next.
    saveTheme(value).catch(reportSaveFailure);
  }
}

/**
 * `id` (of kind `mode`) as the theme for everywhere. With Match system on,
 * it takes its own kind's place in the pair and the other stays.
 */
export function chooseTheme(id: string, mode: "light" | "dark", refs: OwnThemeRef[]): void {
  const current = parseThemeSetting(chosenThemeValue(), refs);
  storeThemeSetting(current?.kind === "auto" ? { ...current, [mode]: id } : { kind: "fixed", id });
  showPageTheme();
}

/** Turns the device's own theme on (from what shows now) or off. */
export function setDeviceOnly(on: boolean): void {
  const root = document.documentElement;
  if (on) {
    const value = chosenThemeValue();
    root.setAttribute("data-theme-device", value);
    store(DEVICE_THEME_STORAGE_KEY, value);
  } else {
    root.removeAttribute("data-theme-device");
    store(DEVICE_THEME_STORAGE_KEY, null);
  }
}

/**
 * Themes saved this visit, in the page before the server draws them: their
 * blocks in a <style> of their own and their refs on <html>, so a theme can
 * be worn the moment it's saved. The server's own <style> takes over on the
 * next page (app/layout.tsx); the two say the same.
 */
export function showOwnThemesNow(themes: OwnTheme[]) {
  let style = document.getElementById("own-themes-pending");
  if (!style) {
    style = document.createElement("style");
    style.id = "own-themes-pending";
  }
  // Last in the page, after the server's, so a theme changed this visit
  // shows as it is now, not as the page was drawn.
  document.body.appendChild(style);
  style.textContent = ownThemesCss(themes);
  // The faces they use, whose @font-face rules the page may not have yet.
  if (ownThemeFonts(themes).some((id) => fontById(id)?.google)) loadAllFontRules();
  const root = document.documentElement;
  if (themes.length > 0) root.setAttribute("data-own-themes", ownThemeRefsAttribute(themes));
  else root.removeAttribute("data-own-themes");
}

/* ── Trying themes on, and the ones worn lately ─────────────────────────── */

const RECENT_KEY = "myreads-recent-themes";
const TRY_ON_KEY = "myreads-theme-try-on";
export const MAX_RECENT_THEMES = 8;

/** The themes picked lately in this browser, newest first. */
export function recentThemes(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string").slice(0, MAX_RECENT_THEMES) : [];
  } catch {
    return [];
  }
}

export function rememberTheme(id: string): void {
  store(RECENT_KEY, JSON.stringify([id, ...recentThemes().filter((x) => x !== id)].slice(0, MAX_RECENT_THEMES)));
}

/** Whether the palette menu shows a theme on the page while it's pointed
 *  at. On unless turned off, in this browser. */
export function tryOnWanted(): boolean {
  try {
    return localStorage.getItem(TRY_ON_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setTryOn(on: boolean): void {
  store(TRY_ON_KEY, on ? null : "off");
}

/** Shows theme `id` on the page for now, without choosing it: the whole
 *  theme, as picking it would. endThemePreview puts back what's chosen. */
export function previewTheme(id: string): void {
  document.documentElement.setAttribute("data-theme-preview", id);
  applyTheme(id);
}

/** Puts back the page's chosen theme after previewTheme. */
export function endThemePreview(): void {
  const root = document.documentElement;
  if (!root.hasAttribute("data-theme-preview")) return;
  root.removeAttribute("data-theme-preview");
  applyTheme(pageThemeSetting(root.getAttribute("data-section") ?? "", root.getAttribute("data-theme-parts"), PART_OF_SECTION));
}

/** Keeps what a preview shows, as the theme was just picked: the page
 *  then only changes if the pick shows something else. */
export function keepThemePreview(): void {
  document.documentElement.removeAttribute("data-theme-preview");
}
