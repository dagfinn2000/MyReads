"use client";

import { Fragment, useEffect, useEffectEvent, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { savePreferences } from "@/lib/actions/preferences";
import { COMFORT_STOPS, comfortStop, readComfort, shownComfort, storeComfort } from "@/lib/comfort";
import { NAV_LINKS, topBarLinks } from "@/lib/nav";
import { turnPage } from "@/lib/page-turn";
import type { NavItem } from "@/lib/preferences";
import { reportSaveFailure } from "@/lib/save-failure";
import {
  isShortcutKey,
  keyName,
  keyTakenBy,
  PREFIX_KEY,
  resolveShortcutKeys,
  withShortcutKey,
  type ShortcutId,
  type ShortcutKeys,
} from "@/lib/shortcut-keys";
import { LOG_PAGES_HREF, SHORTCUT_LABELS, readShortcut, shortcutGroups, type Pending } from "@/lib/shortcuts";
import { OPEN_THEME_PICKER_EVENT } from "@/lib/theme-picker-event";
import { PREFS_CHANGED_EVENT } from "@/lib/wear-look";
import { cn } from "@/lib/utils";
import { useLookSteps } from "@/components/look-history";
import { usePreferences } from "@/components/preferences-provider";
import { openQuickFind, useIsMac } from "@/components/quick-find";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

/** A quick-log box on this page (components/quick-log.tsx): Now reading's
 *  first, or the one on a book's page. */
const LOG_BOX = "form[data-quick-log] input:not([type=hidden])";

/** Log pages: into this page's box, else to the book being read. */
function logPages(go: (href: string) => void) {
  const box = document.querySelector<HTMLInputElement>(LOG_BOX);
  if (!box) return go(LOG_PAGES_HREF);
  box.scrollIntoView({ block: "center", behavior: "instant" });
  box.focus();
  box.select();
}

/** The library's search box (components/filter-bar.tsx). */
const SEARCH_BOX = "[data-library-search]";

/** Anything open over the page that keys belong to while it's there: Radix
 *  dialogs, popovers, menus and select lists, on their way in or open. */
const OVERLAY =
  ':is([role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]):not([data-state="closed"]), dialog[open]';

/** Where a key is typing, not a shortcut: text fields, selects, editable
 *  text, and Radix selects, which pick an option by its first letter. */
function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.matches('input, textarea, select, [role="combobox"], [role="textbox"], [role="searchbox"]'))
  );
}

/**
 * Focuses the library's search box, going to the library first when this
 * page hasn't one: it then waits for the box to arrive, up to ten seconds.
 * Returns a function that stops the wait.
 */
function focusLibrarySearch(goToLibrary: () => void): () => void {
  const focus = (box: HTMLInputElement) => {
    box.focus();
    box.select();
  };
  const here = document.querySelector<HTMLInputElement>(SEARCH_BOX);
  if (here) {
    focus(here);
    return () => {};
  }
  const observer = new MutationObserver(() => {
    const box = document.querySelector<HTMLInputElement>(SEARCH_BOX);
    if (!box) return;
    stop();
    focus(box);
  });
  const timer = window.setTimeout(() => stop(), 10_000);
  function stop() {
    observer.disconnect();
    window.clearTimeout(timer);
  }
  observer.observe(document.body, { childList: true, subtree: true });
  goToLibrary();
  return stop;
}

/**
 * Keyboard shortcuts on every signed-in page, unless turned off in
 * Preferences. Nothing shows for them: ? opens the list. The rules for which
 * key does what are lib/shortcuts.ts's; this listens, and carries them out.
 * Keys go to the page first, so a field, menu or dialog that handles one
 * (and Escape closing a dialog) keeps it.
 */
