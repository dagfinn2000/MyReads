"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Pipette } from "lucide-react";
import { hexHsv, hsvHex, isHex, toHex } from "@/lib/colour";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** Any colour the browser understands ("#abc", "rgb(…)", "hsl(…)",
 *  "oklch(…)", "tomato") → "#rrggbb", by painting it; null for what
 *  isn't a colour. In the browser only. */
export function cssColourHex(value: string): string | null {
  const text = value.trim();
  if (!text) return null;
  const bare = /^[0-9a-f]{3}([0-9a-f]{3})?$/i.test(text) ? `#${text}` : text;
  if (typeof CSS !== "undefined" && !CSS.supports("color", bare)) return null;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.fillStyle = "#000000";
  ctx.fillStyle = bare;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return toHex([r / 255, g / 255, b / 255]);
}

const RECENT_KEY = "myreads-recent-colours";
const MAX_RECENT = 10;

function recentColours(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter(isHex).slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

function rememberColour(hex: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([hex, ...recentColours().filter((c) => c !== hex)].slice(0, MAX_RECENT)));
  } catch {
    // Private browsing: nothing kept.
  }
}

type EyeDropperResult = { sRGBHex: string };
type EyeDropperCtor = new () => { open: () => Promise<EyeDropperResult> };

/** Where a pointer is across an element, 0-1 each way. */
function fraction(e: PointerEvent<HTMLElement>): [number, number] {
  const box = e.currentTarget.getBoundingClientRect();
  return [
    Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)),
    Math.min(1, Math.max(0, (e.clientY - box.top) / box.height)),
  ];
}

/**
 * Any colour at all, the same on every device: a square of the colour's
 * shades (saturation across, brightness up) and a strip of hues to drag
 * or move with the arrow keys, a box that takes a colour written any way
 * CSS writes one, a dropper that takes one from anywhere on the screen
 * (where the browser has one), and the colours used lately and those that
 * go with the theme, one tap each.
 */
