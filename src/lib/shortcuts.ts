import { NAV_ITEM_LABELS, type NavItem } from "@/lib/preferences";
import {
  DEFAULT_SHORTCUT_KEYS,
  PREFIX_KEY,
  SHORTCUT_IDS,
  isGoShortcut,
  keyName,
  type GoItem,
  type ShortcutId,
  type ShortcutKeys,
} from "@/lib/shortcut-keys";

/**
 * Keyboard shortcuts (components/keyboard-shortcuts.tsx): which key, or g
 * and then a key, does what. The rules live here, away from the page, so
 * they can be tested: the component reports each key and where it landed,
 * and carries out whatever action comes back.
 */

/** Now reading, opened to log pages in the book read last
 *  (components/now-reading.tsx): where p goes from a page with no log box,
 *  and the home-screen shortcut (app/manifest.ts). A hash, so the copy the
 *  service worker keeps of /reading serves it offline as well. */
export const LOG_HASH = "#log";
export const LOG_PAGES_HREF = `/reading${LOG_HASH}`;

/** How long g waits for its second key, in milliseconds. */
export const PREFIX_MS = 1500;

/** g and then this key goes to that top-bar link, when the reader has it in
 *  their bar: the usual keys (the reader can change them). Add book has n
 *  of its own. */
export const GO_KEYS: Record<GoItem, string> = {
  library: DEFAULT_SHORTCUT_KEYS["go:library"],
  reading: DEFAULT_SHORTCUT_KEYS["go:reading"],
  check: DEFAULT_SHORTCUT_KEYS["go:check"],
  quotes: DEFAULT_SHORTCUT_KEYS["go:quotes"],
  stats: DEFAULT_SHORTCUT_KEYS["go:stats"],
  room: DEFAULT_SHORTCUT_KEYS["go:room"],
  series: DEFAULT_SHORTCUT_KEYS["go:series"],
  authors: DEFAULT_SHORTCUT_KEYS["go:authors"],
};

export type ShortcutAction =
  | { type: "help" }
  | { type: "find" }
  | { type: "search" }
  | { type: "go"; to: NavItem }
  | { type: "edit"; href: string }
  /** Log pages: the box on this page, or the book being read. */
  | { type: "log" }
  /** Open the palette menu. */
  | { type: "theme" }
  /** Text and spacing a stop bigger (1) or smaller (-1) on this device. */
  | { type: "comfort"; step: 1 | -1 }
  /** A step back or forward through the look's history. */
  | { type: "look"; step: "undo" | "redo" };

/** A key press, as the page saw it. */
export type KeyPress = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey?: boolean;
  /** Held down and repeating. */
  repeat: boolean;
  /** Part of a word being composed (Japanese input, say). */
  isComposing: boolean;
  /** Already handled by whatever had the focus. */
  defaultPrevented: boolean;
  /** It went to a text field, a menu of options or anything editable. */
  typing: boolean;
  /** A dialog, menu or list is open over the page. */
  overlay: boolean;
};

export type ShortcutContext = {
  /** The reader's top-bar links, in order (lib/nav.ts topBarLinks). */
  links: readonly NavItem[];
  pathname: string;
  /** Every shortcut's key (lib/shortcut-keys.ts resolveShortcutKeys);
   *  the usual ones when left out. */
  keys?: ShortcutKeys;
};

/** When g was pressed while it waits for a second key, or null. */
export type Pending = number | null;

/** Keys that only ever ride along with another: Shift on its way to ? keeps
 *  g waiting, rather than ending the wait. */
const HELD_KEYS = new Set(["Shift", "Control", "Alt", "AltGraph", "Meta", "CapsLock", "Fn", "OS"]);

/** Which shortcut of a kind (g pairs or single keys) a key is, if any. */
function shortcutFor(keys: ShortcutKeys, key: string, go: boolean): ShortcutId | null {
  // "" is a shortcut turned off, not a key.
  if (!key) return null;
  return SHORTCUT_IDS.find((id) => isGoShortcut(id) === go && keys[id] === key) ?? null;
}

/** The book whose page this path is (/books/<id>), or null: its edit page,
 *  Add book and Check aren't book pages. */
export function bookIdFromPath(pathname: string): string | null {
  const id = /^\/books\/([^/]+)\/?$/.exec(pathname)?.[1];
  if (!id || id === "new" || id === "check" || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) return null;
  return id;
}

/** Ctrl+K or ⌘K, without Alt or Shift (Ctrl+Shift+K opens Firefox's
 *  console). */
export function isQuickFindKey(
  press: Pick<KeyPress, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">,
): boolean {
  return (
    (press.ctrlKey || press.metaKey) &&
    !press.altKey &&
    !press.shiftKey &&
    press.key.toLowerCase() === "k"
  );
}