export function KeyboardShortcuts() {
  const prefs = usePreferences();
  const router = useRouter();
  const pathname = usePathname();
  const links = topBarLinks(prefs);
  const keys = resolveShortcutKeys(prefs.shortcutKeys);
  const steps = useLookSteps();
  const [open, setOpen] = useState(false);
  const pending = useRef<Pending>(null);
  /** Stops waiting for the library's search box, while / waits for it. */
  const stopWaiting = useRef<(() => void) | null>(null);
  /** Where the focus was when ? opened the list, to put it back after. */
  const returnFocus = useRef<HTMLElement | null>(null);

  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    const result = readShortcut(
      {
        key: e.key,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: e.altKey,
        shiftKey: e.shiftKey,
        repeat: e.repeat,
        isComposing: e.isComposing,
        defaultPrevented: e.defaultPrevented,
        typing: isTyping(e.target),
        overlay: document.querySelector(OVERLAY) !== null,
      },
      pending.current,
      performance.now(),
      { links, pathname, keys },
    );
    pending.current = result.pending;
    const { action } = result;
    if (!action) {
      // g itself: claimed, so a browser's find-as-you-type doesn't start.
      if (result.pending !== null && e.key === "g") e.preventDefault();
      return;
    }
    e.preventDefault();
    stopWaiting.current?.();
    stopWaiting.current = null;
    switch (action.type) {
      case "find":
        openQuickFind();
        break;
      case "help":
        returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        setOpen(true);
        break;
      case "search":
        stopWaiting.current = focusLibrarySearch(() => router.push(NAV_LINKS.library.href));
        break;
      case "go": {
        const href = NAV_LINKS[action.to].href;
        if (!turnPage(href, () => router.push(href))) router.push(href);
        break;
      }
      case "edit":
        router.push(action.href);
        break;
      case "log":
        logPages((href) => router.push(href));
        break;
      case "theme":
        window.dispatchEvent(new Event(OPEN_THEME_PICKER_EVENT));
        break;
      case "comfort": {
        const stop = comfortStop(shownComfort(readComfort(), prefs.textSize));
        const next = Math.min(COMFORT_STOPS.length - 1, Math.max(0, stop + action.step));
        if (next !== stop) storeComfort(COMFORT_STOPS[next].comfort);
        break;
      }
      case "look":
        if (action.step === "undo") steps.undo();
        else steps.redo();
        break;
    }
  });

  const on = prefs.keyboardShortcuts;
  useEffect(() => {
    if (!on) return;
    const listener = (e: KeyboardEvent) => onKeyDown(e);
    window.addEventListener("keydown", listener);
    return () => {
      window.removeEventListener("keydown", listener);
      stopWaiting.current?.();
    };
  }, [on]);

  // Leaving for somewhere other than the library ends a wait for its box.
  useEffect(() => {
    if (pathname === NAV_LINKS.library.href) return;
    stopWaiting.current?.();
    stopWaiting.current = null;
  }, [pathname]);

  if (!on) return null;
  return (
    <ShortcutsDialog
      links={links}
      open={open}
      onOpenChange={setOpen}
      onCloseAutoFocus={(e) => {
        const el = returnFocus.current;
        returnFocus.current = null;
        if (el?.isConnected) {
          e.preventDefault();
          el.focus();
        }
      }}
    />
  );
}

/** A key as it's printed on the keyboard. */
function Kbd({ children, off = false }: { children: string; off?: boolean }) {
  return (
    <kbd
      className={cn(
        "inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-b-2 border-foreground/15 bg-muted px-1.5 font-mono text-xs font-medium text-foreground",
        off && "border-dashed font-sans font-normal text-muted-foreground",
      )}
    >
      {children}
    </kbd>
  );
}

/** Why a key can't be had, or null when it can. */
function keyProblem(keys: ShortcutKeys, id: ShortcutId, key: string): string | null {
  if (!isShortcutKey(key, id)) {
    return key === PREFIX_KEY ? "g starts the Go to keys. Try another." : "Use a letter, number or sign. Try another.";
  }
  const taken = keyTakenBy(keys, id, key);
  return taken ? `${key} is already ${SHORTCUT_LABELS[taken]}. Try another, or change that one first.` : null;
}

/** One shortcut's key while keys are being changed: press it, then the
 *  new key; Backspace for none, Escape to keep the old one. */
function KeyButton({
  id,
  keys,
  listening,
  onListen,
  onPick,
  onProblem,
}: {
  id: ShortcutId;
  keys: ShortcutKeys;
  listening: boolean;
  onListen: (on: boolean) => void;
  onPick: (key: string) => void;
  onProblem: (problem: string | null) => void;
}) {
  const key = keys[id];
  return (
    <button
      type="button"
      aria-label={
        listening ? `Press a key… for ${SHORTCUT_LABELS[id]}` : `${SHORTCUT_LABELS[id]}: ${keyName(key)}. Change key`
      }
      aria-pressed={listening}
      onClick={() => {
        onProblem(null);
        onListen(!listening);
      }}
      onBlur={() => listening && onListen(false)}
      onKeyDown={(e) => {
        if (!listening || e.key === "Tab") return;
        e.preventDefault();
        e.stopPropagation();
        if (["Shift", "Control", "Alt", "AltGraph", "Meta", "CapsLock", "Fn", "OS"].includes(e.key)) return;
        if (e.key === "Escape") return onListen(false);
        if (e.key === "Backspace" || e.key === "Delete") return onPick("");
        if (e.ctrlKey || e.metaKey || e.altKey) return onProblem("Just the key, without Ctrl, ⌘ or Alt.");
        const problem = keyProblem(keys, id, e.key);
        if (problem) return onProblem(problem);
        onPick(e.key);
      }}
      className={cn(
        "rounded-md outline-offset-2",
        listening && "ring-2 ring-primary ring-offset-2 ring-offset-background",
      )}
    >
      {listening ? <Kbd off>Press a key…</Kbd> : <Kbd off={!key}>{keyName(key)}</Kbd>}
    </button>
  );
}