export function ColourPicker({
  value,
  onChange,
  label,
  swatches = [],
  trigger,
  className,
}: {
  value: string;
  onChange: (hex: string) => void;
  /** What the colour is for, for the button and the panel. */
  label: string;
  /** Colours to offer first: the theme's own, or ones that go with it. */
  swatches?: string[];
  /** The button, if not a round swatch of the colour. */
  trigger?: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  // The hue and saturation are kept apart from the colour, so dragging to
  // black or white and back doesn't lose them (a grey has no hue).
  const [hsv, setHsv] = useState(() => hexHsv(value));
  const [typed, setTyped] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const changed = useRef(false);
  const shown = hsvHex(...hsv);

  // A colour set from outside (a suggestion, Surprise me) moves the marks.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- following the value from outside
    if (value !== shown) setHsv(hexHsv(value));
    // Only when the value itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  function pick(h: number, s: number, v: number) {
    setHsv([h, s, v]);
    changed.current = true;
    onChange(hsvHex(h, s, v));
  }

  function take(hex: string) {
    setHsv(hexHsv(hex));
    changed.current = true;
    onChange(hex);
  }

  function nudge(e: KeyboardEvent, axis: "sv" | "h") {
    const step = e.shiftKey ? 0.1 : 0.01;
    const [h, s, v] = hsv;
    const moves: Record<string, () => void> =
      axis === "sv"
        ? {
            ArrowLeft: () => pick(h, Math.max(0, s - step), v),
            ArrowRight: () => pick(h, Math.min(1, s + step), v),
            ArrowDown: () => pick(h, s, Math.max(0, v - step)),
            ArrowUp: () => pick(h, s, Math.min(1, v + step)),
          }
        : {
            ArrowLeft: () => pick((h - step * 360 + 360) % 360, s, v),
            ArrowDown: () => pick((h - step * 360 + 360) % 360, s, v),
            ArrowRight: () => pick((h + step * 360) % 360, s, v),
            ArrowUp: () => pick((h + step * 360) % 360, s, v),
            Home: () => pick(0, s, v),
            End: () => pick(359, s, v),
          };
    if (moves[e.key]) {
      e.preventDefault();
      moves[e.key]();
    }
  }

  function readTyped(text: string, final: boolean) {
    const hex = cssColourHex(text);
    if (hex) {
      setBad(false);
      if (hex !== value) take(hex);
      if (final) setTyped(null);
    } else if (final) {
      setBad(text.trim() !== "");
    }
  }

  const dropper = typeof window !== "undefined" ? (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper : undefined;
  const offered = [...new Set([...swatches.filter(isHex), ...recent])].filter((c) => c !== value).slice(0, 16);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setRecent(recentColours());
          changed.current = false;
        } else if (changed.current) {
          rememberColour(value);
        }
      }}
    >
      <PopoverTrigger asChild>
        {trigger ?? (
          <button
            type="button"
            aria-label={`${label}: ${value.toUpperCase()}. Pick a colour`}
            className={cn(
              "size-10 shrink-0 rounded-full border border-foreground/20 shadow-sm ring-offset-2 ring-offset-background outline-none focus-visible:ring-2 focus-visible:ring-ring",
              className,
            )}
            style={{ backgroundColor: value }}
          />
        )}
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={12} aria-label={label} className="grid w-64 gap-3 p-3">
        <p className="text-xs font-medium">{label}</p>
        <div
          role="slider"
          tabIndex={0}
          aria-label="Shade: saturation across, brightness up"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(hsv[2] * 100)}
          aria-valuetext={`Saturation ${Math.round(hsv[1] * 100)}%, brightness ${Math.round(hsv[2] * 100)}%`}
          className="relative h-36 cursor-crosshair touch-none rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-popover"
          style={{
            background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${hsvHex(hsv[0], 1, 1)})`,
          }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            const [x, y] = fraction(e);
            pick(hsv[0], x, 1 - y);
          }}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const [x, y] = fraction(e);
            pick(hsv[0], x, 1 - y);
          }}
          onKeyDown={(e) => nudge(e, "sv")}
        >
          <span
            aria-hidden
            className="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.4),0_1px_3px_rgb(0_0_0/0.4)]"
            style={{ left: `${hsv[1] * 100}%`, top: `${(1 - hsv[2]) * 100}%`, backgroundColor: shown }}
          />
        </div>
        <div
          role="slider"
          tabIndex={0}
          aria-label="Hue"
          aria-valuemin={0}
          aria-valuemax={359}
          aria-valuenow={Math.round(hsv[0])}
          aria-valuetext={`${Math.round(hsv[0])} degrees`}
          className="relative h-3.5 cursor-pointer touch-none rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-popover"
          style={{ background: "linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)" }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            pick(Math.min(359, fraction(e)[0] * 360), hsv[1], hsv[2]);
          }}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            pick(Math.min(359, fraction(e)[0] * 360), hsv[1], hsv[2]);
          }}
          onKeyDown={(e) => nudge(e, "h")}
        >
          <span
            aria-hidden
            className="pointer-events-none absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.4)]"
            style={{ left: `${(hsv[0] / 360) * 100}%`, backgroundColor: hsvHex(hsv[0], 1, 1) }}
          />
        </div>
        <div className="flex items-center gap-2">
          <span aria-hidden className="size-8 shrink-0 rounded-md border border-foreground/20" style={{ backgroundColor: value }} />
          <Input
            value={typed ?? value.toUpperCase()}
            spellCheck={false}
            autoComplete="off"
            aria-label="Colour, written as hex, rgb(), hsl() or a name"
            aria-invalid={bad || undefined}
            className="h-8 min-w-0 flex-1 font-mono text-xs"
            onChange={(e) => {
              setTyped(e.target.value);
              setBad(false);
              // Six hex digits are a colour already; the rest waits for Enter.
              const hex = (e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}`).toLowerCase();
              if (isHex(hex)) readTyped(hex, false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                readTyped(typed ?? value, true);
              }
            }}
            onBlur={() => typed !== null && readTyped(typed, true)}
          />
          {dropper && (
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              title="Take a colour from the screen"
              aria-label="Take a colour from the screen"
              onClick={async () => {
                try {
                  const { sRGBHex } = await new dropper().open();
                  const hex = cssColourHex(sRGBHex);
                  if (hex) take(hex);
                } catch {
                  // Closed with Escape: nothing taken.
                }
              }}
            >
              <Pipette />
            </Button>
          )}
        </div>
        {bad && <p className="-mt-1 text-xs text-destructive-strong">That isn’t a colour. Try #1E6B52, rgb(30 107 82) or teal.</p>}
        {offered.length > 0 && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Colours to pick from">
            {offered.map((hex) => (
              <button
                key={hex}
                type="button"
                title={hex.toUpperCase()}
                aria-label={hex.toUpperCase()}
                onClick={() => take(hex)}
                className="size-5 rounded-full border border-foreground/20 outline-none transition-transform hover:scale-115 focus-visible:ring-2 focus-visible:ring-ring"
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
