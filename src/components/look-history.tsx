"use client";

import { useMemo, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { History, Redo2, Undo2 } from "lucide-react";
import {
  LOOK_HISTORY_EVENT,
  LOOK_HISTORY_KEY,
  describeChange,
  parseLookHistory,
  themeSettingWords,
  writeLookHistory,
  type LookChange,
} from "@/lib/look-history";
import type { Preferences } from "@/lib/preferences";
import { redoLook, undoLook } from "@/lib/wear-look";
import { cn } from "@/lib/utils";
import { usePreferences } from "@/components/preferences-provider";
import { useAllThemes } from "@/components/use-all-themes";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

function subscribe(onChange: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === LOOK_HISTORY_KEY) onChange();
  };
  window.addEventListener(LOOK_HISTORY_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(LOOK_HISTORY_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

function stored(): string | null {
  try {
    return localStorage.getItem(LOOK_HISTORY_KEY);
  } catch {
    return null;
  }
}

/** This device's look history, kept in step with every change to it. */
export function useLookHistory() {
  const raw = useSyncExternalStore(subscribe, stored, () => null);
  return useMemo(() => parseLookHistory(raw), [raw]);
}

/** Undo and redo for the look, saving through `save` where given (the
 *  Account form's, which shows the change too). */
export function useLookSteps(save?: (patch: Partial<Preferences>) => void) {
  const prefs = usePreferences();
  const router = useRouter();
  const { refs } = useAllThemes();
  const ctx = { prefs, refs, save, refresh: () => router.refresh() };
  return {
    undo: (count = 1) => undoLook(count, ctx),
    redo: (count = 1) => redoLook(count, ctx),
  };
}

/** A change in a few words, with the reader's own themes' names. */
export function useChangeWords(): (change: LookChange) => string {
  const { all } = useAllThemes();
  return (change) =>
    describeChange(change, (setting) => themeSettingWords(setting, (id) => all.find((t) => t.id === id)?.name ?? id));
}

/** When, in a few words: "Just now", "5 min ago", "14:02", "Mon 14:02". */
function when(at: number, now: number): string {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const date = new Date(at);
  const time = date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  return new Date(now).toDateString() === date.toDateString()
    ? time
    : `${date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })} ${time}`;
}

/**
 * Account › Look: the look's history on this device, newest first. Any
 * change can be gone back to before, which undoes it and every one since;
 * ones gone back over wait at the top to be redone.
 */
export function LookHistoryCard({ save }: { save: (patch: Partial<Preferences>) => void }) {
  const history = useLookHistory();
  const { undo, redo } = useLookSteps(save);
  const words = useChangeWords();
  // Read once a render: the times only need to be about right.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const empty = history.back.length === 0 && history.forward.length === 0;
  return (
    <Card id="look-history" className="scroll-mt-20">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <History className="size-4 text-primary" aria-hidden />
          History
        </CardTitle>
        <CardDescription>
          Every change to your look on this device: the theme, a setting, a look put on. Go back to before any of
          them, or redo what you went back over.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" disabled={history.back.length === 0} onClick={() => undo()}>
            <Undo2 aria-hidden />
            Undo
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={history.forward.length === 0} onClick={() => redo()}>
            <Redo2 aria-hidden />
            Redo
          </Button>
          {!empty && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="ml-auto text-muted-foreground"
              onClick={() => writeLookHistory({ back: [], forward: [] })}
            >
              Clear the history
            </Button>
          )}
        </div>
        {empty ? (
          <p className="text-sm text-muted-foreground">
            Nothing yet. Change your theme or a setting here or in the palette menu, and it shows up here to undo.
          </p>
        ) : (
          <ol className="grid gap-1" aria-label="Changes, newest first">
            {[...history.forward].reverse().map((change, i, list) => (
              <li
                key={`f${change.at}${i}`}
                className="flex items-center gap-3 rounded-md px-2 py-1.5 text-sm text-muted-foreground"
              >
                <Redo2 className="size-3.5 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="line-through decoration-muted-foreground/50">{words(change)}</span>
                  <span className="block text-xs">Gone back over · {when(change.at, now)}</span>
                </span>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  aria-label={`Redo up to ${words(change)}`}
                  onClick={() => redo(list.length - i)}
                >
                  Redo
                </Button>
              </li>
            ))}
            {history.back.map((change, i) => (
              <li
                key={`b${change.at}${i}`}
                className={cn("flex items-center gap-3 rounded-md px-2 py-1.5 text-sm", i === 0 && "bg-muted/60")}
              >
                <span
                  aria-hidden
                  className={cn("size-2 shrink-0 rounded-full", i === 0 ? "bg-primary" : "bg-muted-foreground/40")}
                />
                <span className="min-w-0 flex-1">
                  {words(change)}
                  <span className="block text-xs text-muted-foreground">
                    {i === 0 ? "Latest · " : ""}
                    {when(change.at, now)}
                  </span>
                </span>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  aria-label={`Go back to before: ${words(change)}`}
                  onClick={() => undo(i + 1)}
                >
                  Go back
                </Button>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}

/** The palette menu's row: undo the last change, redo, and the history. */
export function LookHistoryRow({ onLeave }: { onLeave: () => void }) {
  const history = useLookHistory();
  const { undo, redo } = useLookSteps();
  const words = useChangeWords();
  const last = history.back[0];
  const next = history.forward[0];
  if (!last && !next) return null;
  return (
    <div className="flex items-center gap-1 px-1.5 py-0.5 text-sm">
      <button
        type="button"
        disabled={!last}
        onClick={() => undo()}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-md py-1 text-left transition-colors hover:text-foreground disabled:opacity-50"
      >
        <Undo2 className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="min-w-0 truncate">
          {last ? (
            <>
              Undo <span className="text-muted-foreground">{words(last)}</span>
            </>
          ) : (
            "Nothing to undo"
          )}
        </span>
      </button>
      {next && (
        <Button type="button" size="icon-sm" variant="ghost" title={`Redo ${words(next)}`} onClick={() => redo()}>
          <Redo2 aria-hidden />
          <span className="sr-only">Redo {words(next)}</span>
        </Button>
      )}
      <Button asChild size="icon-sm" variant="ghost" title="Look history">
        <Link href="/account#look-history" onClick={onLeave}>
          <History aria-hidden />
          <span className="sr-only">Look history</span>
        </Link>
      </Button>
    </div>
  );
}
