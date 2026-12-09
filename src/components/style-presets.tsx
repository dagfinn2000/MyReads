"use client";

import { useState } from "react";
import { Check, Undo2 } from "lucide-react";
import type { Preferences } from "@/lib/preferences";
import {
  GAUGE_STEPS,
  STYLE_LABELS,
  STYLE_PRESETS,
  currentStyle,
  nearestStyle,
  styleGauges,
  stylePatch,
  undoPatch,
  type StylePreset,
} from "@/lib/style-presets";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const GAUGES = [
  ["touches", "Touches"],
  ["motion", "Motion"],
  ["sound", "Sound"],
] as const;

function settings(n: number): string {
  return `${n} setting${n === 1 ? "" : "s"}`;
}

/** A style's three gauges: how many of its touches, animations and sounds
 *  it turns on, as a row of short bars each. */
function Gauges({ style }: { style: StylePreset }) {
  const levels = styleGauges(style);
  return (
    <span className="grid content-start gap-1" aria-hidden>
      {GAUGES.map(([key, label]) => (
        <span key={key} className="flex items-center gap-2">
          <span className="w-12 text-[11px] leading-none text-muted-foreground">{label}</span>
          <span className="flex gap-0.5">
            {Array.from({ length: GAUGE_STEPS }, (_, i) => (
              <span
                key={i}
                className={cn(
                  "h-1.5 w-2.5 rounded-full",
                  i < levels[key] ? "bg-primary" : "bg-foreground/12",
                )}
              />
            ))}
          </span>
        </span>
      ))}
    </span>
  );
}

/**
 * Preferences > Look > Style: five styles, from Simple to Everything on,
 * that set the small touches, animations and sounds in one go
 * (lib/style-presets.ts). The one the settings fit is marked; picking
 * another changes only what doesn't fit it, says how much that was, and
 * can be undone.
 */
export function StylePresets({
  prefs,
  update,
}: {
  prefs: Preferences;
  update: (patch: Partial<Preferences>) => void;
}) {
  const current = currentStyle(prefs);
  // What the last pick replaced, to put back.
  const [last, setLast] = useState<{ style: StylePreset; undo: Partial<Preferences> } | null>(null);
  const [undone, setUndone] = useState(false);

  function pick(style: StylePreset) {
    const patch = stylePatch(prefs, style);
    if (Object.keys(patch).length === 0) return;
    setLast({ style, undo: undoPatch(prefs, patch) });
    setUndone(false);
    update(patch);
  }

  function undo() {
    if (!last) return;
    update(last.undo);
    setLast(null);
    setUndone(true);
  }

  const nearest = current ? null : nearestStyle(prefs);
  const changed = last && current === last.style ? Object.keys(last.undo).length : 0;

  return (
    <Card id="style" className="scroll-mt-20">
      <CardHeader>
        <CardTitle>Style</CardTitle>
        <CardDescription>
          Sets the small touches, animations and sounds in one go. Your theme, colours,
          background and fonts stay as they are, and every setting below can still be changed
          on its own.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <div role="group" aria-label="Styles" className="grid grid-cols-1 gap-2 xl:grid-cols-5">
          {STYLE_PRESETS.map((style) => {
            const on = style === current;
            const n = on ? 0 : Object.keys(stylePatch(prefs, style)).length;
            const { name, blurb } = STYLE_LABELS[style];
            return (
              <button
                key={style}
                type="button"
                aria-pressed={on}
                aria-describedby={`style-${style}-blurb`}
                onClick={() => pick(style)}
                data-style={style}
                className={cn(
                  "style-card grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-1 rounded-lg border bg-card p-3 text-left transition-[border-color,background-color,box-shadow]",
                  "xl:grid-cols-1 xl:grid-rows-[auto_1fr_auto_auto] xl:gap-y-2",
                  on
                    ? "border-primary bg-primary/6 ring-1 ring-primary"
                    : "hover:border-ring/60 hover:bg-muted/50",
                )}
              >
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  {name}
                  {on && <Check aria-hidden className="size-4 text-primary" />}
                </span>
                <span
                  id={`style-${style}-blurb`}
                  className="col-start-1 text-xs leading-snug text-muted-foreground"
                >
                  {blurb}
                </span>
                <span className="col-start-2 row-span-3 row-start-1 self-center xl:col-start-1 xl:row-span-1 xl:row-start-auto xl:mt-1">
                  <Gauges style={style} />
                </span>
                <span
                  className={cn(
                    "col-start-1 text-[11px] leading-snug",
                    on ? "font-medium" : "text-muted-foreground",
                  )}
                >
                  {on ? "In use" : `Changes ${settings(n)}`}
                </span>
              </button>
            );
          })}
        </div>
        <p className="flex flex-wrap items-center gap-x-2 text-sm empty:hidden" aria-live="polite">
          {changed > 0 && last ? (
            <>
              <span>
                {STYLE_LABELS[last.style].name} is on: {settings(changed)} changed.
              </span>
              <Button type="button" variant="ghost" size="sm" onClick={undo}>
                <Undo2 data-slot="icon" />
                Undo
              </Button>
            </>
          ) : undone ? (
            <span className="text-muted-foreground">Back as it was.</span>
          ) : nearest ? (
            <span className="text-muted-foreground">
              A mix of your own, {settings(nearest.away)} away from{" "}
              {STYLE_LABELS[nearest.style].name}.
            </span>
          ) : null}
        </p>
        {prefs.motion === "off" && (
          <p className="text-xs text-muted-foreground">
            Animations are off (Motion and sound), so nothing moves whichever style you pick.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
