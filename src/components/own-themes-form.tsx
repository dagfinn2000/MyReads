"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { Check, Copy, Moon, Pencil, Plus, Sun, SunMoon } from "lucide-react";
import {
  MAX_OWN_THEMES,
  cleanThemeLook,
  cleanThemeName,
  newOwnThemeId,
  ownThemeMode,
  ownThemeRefs,
  themeShareCode,
  twinName,
  twinTheme,
  type OwnTheme,
  type OwnThemeLook,
} from "@/lib/own-themes";
import { parseThemeSetting, repairThemeSetting, themeSettingIds } from "@/lib/themes";
import { chooseTheme, chosenThemeValue, showOwnThemesNow, showPageTheme, storeThemeSetting } from "@/lib/theme-choice";
import { Button } from "@/components/ui/button";
import { ColourStrip, ThemeStudio, type ReaderWins } from "@/components/theme-studio";

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme-account", "data-theme-device"],
  });
  return () => observer.disconnect();
}

/**
 * Your own themes (Look > Theme): the themes made in the theme studio,
 * each to wear, change, share as a code, give a twin for the other mode,
 * or delete; and the studio itself, opened here or from the palette
 * menu's + (which comes here with ?studio=new).
 */
export function OwnThemesForm({
  themes,
  readerWins,
  onChange,
}: {
  themes: OwnTheme[];
  /** The reader's settings in Look that win over a theme's own (the
   *  accent colour, corners, faces), by name; null for each that lets the
   *  theme's show. */
  readerWins: ReaderWins;
  onChange: (themes: OwnTheme[]) => void;
}) {
  const chosen = useSyncExternalStore(subscribe, chosenThemeValue, () => "");
  const [editing, setEditing] = useState<OwnTheme | "new" | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const makeRef = useRef<HTMLButtonElement>(null);
  const [saved, setSaved] = useState<{ id: string; twinOf?: string } | null>(null);
  const asked = useSearchParams().get("studio");

  // The palette menu's + opens the studio here.
  useEffect(() => {
    if (asked !== "new") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- opened once, from the address
    setEditing("new");
    // Taken off the address, so a reload doesn't open the studio again. A
    // moment later: on the first load this runs before Next's router has
    // taken over history.replaceState, and a change it didn't see would be
    // put back the next time it drew the page (after a save, say).
    const timer = setTimeout(() => {
      const url = new URL(location.href);
      url.searchParams.delete("studio");
      history.replaceState(null, "", url);
    }, 0);
    return () => clearTimeout(timer);
  }, [asked]);

  const full = themes.length >= MAX_OWN_THEMES;

  function store(next: OwnTheme[]) {
    showOwnThemesNow(next);
    onChange(next);
  }

  function save(values: OwnThemeLook & { name: string }, use: boolean) {
    const current = editing && editing !== "new" ? editing : null;
    const look = cleanThemeLook(values);
    if (!look) return;
    const theme: OwnTheme = { ...look, id: current?.id ?? newOwnThemeId(), name: cleanThemeName(values.name) };
    const next = current ? themes.map((t) => (t.id === theme.id ? theme : t)) : [...themes, theme].slice(0, MAX_OWN_THEMES);
    store(next);
    if (use) chooseTheme(theme.id, ownThemeMode(theme), ownThemeRefs(next));
    setEditing(null);
    setSaved({ id: theme.id });
  }

  function remove(theme: OwnTheme) {
    const next = themes.filter((t) => t.id !== theme.id);
    store(next);
    setConfirming(null);
    if (editing && editing !== "new" && editing.id === theme.id) setEditing(null);
    // The theme stops being worn here at once; the server does the same for
    // the account and the parts of the app (actions/preferences.ts).
    const value = chosenThemeValue();
    const worn = parseThemeSetting(value, ownThemeRefs(themes));
    if (worn && themeSettingIds(worn).includes(theme.id)) {
      const left = ownThemeRefs(themes.filter((t) => t.id !== theme.id));
      storeThemeSetting(
        repairThemeSetting(value, left) ?? { kind: "fixed", id: ownThemeMode(theme) === "dark" ? "dark" : "light" },
      );
    }
    showPageTheme();
    // Its row is gone: keep the keyboard in this card, not back at the top.
    requestAnimationFrame(() => makeRef.current?.focus());
  }

  /** Delete asks first: the keyboard moves to "Keep", and "Keep" brings it
   *  back to the theme's own Delete button. */
  function askToDelete(id: string) {
    setConfirming(id);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-keep-theme="${id}"]`)?.focus());
  }
  function keep(id: string) {
    setConfirming(null);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-delete-theme="${id}"]`)?.focus());
  }

  function makeTwin(theme: OwnTheme) {
    if (full) return;
    const mode = ownThemeMode(theme);
    const twin: OwnTheme = { ...cleanThemeLook(twinTheme(theme))!, id: newOwnThemeId(), name: twinName(theme.name, mode) };
    const at = themes.findIndex((t) => t.id === theme.id);
    const next = [...themes.slice(0, at + 1), twin, ...themes.slice(at + 1)];
    store(next);
    setSaved({ id: twin.id, twinOf: theme.id });
  }

  /** The pair worn with Match system: the light one by day, the dark one
   *  when the device is dark. */
  function wearPair(a: OwnTheme, b: OwnTheme) {
    const [light, dark] = ownThemeMode(a) === "light" ? [a, b] : [b, a];
    storeThemeSetting({ kind: "auto", light: light.id, dark: dark.id });
    showPageTheme();
  }

  async function copy(theme: OwnTheme) {
    try {
      await navigator.clipboard.writeText(themeShareCode(theme));
      setCopied(theme.id);
      setTimeout(() => setCopied((c) => (c === theme.id ? null : c)), 2500);
    } catch {
      // No clipboard (an http page): nothing to say it was copied.
    }
  }

  const refs = ownThemeRefs(themes);
  const setting = parseThemeSetting(chosen, refs);
  const inUse = (id: string) => (setting ? themeSettingIds(setting).includes(id) : false);
  const savedTheme = saved ? themes.find((t) => t.id === saved.id) : null;
  const twinSource = saved?.twinOf ? themes.find((t) => t.id === saved.twinOf) : null;

  return (
    <div id="own-themes" className="grid scroll-mt-20 gap-3">
      <div>
        <p className="text-sm font-medium">Your own themes</p>
        <p className="text-xs text-muted-foreground">
          Make a theme from any colours, a book’s cover or a photo, with glass, a background, corners and faces if you
          like. Yours come first in the palette menu and work wherever a theme does: with your device’s light and
          dark, by the time of day, on one device, or for one part of the app.
        </p>
      </div>

      {themes.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2">
          {themes.map((t) => {
            const mode = ownThemeMode(t);
            return (
              <li key={t.id} className="flex items-center gap-2.5 rounded-lg border border-border bg-background/60 p-2">
                <ColourStrip colours={t} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{t.name}</p>
                  <p className="flex items-center gap-1 text-xs text-muted-foreground">
                    {mode === "light" ? <Sun className="size-3" aria-hidden /> : <Moon className="size-3" aria-hidden />}
                    {mode === "light" ? "Light" : "Dark"}
                    {inUse(t.id) && <span className="font-medium text-foreground"> · In use</span>}
                  </p>
                </div>
                {confirming === t.id ? (
                  <div className="flex gap-1">
                    <Button type="button" variant="destructive" size="xs" onClick={() => remove(t)}>
                      Delete
                    </Button>
                    <Button type="button" variant="ghost" size="xs" data-keep-theme={t.id} onClick={() => keep(t.id)}>
                      Keep
                    </Button>
                  </div>
                ) : (
                  <div className="flex items-center gap-0.5">
                    {!inUse(t.id) && (
                      <Button type="button" variant="outline" size="xs" onClick={() => chooseTheme(t.id, mode, refs)}>
                        Use
                      </Button>
                    )}
                    <Button type="button" variant="ghost" size="icon-xs" title="Change" aria-label={`Change ${t.name}`} onClick={() => setEditing(t)}>
                      <Pencil />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      title={copied === t.id ? "Copied" : "Copy a code to share it"}
                      aria-label={copied === t.id ? `Copied ${t.name}’s code` : `Copy a code to share ${t.name}`}
                      onClick={() => copy(t)}
                    >
                      {copied === t.id ? <Check /> : <Copy />}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      disabled={full}
                      title={`Make its ${mode === "light" ? "dark" : "light"} twin`}
                      aria-label={`Make ${t.name}’s ${mode === "light" ? "dark" : "light"} twin`}
                      onClick={() => makeTwin(t)}
                    >
                      {mode === "light" ? <Moon /> : <Sun />}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      title="Delete"
                      aria-label={`Delete ${t.name}`}
                      data-delete-theme={t.id}
                      className="text-muted-foreground"
                      onClick={() => askToDelete(t.id)}
                    >
                      <span aria-hidden className="text-base leading-none">×</span>
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {savedTheme && !editing && (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/60 px-2.5 py-2 text-xs">
          {twinSource ? (
            <>
              <span>
                Made {savedTheme.name}, {twinSource.name}’s {ownThemeMode(savedTheme)} twin.
              </span>
              <Button type="button" size="xs" variant="outline" onClick={() => wearPair(twinSource, savedTheme)}>
                <SunMoon />
                Wear both with Match system
              </Button>
            </>
          ) : (
            <>
              <span>Saved {savedTheme.name}.</span>
              {!full && (
                <Button type="button" size="xs" variant="outline" onClick={() => makeTwin(savedTheme)}>
                  {ownThemeMode(savedTheme) === "light" ? <Moon /> : <Sun />}
                  Make its {ownThemeMode(savedTheme) === "light" ? "dark" : "light"} twin
                </Button>
              )}
            </>
          )}
        </div>
      )}

      {editing ? (
        <ThemeStudio
          key={editing === "new" ? "new" : editing.id}
          initial={editing === "new" ? null : editing}
          readerWins={readerWins}
          onSave={save}
          onClose={() => setEditing(null)}
          onDelete={editing === "new" ? undefined : () => remove(editing)}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button ref={makeRef} type="button" variant="outline" size="sm" disabled={full} onClick={() => setEditing("new")}>
            <Plus />
            Make a theme
          </Button>
          {full && (
            <p className="text-xs text-muted-foreground">
              That’s {MAX_OWN_THEMES}, the most there can be. Delete one to make another.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
