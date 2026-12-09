"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";

export type Match = "any" | "all";

/** "Match Any | All" for a filter of several ticked things (tags, moods):
 *  a radio group the arrow keys move along. */
export function MatchToggle({ value, onChange }: { value: Match; onChange: (match: Match) => void }) {
  const label = useId();
  return (
    <div className="flex items-center justify-between gap-2">
      <span id={label} className="text-sm font-medium">
        Match
      </span>
      <div
        role="radiogroup"
        aria-labelledby={label}
        className="inline-flex rounded-lg border p-0.5"
        onKeyDown={(e) => {
          const to: Match | null =
            e.key === "ArrowLeft" || e.key === "ArrowUp"
              ? "any"
              : e.key === "ArrowRight" || e.key === "ArrowDown"
                ? "all"
                : null;
          if (!to) return;
          e.preventDefault();
          onChange(to);
          e.currentTarget.querySelector<HTMLElement>(`[data-match="${to}"]`)?.focus();
        }}
      >
        {(["any", "all"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            data-match={m}
            aria-checked={value === m}
            tabIndex={value === m ? 0 : -1}
            onClick={() => onChange(m)}
            className={cn(
              "rounded-md px-2.5 py-0.5 text-sm",
              value === m
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {m === "any" ? "Any" : "All"}
          </button>
        ))}
      </div>
    </div>
  );
}
