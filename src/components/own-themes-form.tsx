"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { Check, Copy, Moon, Pencil, Plus, Sun, SunMoon } from "lucide-react";
import {
  MAX_OWN_THEMES,
  cleanThemeName,
  newOwnThemeId,
  ownThemeBlock,
  ownThemeMode,
  ownThemeRefs,
  ownThemeRefsAttribute,
  themeShareCode,
  twinColours,
  twinName,
  type OwnTheme,
} from "@/lib/own-themes";
import { DEFAULT_AUTO_THEMES, parseThemeSetting } from "@/lib/themes";
import { chooseTheme, chosenThemeValue, showPageTheme, storeThemeSetting } from "@/lib/theme-choice";
import { Button } from "@/components/ui/button";
import { ColourStrip, ThemeStudio } from "@/components/theme-studio";

/**
 * Themes saved this visit, in the page before the server draws them: their
 * blocks in a <style> of their own and their refs on <html>, so a theme can
 * be worn the moment it's saved. The server's own <style> takes over on the
 * next page (app/layout.tsx); the two say the same.
 */
function showOwnThemesNow(themes: OwnTheme[]) {
  let style = document.getElementById("own-themes-pending");
  if (!style) {
    style = document.createElement("style");
    style.id = "own-themes-pending";
    document.head.appendChild(style);
  }
  style.textContent = themes.map((t) => ownThemeBlock(t.id, t)).join("\n");
  const root = document.documentElement;
  if (themes.length > 0) root.setAttribute("data-own-themes", ownThemeRefsAttribute(themes));
  else root.removeAttribute("data-own-themes");
}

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
  accentWins,
  onChange,
}: {
  themes: OwnTheme[];
  /** The accent colour set in Look, which wins over a theme's own; null
   *  while themes show their own. */
  accentWins: string | null;
  onChange: (themes: OwnTheme[]) => void;
}) {
  const chosen = useSyncExternalStore(subscribe, chosenThemeValue, () => "");
  const [editing, setEditing] = useState<OwnTheme | "new" | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ id: string; twinOf?: string } | null>(null);
  const asked = useSearchParams().get("studio");

  // The palette menu's + opens the studio here.
  useEffect(() => {
    if (asked !== "new") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- opened once, from the address
    setEditing("new");
    const url = new URL(location.href);
    url.searchParams.delete("studio");
    history.replaceState(history.state, "", url);
  }, [asked]);

  const full = themes.length >= MAX_OWN_THEMES;

  function store(next: OwnTheme[]) {
    showOwnThemesNow(next);
    onChange(next);
  }

  function save(values: Omit<OwnTheme, "id">, use: boolean) {
    const current = editing && editing !== "new" ? editing : null;
    const theme: OwnTheme = { ...values, id: current?.id ?? newOwnThemeId(), name: cleanThemeName(values.name) };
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
    if (chosenThemeValue().split(":").includes(theme.id)) {
      const value = chosenThemeValue();
      if (value.startsWith("auto:")) {
        const [light, dark] = value.slice(5).split(":");
        storeThemeSetting({
          kind: "auto",
          light: light === theme.id ? DEFAULT_AUTO_THEMES.light : light,
          dark: dark === theme.id ? DEFAULT_AUTO_THEMES.dark : dark,
        });
      } else storeThemeSetting({ kind: "fixed", id: ownThemeMode(theme) === "dark" ? "dark" : "light" });
    }
    showPageTheme();
  }

  function makeTwin(theme: OwnTheme) {
    if (full) return;
    const mode = ownThemeMode(theme);
    const twin: OwnTheme = { ...twinColours(theme), id: newOwnThemeId(), name: twinName(theme.name, mode) };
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
  const inUse = (id: string) =>
    setting?.kind === "fixed" ? setting.id === id : setting?.kind === "auto" ? setting.light === id || setting.dark === id : false;
  const savedTheme = saved ? themes.find((t) => t.id === saved.id) : null;
  const twinSource = saved?.twinOf ? themes.find((t) => t.id === saved.twinOf) : null;

  return (
    <div id="own-themes" className="grid scroll-mt-20 gap-3">
      <div>
        <p className="text-sm font-medium">Your own themes</p>
        <p className="text-xs text-muted-foreground">
          Make a theme from four colours, a book’s cover or a photo. Yours come first in the palette menu and work
          wherever a theme does: with Match system, on one device, or for one part of the app.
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
                    <Button type="button" variant="ghost" size="xs" onClick={() => setConfirming(null)}>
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
                      className="text-muted-foreground"
                      onClick={() => setConfirming(t.id)}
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
          accentWins={accentWins}
          onSave={save}
          onClose={() => setEditing(null)}
          onDelete={editing === "new" ? undefined : () => remove(editing)}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" disabled={full} onClick={() => setEditing("new")}>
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
