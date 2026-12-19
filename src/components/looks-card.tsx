"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Check, ClipboardPaste, Copy, Shirt, Trash2 } from "lucide-react";
import { fontById, fontFamily, loadAllFontRules } from "@/lib/fonts";
import {
  LOOK_GALLERY,
  MAX_LOOKS,
  cleanLookName,
  lookHighlights,
  lookShareCode,
  newLookId,
  readLookShareCode,
  type GalleryLook,
  type LookPrefs,
  type SavedLook,
} from "@/lib/looks";
import {
  MAX_OWN_THEMES,
  newOwnThemeId,
  ownThemeRefs,
  parseOwnThemes,
  type OwnTheme,
} from "@/lib/own-themes";
import { cleanLookPrefs, lookOf, type Preferences } from "@/lib/preferences";
import { ownAccentShades } from "@/lib/own-look-style";
import { DARK_THEME_IDS, parseThemeSetting, serializeThemeSetting, themeSettingIds } from "@/lib/themes";
import { chosenThemeValue, showOwnThemesNow } from "@/lib/theme-choice";
import { isWorn, wearLook, type WornLook } from "@/lib/wear-look";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme-account", "data-theme-device", "data-own-themes"],
  });
  return () => observer.disconnect();
}

/** The face for a slot in a preview: the look's own, or what the theme
 *  has there. */
function face(id: string | undefined, fallback: string): string {
  const font = id ? fontById(id) : undefined;
  return font ? fontFamily(font) : fallback;
}

/** One side of a look's preview: the page in the theme, with a shelf of
 *  three covers and a card in the look's faces. */
function PreviewSide({ theme, prefs, dark }: { theme: string; prefs: Partial<LookPrefs>; dark: boolean }) {
  const accent =
    prefs.accent === "own"
      ? prefs.ownAccent
        ? ownAccentShades(prefs.ownAccent)[dark ? "dark" : "light"]
        : undefined
      : prefs.accent && !["theme", "season", "book"].includes(prefs.accent)
        ? `var(--accent-${prefs.accent})`
        : undefined;
  return (
    <div
      data-theme={theme}
      className={cn("relative h-full min-w-0 flex-1 overflow-hidden bg-background text-foreground", dark && "dark")}
      style={{
        backgroundImage: "var(--page-gradient, none)",
        backgroundSize: "cover",
        backgroundPosition: "center",
        ...(accent ? ({ "--primary": accent } as React.CSSProperties) : {}),
      }}
    >
      <div className="absolute inset-x-2 bottom-2 flex items-end gap-1.5">
        <div className="flex items-end gap-0.5">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="block rounded-[2px] shadow-sm"
              style={{
                width: 14,
                height: [38, 44, 34][i],
                background:
                  i === 1
                    ? "var(--primary)"
                    : `color-mix(in oklab, var(--primary) ${[45, 0, 25][i]}%, var(--${i === 0 ? "foreground" : "muted-foreground"}))`,
              }}
            />
          ))}
        </div>
        <div className="min-w-0 flex-1 rounded-md border border-border bg-card px-2 py-1.5 text-card-foreground shadow-sm">
          <p
            className="truncate text-[13px] leading-tight font-semibold"
            style={{ fontFamily: face(prefs.headingFont, "var(--heading-font, var(--font-geist))") }}
          >
            Piranesi
          </p>
          <p
            className="truncate text-[10px] text-muted-foreground"
            style={{ fontFamily: face(prefs.bodyFont, "var(--font-geist)") }}
          >
            Susanna Clarke
          </p>
          <span className="mt-1 block h-1 overflow-hidden rounded-full bg-muted">
            <span className="block h-full w-3/5 rounded-full bg-primary" />
          </span>
        </div>
      </div>
    </div>
  );
}

/** A look in small: its theme (both halves of a light and dark pair), a
 *  few covers and a card set in its faces. */
export function LookPreview({ theme, prefs, own }: { theme: string; prefs: Partial<LookPrefs>; own: OwnTheme[] }) {
  const refs = ownThemeRefs(own);
  const setting = parseThemeSetting(theme, refs);
  const isDark = (id: string) => DARK_THEME_IDS.includes(id) || refs.some((r) => r.id === id && r.mode === "dark");
  // A theme that changes by itself shows its first two.
  const sides = !setting ? [] : [...new Set(themeSettingIds(setting))].slice(0, 2);
  return (
    <div
      aria-hidden
      className="flex h-24 overflow-hidden rounded-t-lg border-b border-border"
      // What a theme without a picture or a face of its own would
      // otherwise take from the page's theme.
      style={{ "--page-gradient": "none", "--heading-font": "initial" } as React.CSSProperties}
    >
      {sides.length === 0 ? (
        <PreviewSide theme="" prefs={prefs} dark={false} />
      ) : (
        sides.map((id) => <PreviewSide key={id} theme={id} prefs={prefs} dark={isDark(id)} />)
      )}
    </div>
  );
}