/**
 * What a key press does, and whether g is still waiting afterwards. Keys
 * are left alone, for the page and the browser, while someone types, while
 * a dialog or menu is open, with Ctrl, Cmd or Alt held, or as a held key
 * repeats. A g sequence that doesn't name one of the reader's links does
 * nothing; any other key after g counts on its own.
 */
export function readShortcut(
  press: KeyPress,
  pending: Pending,
  now: number,
  ctx: ShortcutContext,
): { action: ShortcutAction | null; pending: Pending } {
  if (HELD_KEYS.has(press.key)) return { action: null, pending };
  const none = { action: null, pending: null };
  // Ctrl+K (⌘K on a Mac) opens quick find, even from a text field: the
  // keys can't be typing.
  if (isQuickFindKey(press)) {
    return press.repeat || press.isComposing || press.defaultPrevented || press.overlay
      ? none
      : { action: { type: "find" }, pending: null };
  }
  if (
    press.ctrlKey ||
    press.metaKey ||
    press.altKey ||
    press.repeat ||
    press.isComposing ||
    press.defaultPrevented ||
    press.typing ||
    press.overlay
  ) {
    return none;
  }

  const keys = ctx.keys ?? DEFAULT_SHORTCUT_KEYS;
  if (pending !== null && now - pending <= PREFIX_MS) {
    const go = shortcutFor(keys, press.key, true);
    if (go) {
      const to = go.slice(3) as GoItem;
      return ctx.links.includes(to) ? { action: { type: "go", to }, pending: null } : none;
    }
  }
  if (press.key === PREFIX_KEY) return { action: null, pending: now };

  const done = (action: ShortcutAction) => ({ action, pending: null });
  switch (shortcutFor(keys, press.key, false)) {
    case "help":
      return done({ type: "help" });
    case "search":
      return done({ type: "search" });
    case "add":
      return done({ type: "go", to: "add" });
    case "log":
      return done({ type: "log" });
    case "theme":
      return done({ type: "theme" });
    case "bigger":
      return done({ type: "comfort", step: 1 });
    case "smaller":
      return done({ type: "comfort", step: -1 });
    case "undoLook":
      return done({ type: "look", step: "undo" });
    case "redoLook":
      return done({ type: "look", step: "redo" });
    case "edit": {
      const id = bookIdFromPath(ctx.pathname);
      return id ? done({ type: "edit", href: `/books/${id}/edit` }) : none;
    }
    default:
      return none;
  }
}

export type ShortcutGroup = {
  title: string;
  /** Keys pressed one after the other (or, `together`, held down at
   *  once), and what they do; `id` for one whose key can be changed. */
  items: { keys: string[]; label: string; together?: boolean; id?: ShortcutId }[];
};

/** What each shortcut does, as the list names it. */
export const SHORTCUT_LABELS: Record<ShortcutId, string> = {
  help: "Show these shortcuts",
  search: "Search the library",
  add: "Add a book",
  log: "Log pages",
  theme: "Choose a theme",
  bigger: "Bigger text, on this device",
  smaller: "Smaller text, on this device",
  undoLook: "Undo the last change to your look",
  redoLook: "Redo it",
  edit: "Edit the book",
  "go:library": NAV_ITEM_LABELS.library,
  "go:reading": NAV_ITEM_LABELS.reading,
  "go:check": NAV_ITEM_LABELS.check,
  "go:quotes": NAV_ITEM_LABELS.quotes,
  "go:stats": NAV_ITEM_LABELS.stats,
  "go:room": NAV_ITEM_LABELS.room,
  "go:series": NAV_ITEM_LABELS.series,
  "go:authors": NAV_ITEM_LABELS.authors,
};

/** The shortcuts dialog's list: the g keys only for the links this reader
 *  has, in the order their top bar shows them. `mac` names ⌘ for Ctrl. */
export function shortcutGroups(
  links: readonly NavItem[],
  mac = false,
  keys: ShortcutKeys = DEFAULT_SHORTCUT_KEYS,
): ShortcutGroup[] {
  const one = (id: ShortcutId) => ({ keys: [keyName(keys[id])], label: SHORTCUT_LABELS[id], id });
  return [
    {
      title: "Anywhere",
      items: [
        { keys: [mac ? "⌘" : "Ctrl", "K"], label: "Find a book, author or page", together: true },
        one("help"),
        one("search"),
        one("add"),
        one("log"),
        one("theme"),
        one("bigger"),
        one("smaller"),
        one("undoLook"),
        one("redoLook"),
      ],
    },
    {
      title: "Go to",
      items: links.flatMap((item) => {
        if (item === "add") return [];
        const id: ShortcutId = `go:${item}`;
        return [{ keys: [PREFIX_KEY, keyName(keys[id])], label: SHORTCUT_LABELS[id], id }];
      }),
    },
    {
      title: "On a book’s page",
      items: [one("edit")],
    },
  ];
}
