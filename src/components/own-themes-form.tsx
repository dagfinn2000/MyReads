"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { Download, FileUp, Moon, Pencil, Plus, Sun, SunMoon } from "lucide-react";
import {
  MAX_OWN_THEMES,
  cleanThemeLook,
  cleanThemeName,
  newOwnThemeId,
  ownThemeMode,
  ownThemeRefs,
  twinName,
  twinTheme,
  type OwnTheme,
  type OwnThemeLook,
} from "@/lib/own-themes";
import { ADD_THEME_PARAM, type SharedTheme } from "@/lib/theme-sharing";
import { parseThemeSetting, repairThemeSetting, themeSettingIds } from "@/lib/themes";
import { chooseTheme, chosenThemeValue, showOwnThemesNow, showPageTheme, storeThemeSetting } from "@/lib/theme-choice";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ColourStrip, ThemeStudio, type ReaderWins } from "@/components/theme-studio";
import { ThemeImport, ThemeShareMenu, saveThemesFile } from "@/components/theme-import";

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
 * each to wear, change, share (a code, a link or a file), give a twin for
 * the other mode, or delete; the studio itself, opened here or from the
 * palette menu's + (which comes here with ?studio=new); and adding themes
 * someone shared, from codes, links and files (a link comes here with
 * ?add-theme=<code>), or saving them all to a file.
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
  /** What a new theme in the studio starts from: one someone shared. */
  const [startFrom, setStartFrom] = useState<SharedTheme | null>(null);
  /** Add from a code or file, open: with the code a link brought, and
   *  files dropped on this section. */
  const [importing, setImporting] = useState<{ start: string; dropped: File[] | null; key: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const makeRef = useRef<HTMLButtonElement>(null);
  const [saved, setSaved] = useState<{ id: string; twinOf?: string } | { added: string[] } | null>(null);
  const params = useSearchParams();
  const asked = params.get("studio");
  const linked = params.get(ADD_THEME_PARAM);

  // The palette menu's + opens the studio here; a theme's link opens
  // Add from a code or file with its code.
  useEffect(() => {
    if (asked !== "new" && !linked) return;
    if (linked) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- opened once, from the address
      setImporting({ start: linked, dropped: null, key: Date.now() });
    } else {
      setStartFrom(null);
      setEditing("new");
    }
    // Taken off the address, so a reload doesn't open it again. A moment
    // later: on the first load this runs before Next's router has taken
    // over history.replaceState, and a change it didn't see would be put
    // back the next time it drew the page (after a save, say).
    const timer = setTimeout(() => {
      const url = new URL(location.href);
      url.searchParams.delete("studio");
      url.searchParams.delete(ADD_THEME_PARAM);
      history.replaceState(null, "", url);
    }, 0);
    return () => clearTimeout(timer);
  }, [asked, linked]);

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

  function openImport(dropped: File[] | null = null) {
    setSaved(null);
    setImporting((was) => ({ start: was?.start ?? "", dropped, key: Date.now() }));
  }

  function added(next: OwnTheme[], fresh: OwnTheme[]) {
    store(next);
    setImporting(null);
    setSaved({ added: fresh.map((t) => t.id) });
  }

  const refs = ownThemeRefs(themes);
  const setting = parseThemeSetting(chosen, refs);
  const inUse = (id: string) => (setting ? themeSettingIds(setting).includes(id) : false);
  const savedTheme = saved && "id" in saved ? themes.find((t) => t.id === saved.id) : null;
  const twinSource = saved && "twinOf" in saved && saved.twinOf ? themes.find((t) => t.id === saved.twinOf) : null;
  const addedThemes = saved && "added" in saved ? themes.filter((t) => saved.added.includes(t.id)) : [];

  return (
    <div
      id="own-themes"
      className={cn("grid scroll-mt-20 grid-cols-1 gap-3 rounded-xl transition-shadow", dragging && "ring-2 ring-primary ring-offset-4 ring-offset-background")}
      // Theme files dropped anywhere here open Add from a code or file.
      onDragOver={(e) => {
        if (editing || importing || ![...e.dataTransfer.types].includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        if (editing || importing || !e.dataTransfer.files.length) return;
        e.preventDefault();
        setDragging(false);
        openImport([...e.dataTransfer.files]);
      }}
    >
      <div>
        <p className="text-sm font-medium">Your own themes</p>
        <p className="text-xs text-muted-foreground">
          Make a theme from any colours, a book’s cover or a photo, with glass, a background, corners and faces if you
          like. Yours come first in the palette menu and work wherever a theme does: with your device’s light and
          dark, by the time of day, on one device, or for one part of the app.
        </p>
      </div>

      {themes.length > 0 && (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {themes.map((t) => {
            const mode = ownThemeMode(t);
            return (
              // Wraps its buttons under the name where they don't fit beside
              // it (big text on a phone).
              <li key={t.id} className="flex flex-wrap items-center gap-2.5 rounded-lg border border-border bg-background/60 p-2">
                <ColourStrip colours={t} />
                <div className="min-w-0 flex-1 basis-10">
                  <p className="truncate text-sm font-medium">{t.name}</p>
                  <p className="flex items-center gap-1 text-xs text-muted-foreground">
                    {mode === "light" ? <Sun className="size-3" aria-hidden /> : <Moon className="size-3" aria-hidden />}
                    {mode === "light" ? "Light" : "Dark"}
                    {inUse(t.id) && <span className="font-medium text-foreground"> · In use</span>}
                  </p>
                </div>
                {confirming === t.id ? (
                  <div className="ml-auto flex gap-1">
                    <Button type="button" variant="destructive" size="xs" onClick={() => remove(t)}>
                      Delete
                    </Button>
                    <Button type="button" variant="ghost" size="xs" data-keep-theme={t.id} onClick={() => keep(t.id)}>
                      Keep
                    </Button>
                  </div>
                ) : (
                  <div className="ml-auto flex items-center gap-0.5">
                    {!inUse(t.id) && (
                      <Button type="button" variant="outline" size="xs" onClick={() => chooseTheme(t.id, mode, refs)}>
                        Use
                      </Button>
                    )}
                    <Button type="button" variant="ghost" size="icon-xs" title="Change" aria-label={`Change ${t.name}`} onClick={() => setEditing(t)}>
                      <Pencil />
                    </Button>
                    <ThemeShareMenu theme={t} />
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

      {addedThemes.length > 0 && !editing && !importing && (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/60 px-2.5 py-2 text-xs">
          <span>
            {addedThemes.length === 1
              ? `Added ${addedThemes[0].name}. It’s in the palette menu under Your own.`
              : `Added ${addedThemes.length} themes. They’re in the palette menu under Your own.`}
          </span>
          {addedThemes.length === 1 && !inUse(addedThemes[0].id) && (
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => chooseTheme(addedThemes[0].id, ownThemeMode(addedThemes[0]), refs)}
            >
              Use it
            </Button>
          )}
        </div>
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

      {editing && (
        <ThemeStudio
          key={editing === "new" ? "new" : editing.id}
          initial={editing === "new" ? null : editing}
          start={editing === "new" ? startFrom : null}
          readerWins={readerWins}
          onSave={save}
          onClose={() => setEditing(null)}
          onDelete={editing === "new" ? undefined : () => remove(editing)}
        />
      )}

      {/* Kept while the studio changes one of its themes first, so the
          rest are still there after. */}
      {importing && (
        <div hidden={!!editing} className="grid">
          <ThemeImport
            key={importing.key}
            themes={themes}
            start={importing.start}
            dropped={importing.dropped}
            onAdd={added}
            onChangeFirst={(theme) => {
              setStartFrom(theme);
              setEditing("new");
            }}
            onClose={() => setImporting(null)}
          />
        </div>
      )}

      {!editing && !importing && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            ref={makeRef}
            type="button"
            variant="outline"
            size="sm"
            disabled={full}
            onClick={() => {
              setStartFrom(null);
              setEditing("new");
            }}
          >
            <Plus />
            Make a theme
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={full} onClick={() => openImport()}>
            <FileUp />
            Add from a code or file
          </Button>
          {themes.length > 1 && (
            <Button type="button" variant="ghost" size="sm" onClick={() => saveThemesFile(themes)}>
              <Download />
              Save all to a file
            </Button>
          )}
          {full && (
            <p className="text-xs text-muted-foreground">
              That’s {MAX_OWN_THEMES}, the most there can be. Delete one to make or add another.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
