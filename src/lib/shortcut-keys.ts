import type { NavItem } from "@/lib/preferences";

/**
 * Which key does what (lib/shortcuts.ts): the usual keys, and the reader's
 * own (Preferences.shortcutKeys), which keep only what they changed. A key
 * is one character as the keyboard types it ("n", "N", "ø", "+"), or "" for
 * a shortcut turned off. Kept apart from lib/shortcuts.ts so preferences.ts
 * can read them without a loop between the two.
 */

/** The shortcuts a key can be changed for: one key on its own, then g and
 *  a key for each top-bar link (Add book has n of its own). */
export const SHORTCUT_IDS = [
  "help",
  "search",
  "add",
  "log",
  "theme",
  "bigger",
  "smaller",
  "undoLook",
  "redoLook",
  "edit",
  "go:library",
  "go:reading",
  "go:check",
  "go:quotes",
  "go:stats",
  "go:room",
  "go:series",
  "go:authors",
] as const;

export type ShortcutId = (typeof SHORTCUT_IDS)[number];
export type GoItem = Exclude<NavItem, "add">;
export type ShortcutKeys = Record<ShortcutId, string>;

export const DEFAULT_SHORTCUT_KEYS: ShortcutKeys = {
  help: "?",
  search: "/",
  add: "n",
  log: "p",
  theme: "t",
  bigger: "+",
  smaller: "-",
  undoLook: "u",
  redoLook: "U",
  edit: "e",
  "go:library": "l",
  "go:reading": "r",
  "go:check": "c",
  "go:quotes": "q",
  "go:stats": "s",
  "go:room": "m",
  "go:series": "e",
  "go:authors": "a",
};

/** The key that starts a "go to" pair. Not one a shortcut can take. */
export const PREFIX_KEY = "g";

/** g-and-a-key shortcuts share their keys with each other; the rest with
 *  each other (and never take g). */
export function isGoShortcut(id: ShortcutId): boolean {
  return id.startsWith("go:");
}

/** A key a shortcut can take: one character that shows, as a key press
 *  names it ("Enter" and "ArrowUp" don't count, nor a space). */
export function isShortcutKey(key: string, id: ShortcutId): boolean {
  if (Array.from(key).length !== 1 || /\s/u.test(key) || /\p{C}/u.test(key)) return false;
  return isGoShortcut(id) || key !== PREFIX_KEY;
}

/** Which shortcut of the same kind as `id` already has `key`, if one does. */
export function keyTakenBy(keys: ShortcutKeys, id: ShortcutId, key: string): ShortcutId | null {
  if (!key) return null;
  return SHORTCUT_IDS.find((other) => other !== id && isGoShortcut(other) === isGoShortcut(id) && keys[other] === key) ?? null;
}

/**
 * The reader's own keys from what's stored: only real shortcuts and keys
 * they can take, only where they differ from the usual, and none that
 * would share a key with another shortcut of the same kind (those go back
 * to their usual key until no two clash).
 */
export function parseShortcutKeys(raw: unknown): Partial<ShortcutKeys> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const own: Partial<ShortcutKeys> = {};
  for (const id of SHORTCUT_IDS) {
    const key = (raw as Record<string, unknown>)[id];
    if (typeof key !== "string" || key === DEFAULT_SHORTCUT_KEYS[id]) continue;
    if (key === "" || isShortcutKey(key, id)) own[id] = key;
  }
  // Undo any change that clashes, until none do: the usual keys never do.
  for (;;) {
    const keys = resolveShortcutKeys(own);
    const clash = (Object.keys(own) as ShortcutId[]).filter((id) => keyTakenBy(keys, id, keys[id]));
    if (clash.length === 0) return own;
    for (const id of clash) delete own[id];
  }
}

/** Every shortcut's key: the reader's own, else the usual. */
export function resolveShortcutKeys(own: Partial<ShortcutKeys> | undefined): ShortcutKeys {
  return { ...DEFAULT_SHORTCUT_KEYS, ...own };
}

/** `own` with `id` set to `key` (back to its usual key drops it). */
export function withShortcutKey(own: Partial<ShortcutKeys>, id: ShortcutId, key: string): Partial<ShortcutKeys> {
  const next = { ...own };
  if (key === DEFAULT_SHORTCUT_KEYS[id]) delete next[id];
  else next[id] = key;
  return next;
}

/** How a key is shown and read out: "+" as itself, a space never. */
export function keyName(key: string): string {
  return key === "" ? "None" : key;
}
