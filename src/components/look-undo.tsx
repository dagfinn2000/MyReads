"use client";

import { useEffect, useState } from "react";
import { Redo2, Shirt, Undo2 } from "lucide-react";
import { LOOK_HISTORY_EVENT, readLookHistory, type LookHistoryNews } from "@/lib/look-history";
import { useChangeWords, useLookSteps } from "@/components/look-history";
import { Button } from "@/components/ui/button";

/** How long the notice stays, unless the pointer or focus is on it. */
const SHOWN_FOR_MS = 10_000;

type Notice = LookHistoryNews & { shownAt: number };

/**
 * At the foot of the page for a few seconds: "Now wearing Kyoto · Undo"
 * after a look is put on, and after a step through the look's history
 * (lib/look-history.ts: Undo and Redo in the palette menu, Account's
 * History, the u and U keys) what it did, with the way back. Undo after
 * wearing a look puts back everything since it was put on.
 */
export function LookUndo() {
  const { undo, redo } = useLookSteps();
  const words = useChangeWords();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [held, setHeld] = useState(false);

  useEffect(() => {
    function onNews(e: Event) {
      const news = (e as CustomEvent<LookHistoryNews | undefined>).detail;
      // Only a look put on, of the changes made: the rest show where they're made.
      if (!news || (news.kind === "record" && !news.change.look)) return;
      setNotice({ ...news, shownAt: Date.now() });
    }
    window.addEventListener(LOOK_HISTORY_EVENT, onNews);
    return () => window.removeEventListener(LOOK_HISTORY_EVENT, onNews);
  }, []);

  useEffect(() => {
    if (!notice || held) return;
    const timer = setTimeout(() => setNotice(null), SHOWN_FOR_MS);
    return () => clearTimeout(timer);
  }, [notice, held]);

  function back() {
    if (!notice) return;
    if (notice.kind === "record") {
      // Back to before the look, however much has changed since.
      const at = readLookHistory().back.findIndex((c) => c.at === notice.change.at && c.look === notice.change.look);
      if (at >= 0) undo(at + 1);
    } else undo(1);
    setNotice(null);
  }

  function forward() {
    redo(notice?.count ?? 1);
    setNotice(null);
  }

  const text = !notice ? null : notice.kind === "record" ? (
    <>
      Now wearing <span className="font-medium">{notice.change.look}</span>
    </>
  ) : notice.kind === "undo" ? (
    <>
      {(notice.count ?? 1) > 1 ? `${notice.count} changes undone, back to before` : "Undone:"}{" "}
      <span className="font-medium">{words(notice.change)}</span>
    </>
  ) : (
    <>
      {(notice.count ?? 1) > 1 ? `${notice.count} changes redone, up to` : "Redone:"}{" "}
      <span className="font-medium">{words(notice.change)}</span>
    </>
  );
  const Icon = notice?.kind === "undo" ? Undo2 : notice?.kind === "redo" ? Redo2 : Shirt;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[59] flex justify-center px-4">
      {notice && (
        <div
          key={notice.shownAt}
          role="status"
          onPointerEnter={() => setHeld(true)}
          onPointerLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHeld(false);
          }}
          className="page-in pointer-events-auto flex max-w-lg items-center gap-3 rounded-lg border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-lg"
        >
          <Icon className="size-4 shrink-0 text-primary" aria-hidden />
          <span className="min-w-0 flex-1">{text}</span>
          {notice.kind === "undo" ? (
            <Button type="button" size="sm" variant="outline" onClick={forward}>
              Redo
            </Button>
          ) : (
            <Button type="button" size="sm" variant="outline" onClick={back}>
              Undo
            </Button>
          )}
          <Button type="button" size="sm" variant="ghost" onClick={() => setNotice(null)}>
            Close
          </Button>
        </div>
      )}
    </div>
  );
}
