"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ImagePlus, LoaderCircle } from "lucide-react";
import { paletteFromImage } from "@/lib/own-theme-image";
import { ownAccentShades, photoTones } from "@/lib/own-look-style";
import {
  WALLPAPER_POSITIONS,
  type Preferences,
  type Wallpaper,
  type WallpaperPosition,
} from "@/lib/preferences";
import { mirrorPreferences } from "@/lib/preferences-html";
import { radioGroupKeyDown, rovingTabIndex } from "@/lib/radio-group";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Update = (patch: Partial<Preferences>) => void;

/**
 * A change shown at once and saved once it settles: a colour picker or a
 * slider sends a value for every step of a drag, and each would otherwise
 * be its own save.
 */
function useSettledUpdate(prefs: Preferences, update: Update, wait = 400) {
  const timer = useRef<number | undefined>(undefined);
  const pending = useRef<Partial<Preferences>>({});
  const latest = useRef(update);
  useEffect(() => {
    latest.current = update;
  });
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      if (Object.keys(pending.current).length > 0) latest.current(pending.current);
    },
    [],
  );
  return (patch: Partial<Preferences>) => {
    mirrorPreferences(patch, prefs);
    pending.current = { ...pending.current, ...patch };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const next = pending.current;
      pending.current = {};
      latest.current(next);
    }, wait);
  };
}

/** The reader's own accent colour, shown once accent "own" is chosen: a
 *  colour picker, its code, and the shades it's worn in. */
export function OwnAccentRow({ prefs, update }: { prefs: Preferences; update: Update }) {
  const settle = useSettledUpdate(prefs, update);
  const [colour, setColour] = useState(prefs.ownAccent || "#3b6ea5");
  const [typed, setTyped] = useState(colour);
  // Picked elsewhere (from the photo, or on another device): follow it.
  const [seen, setSeen] = useState(prefs.ownAccent);
  if (seen !== prefs.ownAccent) {
    setSeen(prefs.ownAccent);
    if (prefs.ownAccent && prefs.ownAccent !== colour) {
      setColour(prefs.ownAccent);
      setTyped(prefs.ownAccent);
    }
  }
  const shades = ownAccentShades(colour);
  const moved = shades.light !== colour || shades.dark !== colour;

  function choose(hex: string) {
    setColour(hex);
    setTyped(hex);
    settle({ ownAccent: hex, accent: "own" });
  }

  return (
    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[14rem_1fr] sm:items-center sm:gap-4">
      <div>
        <p className="text-sm font-medium">Your colour</p>
        <p className="text-xs text-muted-foreground">
          Any colour at all. It&rsquo;s worn a shade darker or lighter where it needs to be, so
          text on it and beside it stays easy to read.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative size-9 shrink-0 cursor-pointer overflow-hidden rounded-full border-2 border-background ring-1 ring-border">
          <span className="sr-only">Pick your colour</span>
          <input
            type="color"
            value={colour}
            onChange={(e) => choose(e.target.value.toLowerCase())}
            className="absolute -inset-2 size-[calc(100%+1rem)] cursor-pointer border-0 p-0"
          />
        </label>
        <Input
          aria-label="Your colour as a code"
          value={typed}
          onChange={(e) => {
            const v = e.target.value.trim();
            setTyped(v);
            const m = /^#?([0-9a-f]{6})$/i.exec(v);
            if (m) choose(`#${m[1].toLowerCase()}`);
          }}
          className="h-8 w-28 font-mono text-xs"
          spellCheck={false}
        />
        {moved && (
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            Worn as
            <span className="size-4 rounded-full ring-1 ring-border" style={{ background: shades.light }} title={`Light themes: ${shades.light}`} />
            <span className="size-4 rounded-full ring-1 ring-border" style={{ background: shades.dark }} title={`Dark themes: ${shades.dark}`} />
            in light and dark themes
          </span>
        )}
      </div>
    </div>
  );
}

/** A photo made ready for the page: no wider or taller than 2560 px, as a
 *  JPEG, which keeps a phone's 10 MB photo to a few hundred KB; and its
 *  darkest and lightest tones, which say how much veil text needs. */
async function shrink(file: File): Promise<{ blob: Blob; tones: { low: number; high: number } }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2560 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  // A copy 64 px wide stands in for the blur.
  const small = document.createElement("canvas");
  small.width = 64;
  small.height = Math.max(1, Math.round((64 * bitmap.height) / bitmap.width));
  const ctx = small.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0, small.width, small.height);
  const tones = photoTones(ctx.getImageData(0, 0, small.width, small.height).data);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No image"))), "image/jpeg", 0.85),
  );
  return { blob, tones };
}

/** Sends a photo to the server; its address, or an error to show. */
export async function uploadWallpaper(
  file: File,
): Promise<{ url?: string; tones?: { low: number; high: number }; error?: string }> {
  try {
    const { blob, tones } = await shrink(file);
    const form = new FormData();
    form.append("file", blob, "wallpaper.jpg");
    const res = await fetch("/api/covers/upload", { method: "POST", body: form });
    const json = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
    if (!res.ok || !json.url) return { error: json.error ?? "That photo couldn’t be saved. Try another." };
    return { url: json.url, tones };
  } catch {
    return { error: "That photo couldn’t be read. Try a JPEG or PNG." };
  }
}