/**
 * The list of shortcuts, in groups, with the g keys for the reader's own
 * top-bar links. Opened with ? on any page, or from its trigger (the link in
 * Preferences). "Change keys" turns each key into a button that takes the
 * next key pressed; each change is saved as it's made.
 */
export function ShortcutsDialog({
  links,
  trigger,
  open,
  onOpenChange,
  onCloseAutoFocus,
}: {
  links: readonly NavItem[];
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onCloseAutoFocus?: (e: Event) => void;
}) {
  const mac = useIsMac();
  const prefs = usePreferences();
  const router = useRouter();
  // Changes show at once, ahead of the server's copy coming back.
  const [own, setOwn] = useState<Partial<ShortcutKeys> | null>(null);
  const [editing, setEditing] = useState(false);
  const [listening, setListening] = useState<ShortcutId | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const mine = own ?? prefs.shortcutKeys;
  const keys = resolveShortcutKeys(mine);

  function save(next: Partial<ShortcutKeys>) {
    setOwn(next);
    setListening(null);
    setProblem(null);
    const patch = { shortcutKeys: next };
    window.dispatchEvent(new CustomEvent(PREFS_CHANGED_EVENT, { detail: patch }));
    savePreferences(patch)
      .then(() => router.refresh())
      .catch((error) => reportSaveFailure(error));
  }

  function openChange(next: boolean) {
    if (!next) {
      setEditing(false);
      setListening(null);
      setProblem(null);
      setOwn(null);
    }
    onOpenChange?.(next);
  }

  return (
    <Dialog open={open} onOpenChange={openChange}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto sm:max-w-md"
        onCloseAutoFocus={onCloseAutoFocus}
        onEscapeKeyDown={(e) => {
          // Escape while a key is wanted keeps the old key, not the dialog.
          if (listening) {
            e.preventDefault();
            setListening(null);
            setProblem(null);
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>
            {editing
              ? "Press a key to change it, then the new key. Backspace turns one off."
              : "They work whenever you’re not typing in a box. You can change their keys, or turn them off under Account › Pages › Pages and navigation."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          {shortcutGroups(links, mac, keys).map((group) => (
            <section key={group.title} className="grid gap-1.5">
              <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {group.title}
              </h3>
              <dl className="grid gap-1.5">
                {group.items.map((item) => (
                  <div key={item.id ?? item.keys.join(" ")} className="flex items-center justify-between gap-4">
                    <dt className={cn(item.id && !keys[item.id] && "text-muted-foreground")}>{item.label}</dt>
                    <dd className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                      {item.keys.map((key, i) => {
                        const last = i === item.keys.length - 1;
                        return (
                          <Fragment key={`${i}${key}`}>
                            {i > 0 && <span>{item.together ? "+" : "then"}</span>}
                            {editing && last && item.id ? (
                              <KeyButton
                                id={item.id}
                                keys={keys}
                                listening={listening === item.id}
                                onListen={(on) => {
                                  setListening(on ? item.id! : null);
                                  if (!on) setProblem(null);
                                }}
                                onPick={(next) => save(withShortcutKey(mine, item.id!, next))}
                                onProblem={setProblem}
                              />
                            ) : (
                              <Kbd off={!!item.id && last && !keys[item.id]}>{key}</Kbd>
                            )}
                          </Fragment>
                        );
                      })}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        <p role="status" aria-live="polite" className="min-h-4 text-xs text-destructive empty:min-h-0">
          {problem}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {editing && Object.keys(mine).length > 0 ? (
            <Button type="button" variant="ghost" size="sm" onClick={() => save({})}>
              Put back the usual keys
            </Button>
          ) : (
            <span />
          )}
          <Button
            type="button"
            variant={editing ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setEditing(!editing);
              setListening(null);
              setProblem(null);
            }}
          >
            {editing ? "Done" : "Change keys"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