/** A look as a tile: its preview, name, line and what stands out, and a
 *  button to wear it. */
function LookTile({
  name,
  blurb,
  theme,
  prefs,
  own,
  worn,
  onWear,
  children,
}: {
  name: string;
  blurb?: string;
  theme: string;
  prefs: Partial<LookPrefs>;
  own: OwnTheme[];
  worn: boolean;
  onWear: () => void;
  children?: React.ReactNode;
}) {
  const highlights = lookHighlights(prefs, 3);
  return (
    <li
      className={cn(
        "flex flex-col overflow-hidden rounded-lg border bg-card transition-[border-color,box-shadow]",
        worn ? "border-primary ring-1 ring-primary" : "border-border",
      )}
    >
      <LookPreview theme={theme} prefs={prefs} own={own} />
      <div className="flex flex-1 flex-col gap-1 p-2.5">
        <p className="flex items-center gap-1.5 text-sm font-medium">
          {name}
          {worn && <Check aria-hidden className="size-3.5 text-primary" />}
        </p>
        {blurb && <p className="text-xs leading-snug text-muted-foreground">{blurb}</p>}
        {highlights.length > 0 && (
          <p className="text-[11px] leading-snug text-muted-foreground first-letter:uppercase">{highlights.join(" · ")}</p>
        )}
        <div className="mt-auto flex items-center gap-1 pt-1.5">
          <Button
            type="button"
            size="xs"
            variant={worn ? "secondary" : "outline"}
            onClick={onWear}
            disabled={worn}
            aria-label={worn ? `Wearing ${name}` : `Wear ${name}`}
          >
            {worn ? "Wearing it" : "Wear it"}
          </Button>
          {children}
        </div>
      </div>
    </li>
  );
}

/**
 * Look > Looks: the whole look in one go. The reader's own looks, saved
 * from what they wear, with a code each to share; the gallery of looks
 * made to go together; and a box for a look someone shared.
 */
