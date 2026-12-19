"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Shirt } from "lucide-react";
import { ownThemeRefs } from "@/lib/own-themes";
import { LOOK_WORN_EVENT, wearLook, type LookWornDetail } from "@/lib/wear-look";
import { usePreferences } from "@/components/preferences-provider";
import { Button } from "@/components/ui/button";

/** How long the notice stays, unless the pointer or focus is on it. */
const SHOWN_FOR_MS = 10_000;

/**
 * "Now wearing Kyoto · Undo", at the foot of the page for a few seconds
 * after a look is put on, from the Account page or the palette menu. Undo
 * puts back every setting the look changed and the theme worn before.
 */
export function LookUndo() {
  const router = useRouter();
  const prefs = usePreferences();
  const [worn, setWorn] = useState<(LookWornDetail & { at: number }) | null>(null);
  const [held, setHeld] = useState(false);
  const prefsRef = useRef(prefs);
  useEffect(() => {
    prefsRef.current = prefs;
  }, [prefs]);

  useEffect(() => {
    function onWorn(e: Event) {
      const detail = (e as CustomEvent<LookWornDetail>).detail;
      if (detail) setWorn({ ...detail, at: Date.now() });
    }
    window.addEventListener(LOOK_WORN_EVENT, onWorn);
    return () => window.removeEventListener(LOOK_WORN_EVENT, onWorn);
  }, []);

  useEffect(() => {
    if (!worn || held) return;
    const timer = setTimeout(() => setWorn(null), SHOWN_FOR_MS);
    return () => clearTimeout(timer);
  }, [worn, held]);

  function undo() {
    if (!worn) return;
    const now = prefsRef.current;
    wearLook(worn.before, {
      prefs: now,
      refs: ownThemeRefs(now.ownThemes),
      refresh: () => router.refresh(),
      announce: false,
    });
    setWorn(null);
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[59] flex justify-center px-4">
      {worn && (
        <div
          key={worn.at}
          role="status"
          onPointerEnter={() => setHeld(true)}
          onPointerLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHeld(false);
          }}
          className="page-in pointer-events-auto flex max-w-lg items-center gap-3 rounded-lg border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-lg"
        >
          <Shirt className="size-4 shrink-0 text-primary" aria-hidden />
          <span className="flex-1">
            Now wearing <span className="font-medium">{worn.name}</span>
          </span>
          <Button type="button" size="sm" variant="outline" onClick={undo}>
            Undo
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setWorn(null)}>
            Close
          </Button>
        </div>
      )}
    </div>
  );
}
