"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * What the pictures made in the browser share: the quote pictures
 * (components/quote-card-dialog.tsx) and the picture of a year
 * (components/year-story.tsx). They're drawn on a canvas, then downloaded
 * or handed to another app; nothing is sent to the server.
 */

/** The app's book face as a canvas must name it (next/font gives it a name
 *  of its own), and a typewriter face. */
export function pictureFonts(): { serif: string; mono: string } {
  const literata = getComputedStyle(document.documentElement).getPropertyValue("--font-literata").trim();
  return {
    serif: `${literata ? `${literata}, ` : ""}Georgia, serif`,
    mono: `"SF Mono", "Cascadia Mono", "Roboto Mono", Menlo, Consolas, "Courier New", monospace`,
  };
}

/** Whether this device can hand a picture to another app (phones, mostly). */
export function canSharePictures(): boolean {
  try {
    const probe = new File([new Uint8Array(1)], "picture.png", { type: "image/png" });
    return !!navigator.canShare?.({ files: [probe] });
  } catch {
    return false;
  }
}

/** The canvas as a PNG. */
export function canvasPicture(canvas: HTMLCanvasElement | null): Promise<Blob | null> {
  return new Promise((resolve) => {
    if (!canvas) return resolve(null);
    canvas.toBlob(resolve, "image/png");
  });
}

/** Saves the picture as a download named `name`. */
export function downloadPicture(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Hands the picture to another app through the device's share sheet. */
export async function sharePicture(blob: Blob, name: string, title: string): Promise<void> {
  const file = new File([blob], name, { type: "image/png" });
  try {
    await navigator.share({ files: [file], title });
  } catch {
    // Cancelled, or the other app said no: nothing to do.
  }
}

/**
 * The look last chosen for a picture, kept in this browser only, under
 * `key`: each part as it was saved if it is still one of `allowed`, else as
 * in `fallback`. `choose` changes some parts and keeps the whole for next
 * time.
 */
export function useSavedChoice<T extends Record<string, string>>(
  key: string,
  fallback: T,
  allowed: { readonly [K in keyof T]: readonly T[K][] },
): [T, (next: Partial<T>) => void] {
  const [choice, setChoice] = useState<T>(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
      if (!saved || typeof saved !== "object") return fallback;
      const out = { ...fallback };
      for (const part of Object.keys(fallback) as (keyof T)[]) {
        const value = (saved as Record<keyof T, unknown>)[part];
        if (allowed[part].includes(value as T[keyof T])) out[part] = value as T[keyof T];
      }
      return out;
    } catch {
      return fallback;
    }
  });
  function choose(next: Partial<T>) {
    const value = { ...choice, ...next };
    setChoice(value);
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Not kept: it starts on the fallback next time.
    }
  }
  return [choice, choose];
}

/** Download and, where the device can (`canShare`), Share for the picture
 *  on `canvas`, as a file called `name`; `busy` while it is being made. */
export function usePictureActions(canvas: RefObject<HTMLCanvasElement | null>, name: string, title: string) {
  const [canShare] = useState(canSharePictures);
  const [busy, setBusy] = useState(false);
  async function download() {
    setBusy(true);
    const blob = await canvasPicture(canvas.current);
    setBusy(false);
    if (blob) downloadPicture(blob, name);
  }
  async function share() {
    setBusy(true);
    const blob = await canvasPicture(canvas.current);
    setBusy(false);
    if (blob) await sharePicture(blob, name, title);
  }
  return { canShare, busy, download, share };
}

/** The cover image, if it can be drawn: covers on this server always can,
 *  another site's only when it allows it. */
export function useCoverImage(url: string | null): HTMLImageElement | null {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    const img = new Image();
    if (!url.startsWith("/")) img.crossOrigin = "anonymous";
    img.onload = () => live && setImage(img);
    img.src = url;
    return () => {
      live = false;
    };
  }, [url]);
  return url ? image : null;
}

/** Several covers at once, for the picture of a year: each address's image
 *  once it has loaded and can be drawn. */
export function useCoverImages(urls: readonly string[]): Record<string, HTMLImageElement> {
  const key = urls.join("\n");
  const [images, setImages] = useState<Record<string, HTMLImageElement>>({});
  useEffect(() => {
    let live = true;
    for (const url of key ? key.split("\n") : []) {
      const img = new Image();
      if (!url.startsWith("/")) img.crossOrigin = "anonymous";
      img.onload = () => live && setImages((had) => ({ ...had, [url]: img }));
      img.src = url;
    }
    return () => {
      live = false;
    };
  }, [key]);
  return images;
}