export function LooksCard({
  prefs,
  update,
}: {
  prefs: Preferences;
  update: (patch: Partial<Preferences>) => void;
}) {
  const theme = useSyncExternalStore(subscribe, chosenThemeValue, () => "");
  const [naming, setNaming] = useState<string | null>(null);
  const [pasting, setPasting] = useState(false);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const refs = useMemo(() => ownThemeRefs(prefs.ownThemes), [prefs.ownThemes]);

  // The faces the looks are set in, for their previews. A face's file
  // only comes once a preview shows it.
  useEffect(() => loadAllFontRules(), []);

  function wear(look: WornLook) {
    wearLook(look, { prefs, refs, save: update });
  }

  function saveCurrent() {
    const look: SavedLook = {
      id: newLookId(),
      name: cleanLookName(naming),
      theme: chosenThemeValue(),
      prefs: lookOf(prefs),
    };
    update({ looks: [...prefs.looks, look].slice(0, MAX_LOOKS) });
    setNaming(null);
  }

  function remove(id: string) {
    update({ looks: prefs.looks.filter((l) => l.id !== id) });
    setConfirming(null);
  }

  async function copy(look: SavedLook) {
    // The reader's own themes the look wears go along, so it can be worn
    // elsewhere.
    const setting = parseThemeSetting(look.theme, ownThemeRefs(prefs.ownThemes));
    const ids = setting ? themeSettingIds(setting) : [];
    const ownThemes = prefs.ownThemes.filter((t) => ids.includes(t.id));
    try {
      await navigator.clipboard.writeText(
        lookShareCode({ name: look.name, theme: look.theme, prefs: look.prefs, ownThemes }),
      );
      setCopied(look.id);
      setTimeout(() => setCopied((c) => (c === look.id ? null : c)), 2500);
    } catch {
      // No clipboard (an http page).
    }
  }

  /** A pasted look: its own themes join the reader's (or an identical one
   *  they have is used), then the look is saved and worn. */
  function readCode() {
    const shared = readLookShareCode(code);
    if (!shared) {
      setCodeError("That isn’t a MyReads look code.");
      return;
    }
    let ownThemes = prefs.ownThemes;
    let themeValue = shared.theme;
    for (const t of parseOwnThemes(shared.ownThemes)) {
      const same = ownThemes.find(
        (o) => o.page === t.page && o.card === t.card && o.text === t.text && o.accent === t.accent,
      );
      if (same) {
        themeValue = themeValue.split(t.id).join(same.id);
      } else if (ownThemes.length < MAX_OWN_THEMES) {
        const id = newOwnThemeId();
        ownThemes = [...ownThemes, { ...t, id }];
        themeValue = themeValue.split(t.id).join(id);
      }
    }
    const setting = parseThemeSetting(themeValue, ownThemeRefs(ownThemes));
    const look: SavedLook = {
      id: newLookId(),
      name: shared.name,
      theme: setting ? serializeThemeSetting(setting) : "",
      prefs: cleanLookPrefs(shared.prefs),
    };
    if (prefs.looks.length >= MAX_LOOKS) {
      setCodeError(`You have ${MAX_LOOKS} looks, the most there can be. Delete one first.`);
      return;
    }
    const patch: Partial<Preferences> = { looks: [...prefs.looks, look] };
    if (ownThemes !== prefs.ownThemes) {
      patch.ownThemes = ownThemes;
      showOwnThemesNow(ownThemes);
    }
    update(patch);
    setPasting(false);
    setCode("");
    setCodeError(null);
    wearLook(look, { prefs: { ...prefs, ...patch }, refs: ownThemeRefs(ownThemes), save: update });
  }

  const wornLook = (look: { theme: string; prefs: Partial<LookPrefs> }) => isWorn(look, prefs, theme);
  const full = prefs.looks.length >= MAX_LOOKS;

  return (
    <Card id="looks" className="scroll-mt-20">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Shirt className="size-4 text-primary" aria-hidden />
          Looks
        </CardTitle>
        <CardDescription>
          Your whole look in one go: theme, colours, covers and text. Wear one made to go together, or save what you
          wear now to come back to. Undo puts back what you wore before.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <section className="grid gap-2" aria-labelledby="your-looks">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id="your-looks" className="text-sm font-medium">
              Your looks
            </h3>
            <div className="ml-auto flex flex-wrap gap-1.5">
              {naming === null && (
                <Button type="button" size="sm" variant="outline" disabled={full} onClick={() => setNaming("")}>
                  Save what I’m wearing
                </Button>
              )}
              <Button type="button" size="sm" variant="ghost" aria-expanded={pasting} onClick={() => setPasting((v) => !v)}>
                <ClipboardPaste />
                Paste a look
              </Button>
            </div>
          </div>
          {naming !== null && (
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                saveCurrent();
              }}
            >
              <Input
                autoFocus
                aria-label="Name for this look"
                placeholder="Name it: Sunday mornings"
                maxLength={40}
                value={naming}
                onChange={(e) => setNaming(e.target.value)}
                className="h-8 max-w-64"
              />
              <Button type="submit" size="sm">
                Save
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setNaming(null)}>
                Cancel
              </Button>
            </form>
          )}
          {pasting && (
            <div className="grid gap-1.5">
              <div className="flex gap-2">
                <Input
                  aria-label="A look’s code"
                  placeholder="MYREADS-LOOK-1:…"
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value);
                    setCodeError(null);
                  }}
                  className="h-8 font-mono text-xs"
                  aria-invalid={!!codeError || undefined}
                />
                <Button type="button" size="sm" onClick={readCode} disabled={!code.trim()}>
                  Wear it
                </Button>
              </div>
              {codeError && <p className="text-xs text-destructive-strong">{codeError}</p>}
            </div>
          )}
          {prefs.looks.length > 0 ? (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {prefs.looks.map((look) => (
                <LookTile
                  key={look.id}
                  name={look.name}
                  theme={look.theme}
                  prefs={look.prefs}
                  own={prefs.ownThemes}
                  worn={wornLook(look)}
                  onWear={() => wear(look)}
                >
                  {confirming === look.id ? (
                    <>
                      <Button type="button" size="xs" variant="destructive" className="ml-auto" onClick={() => remove(look.id)}>
                        Delete
                      </Button>
                      <Button type="button" size="xs" variant="ghost" onClick={() => setConfirming(null)}>
                        Keep
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        className="ml-auto"
                        title={copied === look.id ? "Copied" : "Copy a code to share it"}
                        aria-label={copied === look.id ? `Copied ${look.name}’s code` : `Copy a code to share ${look.name}`}
                        onClick={() => copy(look)}
                      >
                        {copied === look.id ? <Check /> : <Copy />}
                      </Button>
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        title="Delete"
                        aria-label={`Delete ${look.name}`}
                        onClick={() => setConfirming(look.id)}
                      >
                        <Trash2 />
                      </Button>
                    </>
                  )}
                </LookTile>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">
              None yet. Set things up as you like them, then save the look to wear it again whenever you want.
            </p>
          )}
        </section>

        <section className="grid gap-2" aria-labelledby="look-gallery">
          <h3 id="look-gallery" className="text-sm font-medium">
            Made to go together
          </h3>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {LOOK_GALLERY.map((look: GalleryLook) => (
              <LookTile
                key={look.id}
                name={look.name}
                blurb={look.blurb}
                theme={look.theme}
                prefs={look.prefs}
                own={prefs.ownThemes}
                worn={wornLook(look)}
                onWear={() => wear(look)}
              />
            ))}
          </ul>
        </section>
      </CardContent>
    </Card>
  );
}