const POSITION_LABELS: Record<WallpaperPosition, string> = {
  top: "Top",
  center: "Middle",
  bottom: "Bottom",
};

/** A slider that shows its value, for the photo's blur and veil. */
function Range({
  label,
  hint,
  value,
  min,
  max,
  unit,
  onChange,
}: {
  label: string;
  hint: string;
  value: number;
  min: number;
  max: number;
  unit: string;
  onChange: (v: number) => void;
}) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <span className="flex items-baseline justify-between gap-2 text-sm">
        <label htmlFor={id} className="font-medium">
          {label}
        </label>
        <output htmlFor={id} aria-hidden="true" className="text-xs text-muted-foreground tabular-nums">
          {value}
          {unit}
        </output>
      </span>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        value={value}
        aria-valuetext={`${value}${unit}`}
        aria-describedby={`${id}-hint`}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-primary"
      />
      <span id={`${id}-hint`} className="text-xs text-muted-foreground">
        {hint}
      </span>
    </div>
  );
}

/**
 * The photo behind the pages, shown while Background is "Your photo": the
 * photo itself, how soft and how veiled it is, which part shows, and the
 * accent colours it suggests.
 */
export function WallpaperSettings({
  prefs,
  update,
  fileRef,
}: {
  prefs: Preferences;
  update: Update;
  fileRef: React.RefObject<HTMLInputElement | null>;
}) {
  const settle = useSettledUpdate(prefs, update);
  const [w, setW] = useState<Wallpaper>(prefs.wallpaper);
  const [palette, setPalette] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A new photo (uploaded here, or another device's) brings its colours.
  const [seenUrl, setSeenUrl] = useState(prefs.wallpaper.url);
  if (seenUrl !== prefs.wallpaper.url) {
    setSeenUrl(prefs.wallpaper.url);
    setW(prefs.wallpaper);
  }
  useEffect(() => {
    let live = true;
    if (w.url) paletteFromImage(w.url).then((p) => live && setPalette(p));
    return () => {
      live = false;
    };
  }, [w.url]);

  function change(patch: Partial<Wallpaper>) {
    const next = { ...w, ...patch };
    setW(next);
    settle({ wallpaper: next });
  }

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    const { url, tones, error } = await uploadWallpaper(file);
    setBusy(false);
    if (!url) return setError(error ?? null);
    const next = { ...w, ...tones, url };
    setW(next);
    update({ wallpaper: next, background: "photo" });
  }

  return (
    <div id="your-photo" className="grid gap-3 rounded-lg border bg-muted/30 p-3 sm:ml-[15rem]">
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <div className="flex flex-wrap items-center gap-3">
        <span
          aria-hidden="true"
          className="h-16 w-24 shrink-0 rounded-md border bg-muted bg-cover"
          style={w.url ? { backgroundImage: `url("${w.url}")`, backgroundPosition: `center ${w.position}` } : undefined}
        />
        <div className="grid min-w-0 flex-1 gap-1">
          <p className="text-sm font-medium">Your photo</p>
          <p className="text-xs text-muted-foreground">
            Stays on this server and only shows when you&rsquo;re signed in. A theme with a
            picture of its own still shows that instead.
          </p>
        </div>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => fileRef.current?.click()}>
          {busy ? <LoaderCircle className="animate-spin" /> : <ImagePlus />}
          {busy ? "Saving…" : w.url ? "Change photo" : "Choose a photo"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-destructive-strong">
          {error}
        </p>
      )}
      {w.url && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Range
              label="Softness"
              hint="Blurs the photo, so it sits back."
              value={w.blur}
              min={0}
              max={24}
              unit=" px"
              onChange={(blur) => change({ blur })}
            />
            <Range
              label="Veil"
              hint="Lays more of the page’s colour over it. At 0% it’s still veiled just enough for text to read well."
              value={w.dim}
              min={0}
              max={90}
              unit="%"
              onChange={(dim) => change({ dim })}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">Show its</span>
            <div role="radiogroup" aria-label="Which part of the photo shows" className="flex gap-1" onKeyDown={radioGroupKeyDown}>
              {WALLPAPER_POSITIONS.map((p, i) => (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={w.position === p}
                  tabIndex={rovingTabIndex(w.position === p, i === 0, true)}
                  onClick={() => change({ position: p })}
                  className={cn(
                    "rounded-md border px-2.5 py-1 text-xs transition-colors hover:bg-accent hover:text-accent-foreground",
                    w.position === p && "border-primary bg-primary/10 font-medium",
                  )}
                >
                  {POSITION_LABELS[p]}
                </button>
              ))}
            </div>
          </div>
          {palette.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium">Accent from your photo</span>
              {palette.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Use ${hex} as your accent colour`}
                  aria-pressed={prefs.accent === "own" && prefs.ownAccent === hex}
                  title={hex}
                  onClick={() => update({ accent: "own", ownAccent: hex })}
                  className={cn(
                    "size-6 rounded-full border-2 border-background ring-1 ring-border",
                    prefs.accent === "own" && prefs.ownAccent === hex && "ring-2 ring-foreground",
                  )}
                  style={{ background: hex }}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
