"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { LucideIcon } from "lucide-react";
import { motionAllowed } from "@/lib/motion";
import { onShowSettingsGroup } from "@/lib/settings-groups";
import { cn } from "@/lib/utils";

export interface SettingsGroup {
  /** Also its address: /account#look. */
  id: string;
  label: string;
  /** What's in it, under its name in the side menu. */
  hint: string;
  icon: LucideIcon;
  content: ReactNode;
}

/**
 * The Account page's settings, a group at a time: a menu down the side on
 * a wide screen, a row of tabs to swipe along on a narrow one, and the
 * chosen group beside or under it. Every group stays on the page, hidden
 * while another shows, so Find a setting finds what's in any of them and
 * brings its group up (lib/settings-groups.ts).
 *
 * /account#<group> opens at a group, and /account#<id> at anything with
 * that id inside one (#backup, #pick-for-me), as the links round the app
 * always have.
 */
function decoded(hash: string): string {
  try {
    return decodeURIComponent(hash.replace(/^#/, ""));
  } catch {
    return "";
  }
}

export function SettingsShell({ groups, status }: { groups: SettingsGroup[]; status?: ReactNode }) {
  const [active, setActive] = useState(groups[0].id);
  // Once one is picked, a group rises in as it comes up (globals.css).
  const [switched, setSwitched] = useState(false);
  // Where to go once a group that was hidden has come up.
  const pending = useRef<{ group: string; id: string } | null>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const groupsRef = useRef(groups);
  const activeRef = useRef(active);
  useLayoutEffect(() => {
    groupsRef.current = groups;
    activeRef.current = active;
  });

  /** Shows the group for `hash` (a group's id, or the id of something in
   *  one) and goes to that something. False when it's neither. */
  function goTo(hash: string): boolean {
    const ids = groupsRef.current.map((g) => g.id);
    const target = ids.includes(hash) ? null : document.getElementById(hash);
    const group = ids.includes(hash)
      ? hash
      : target?.closest<HTMLElement>("[data-settings-group]")?.dataset.settingsGroup;
    if (!group) return false;
    if (group === activeRef.current) {
      // Already showing: go there now, as nothing will re-render.
      target?.scrollIntoView({ block: "start", behavior: motionAllowed() ? "smooth" : "auto" });
    } else {
      pending.current = target ? { group, id: hash } : null;
      setActive(group);
    }
    return true;
  }
  const goToRef = useRef(goTo);
  useLayoutEffect(() => {
    goToRef.current = goTo;
  });

  // The address it was opened at, before the first paint; then any change
  // of the hash, and links on this page to somewhere on it, which the
  // router follows without one.
  useLayoutEffect(() => {
    const fromHash = () => {
      const hash = decoded(window.location.hash);
      if (hash) goToRef.current(hash);
    };
    fromHash();
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.<HTMLAnchorElement>("a[href*='#']");
      if (!link) return;
      const url = new URL(link.href, window.location.href);
      if (url.pathname !== window.location.pathname || !url.hash) return;
      goToRef.current(decoded(url.hash));
    };
    window.addEventListener("hashchange", fromHash);
    document.addEventListener("click", onClick);
    // Find a setting goes on to the setting straight after: up at once.
    const stop = onShowSettingsGroup((id) => flushSync(() => setActive(id)));
    return () => {
      window.removeEventListener("hashchange", fromHash);
      document.removeEventListener("click", onClick);
      stop();
    };
  }, []);

  // Once a group comes up: on to what was asked for in it, and its tab
  // into view in the row of tabs.
  useLayoutEffect(() => {
    const to = pending.current;
    if (to?.group === active) {
      pending.current = null;
      document.getElementById(to.id)?.scrollIntoView({ block: "start" });
    }
    const tab = tabsRef.current?.querySelector<HTMLElement>(`[aria-selected="true"]`);
    const row = tabsRef.current;
    if (tab && row && row.scrollWidth > row.clientWidth) {
      const left = tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
      row.scrollTo({ left, behavior: motionAllowed() ? "smooth" : "auto" });
    }
  }, [active]);

  function choose(id: string) {
    if (id === active) return;
    setActive(id);
    setSwitched(true);
    // Kept in the address, so a reload or a shared link opens here too.
    window.history.replaceState(null, "", `#${id}`);
    // Scrolled down a long group, the next one starts at its top.
    const shell = shellRef.current;
    if (shell && shell.getBoundingClientRect().top < 0) shell.scrollIntoView({ block: "start" });
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const at = groups.findIndex((g) => g.id === active);
    let to: number;
    switch (e.key) {
      case "ArrowUp":
      case "ArrowLeft":
        to = (at - 1 + groups.length) % groups.length;
        break;
      case "ArrowDown":
      case "ArrowRight":
        to = (at + 1) % groups.length;
        break;
      case "Home":
        to = 0;
        break;
      case "End":
        to = groups.length - 1;
        break;
      default:
        return;
    }
    e.preventDefault();
    choose(groups[to].id);
    e.currentTarget.querySelector<HTMLElement>(`#settings-tab-${groups[to].id}`)?.focus();
  }

  return (
    <div
      ref={shellRef}
      className="settings-shell grid scroll-mt-20 gap-4 lg:grid-cols-[14.5rem_minmax(0,1fr)] lg:items-start lg:gap-6"
    >
      <div className="grid gap-3 lg:sticky lg:top-20">
        <div
          ref={tabsRef}
          role="tablist"
          aria-label="Settings"
          onKeyDown={onKeyDown}
          className="settings-tabs -mx-4 flex gap-1.5 overflow-x-auto px-4 py-1 lg:mx-0 lg:grid lg:gap-1 lg:overflow-visible lg:p-0"
        >
          {groups.map((g) => {
            const on = g.id === active;
            const Icon = g.icon;
            return (
              <button
                key={g.id}
                id={`settings-tab-${g.id}`}
                type="button"
                role="tab"
                aria-selected={on}
                aria-controls={`settings-panel-${g.id}`}
                tabIndex={on ? 0 : -1}
                onClick={() => choose(g.id)}
                data-active={on || undefined}
                className={cn(
                  "settings-tab group/tab flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-sm whitespace-nowrap transition-colors",
                  "lg:grid lg:grid-cols-[1.25rem_1fr] lg:items-start lg:gap-x-2.5 lg:gap-y-0.5 lg:rounded-lg lg:border-transparent lg:px-3 lg:py-2.5 lg:text-left lg:whitespace-normal",
                  on
                    ? "border-primary bg-primary text-primary-foreground lg:border-border lg:bg-card lg:text-foreground lg:shadow-(--surface-shadow)"
                    : "bg-card/60 text-muted-foreground hover:bg-muted hover:text-foreground lg:bg-transparent",
                )}
              >
                <Icon aria-hidden className="size-4 shrink-0 lg:row-span-2 lg:mt-0.5 lg:size-[1.1rem]" />
                <span className="font-medium">{g.label}</span>
                {/* Chosen, in the tab's own colour: some themes turn the
                    chosen tab inside out, like their other chosen chips. */}
                <span
                  className={cn(
                    "hidden text-xs leading-snug lg:col-start-2 lg:block",
                    !on && "text-muted-foreground",
                  )}
                >
                  {g.hint}
                </span>
              </button>
            );
          })}
        </div>
        {status && <div className="px-0.5 lg:px-3">{status}</div>}
      </div>
      <div className={cn("min-w-0", switched && "settings-switched")}>
        {groups.map((g) => (
          <div
            key={g.id}
            id={`settings-panel-${g.id}`}
            role="tabpanel"
            aria-labelledby={`settings-tab-${g.id}`}
            data-settings-group={g.id}
            hidden={g.id !== active}
            className="settings-panel grid grid-cols-1 gap-6"
          >
            {g.content}
          </div>
        ))}
      </div>
    </div>
  );
}
