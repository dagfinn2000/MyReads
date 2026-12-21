"use client";

import { useRef, useState } from "react";
import { X } from "lucide-react";
import { motionAllowed } from "@/lib/motion";
import { radioGroupKeyDown, rovingTabIndex } from "@/lib/radio-group";
import { cn } from "@/lib/utils";
import { usePreferences } from "@/components/preferences-provider";
import { useSound } from "@/components/sounds";
import { StarGraphic } from "@/components/stars";
import { Button } from "@/components/ui/button";

/** A quick bounce when a rating is picked. Skipped when animations are off. */
function pop(el: Element | null | undefined) {
  if (!el || !motionAllowed()) return;
  el.animate(
    [{ transform: "scale(1)" }, { transform: "scale(1.15)" }, { transform: "scale(1)" }],
    { duration: 320, easing: "cubic-bezier(0.3, 1.6, 0.5, 1)" },
  );
}

/**
 * With gilt stars (Look > Rating stars), the picked stars catch the light
 * one after another, as if the page were tilted under a lamp. Skipped when
 * animations are off; themes drawn in one ink brighten the same way.
 */
function glint(row: Element | null | undefined) {
  if (!row || !motionAllowed() || document.documentElement.dataset.starFinish !== "gilt") return;
  row.querySelectorAll(".rating-star").forEach((star, i) => {
    star.animate(
      [{ filter: "none" }, { filter: "brightness(1.3) saturate(1.08)", offset: 0.35 }, { filter: "none" }],
      { duration: 650, delay: 120 + i * 70, easing: "ease-out" },
    );
  });
}

/**
 * Interactive 1–5 star rating input with half-star steps.
 *
 * Three ways to pick a value:
 *  - click a star's left or right half (hovering previews, clicking commits),
 *  - scrub: press or touch anywhere on the stars and drag — the value
 *    tracks the pointer with live preview and commits on release, which is
 *    what makes half-star precision workable on a phone,
 *  - keyboard: the stars are one slider, moved with the arrow keys.
 *
 * The chosen value (half-star units, 0 = unrated) is submitted through a
 * hidden input so the surrounding form can stay a plain <form action={…}>.
 * Stars render larger below the sm breakpoint — a roomier first touch.
 *
 * Follows the rating style in Preferences: whole stars only (steps of 2),
 * a row of 1–10 buttons, or — with ratings switched off — just the hidden
 * input, so saving the form keeps whatever rating the book already had.
 *
 * `label` names what is rated for screen readers ("Plot", else "Rating"), and
 * `small` draws the stars a size down on wider screens, for the plot,
 * characters and writing under a book's own rating. On a phone they keep
 * the full size, which the scrub needs.
 */
export function StarRatingInput({
  name,
  defaultValue = 0,
  label,
  small = false,
}: {
  name: string;
  defaultValue?: number;
  label?: string;
  small?: boolean;
}) {
  const { ratingStyle } = usePreferences();
  if (ratingStyle === "off") return <input type="hidden" name={name} value={defaultValue} />;
  if (ratingStyle === "ten") {
    return <TenPointInput name={name} defaultValue={defaultValue} label={label} />;
  }
  return (
    <StarInput
      name={name}
      defaultValue={defaultValue}
      whole={ratingStyle === "whole"}
      label={label}
      small={small}
    />
  );
}

function StarInput({
  name,
  defaultValue,
  whole,
  label,
  small,
}: {
  name: string;
  defaultValue: number;
  /** Whole stars only: every value is even. */
  whole: boolean;
  label?: string;
  small: boolean;
}) {
  const [value, setValue] = useState(defaultValue);
  const [hover, setHover] = useState<number | null>(null);
  const sound = useSound();
  const rowRef = useRef<HTMLDivElement>(null);
  const scrubbing = useRef(false);

  const preview = hover ?? value;

  const steps = whole ? 5 : 10;
  const unit = 10 / steps; // half-star units per step

  /** Pointer x → value 1–10 (clamped; can't scrub to 0), whole stars
   *  rounding up to the next even value. */
  function valueAt(clientX: number): number {
    const rect = rowRef.current!.getBoundingClientRect();
    const fraction = (clientX - rect.left) / rect.width;
    return Math.min(10, Math.max(unit, Math.ceil(fraction * steps) * unit));
  }

  function onPointerDown(e: React.PointerEvent) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    scrubbing.current = true;
    try {
      rowRef.current?.setPointerCapture(e.pointerId);
    } catch {
      // Capture can fail if the pointer is already gone (or in synthetic
      // event dispatch); scrubbing still works, just without retargeting.
    }
    setHover(valueAt(e.clientX));
  }

  function onPointerMove(e: React.PointerEvent) {
    // A mouse over the stars previews where a click would land.
    if (scrubbing.current || e.pointerType === "mouse") setHover(valueAt(e.clientX));
  }

  function onPointerUp(e: React.PointerEvent) {
    if (!scrubbing.current) return;
    scrubbing.current = false;
    setValue(valueAt(e.clientX));
    setHover(null);
    pop(rowRef.current);
    glint(rowRef.current);
    sound("rated");
  }

  function onPointerCancel() {
    // The browser claimed the gesture (it became a vertical page scroll,
    // thanks to touch-pan-y) — drop the preview without committing.
    scrubbing.current = false;
    setHover(null);
  }

  /** Arrows a step (half a star, or a whole one), Page Up and Down a
   *  whole star, Home to no rating and End to five stars. */
  function onKeyDown(e: React.KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    let next: number;
    switch (e.key) {
      case "ArrowRight":
      case "ArrowUp":
        next = Math.floor(value / unit) * unit + unit;
        break;
      case "ArrowLeft":
      case "ArrowDown":
        next = Math.ceil(value / unit) * unit - unit;
        break;
      case "PageUp":
        next = value + 2;
        break;
      case "PageDown":
        next = value - 2;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = 10;
        break;
      default:
        return;
    }
    e.preventDefault();
    setHover(null);
    setValue(Math.min(10, Math.max(0, next)));
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <input type="hidden" name={name} value={value} />
      {/* One control, a slider from no rating to five stars: Tab stops on
          it once, and the arrows move it. A click or a touch lands where
          it falls, and pressing and dragging scrubs across the stars,
          which is what makes half-star precision workable on a phone. */}
      <div
        ref={rowRef}
        role="slider"
        tabIndex={0}
        aria-label={label ?? "Rating"}
        aria-valuemin={0}
        aria-valuemax={5}
        aria-valuenow={value / 2}
        aria-valuetext={value > 0 ? `${value / 2} ${value === 2 ? "star" : "stars"}` : "Not rated"}
        // touch-pan-y: vertical swipes still scroll the page; horizontal
        // movement belongs to the scrub.
        className="relative w-fit cursor-pointer touch-pan-y rounded-sm outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50"
        onMouseLeave={() => setHover(null)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onKeyDown={onKeyDown}
      >
        <StarGraphic value={preview} starClassName={small ? "size-8 sm:size-5" : "size-8 sm:size-6"} />
      </div>
      <span className="w-8 text-sm text-muted-foreground tabular-nums" aria-hidden="true">
        {preview > 0 ? preview / 2 : "–"}
      </span>
      {value > 0 && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          title={label ? `Clear ${label.toLowerCase()} rating` : "Clear rating"}
          onClick={() => {
            setValue(0);
            // This button goes with the rating: focus stays on the stars.
            rowRef.current?.focus();
          }}
        >
          <X data-slot="icon" />
        </Button>
      )}
    </div>
  );
}

/** "Out of 10": ten numbered buttons, the chosen one highlighted. A radio
 *  group: Tab stops on it once, and the arrows move the choice. */
function TenPointInput({
  name,
  defaultValue,
  label,
}: {
  name: string;
  defaultValue: number;
  label?: string;
}) {
  const [value, setValue] = useState(defaultValue);
  const sound = useSound();
  const groupRef = useRef<HTMLDivElement>(null);
  return (
    <div className="flex flex-wrap items-center gap-1">
      <input type="hidden" name={name} value={value} />
      <div
        ref={groupRef}
        role="radiogroup"
        aria-label={label ?? "Rating"}
        className="flex flex-wrap items-center gap-1"
        onKeyDown={radioGroupKeyDown}
      >
        {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={value === v}
            tabIndex={rovingTabIndex(value === v, v === 1, value > 0)}
            aria-label={`${v} out of 10`}
            onClick={(e) => {
              setValue(v);
              pop(e.currentTarget);
              sound("rated");
            }}
            className={cn(
              "size-8 rounded-md border text-sm tabular-nums transition-colors hover:border-ring/60 sm:size-7",
              value === v && "border-primary bg-primary text-primary-foreground",
              value > v && "bg-muted",
            )}
          >
            {v}
          </button>
        ))}
      </div>
      {value > 0 && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          title={label ? `Clear ${label.toLowerCase()} rating` : "Clear rating"}
          onClick={() => {
            setValue(0);
            // This button goes with the rating: focus stays on the numbers.
            groupRef.current?.querySelector<HTMLElement>('[role="radio"]')?.focus();
          }}
        >
          <X data-slot="icon" />
        </Button>
      )}
    </div>
  );
}
