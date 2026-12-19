"use client";

import { useEffect, useId, useLayoutEffect, useState, useTransition } from "react";
import { setShelfOwnView, setShelfTheme } from "@/lib/actions/library-view";
import type { LibraryView } from "@/lib/library-view";
import { saving } from "@/lib/save-failure";
import { applyTheme, pageThemeChange } from "@/lib/themes";
import { ThemeSettingField } from "@/components/part-themes-form";
import { VIEW_MENU_TRIGGER } from "@/components/card-details-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/** Opens the shelf's look dialog (the View menu's item). */
export const SHELF_VIEW_EVENT = "myreads:shelf-view";

/** The status tab or shelf on screen, as the library page knows it. */
export type ShelfOnScreen = {
  /** Its key (lib/shelf-views.ts); "" on All. */
  scope: string;
  /** What the reader calls it: "Read", "Book club". */
  name: string;
  /** It keeps a view of its own. */
  own: boolean;
  /** The theme it wears, if any. */
  theme?: string;
};

/** The shelves' themes on <html>, and the theme the page should show now. */
function putShelfThemes(scope: string, themes: Record<string, string>) {
  const root = document.documentElement;
  if (scope) root.setAttribute("data-shelf", scope);
  else root.removeAttribute("data-shelf");
  if (Object.keys(themes).length > 0) root.setAttribute("data-shelf-themes", JSON.stringify(themes));
  else root.removeAttribute("data-shelf-themes");
  const next = pageThemeChange(root.getAttribute("data-section") ?? "");
  if (next) applyTheme(next);
}

/**
 * Keeps <html> on the shelf on screen, so the library wears that shelf's
 * theme (lib/themes.ts pageThemeSetting) after a move between shelves,
 * which loads no page and so runs no pre-paint script. Leaving the
 * library takes it off; ThemeSync then puts on the next page's theme.
 */
export function ShelfThemeSync({ scope, themes }: { scope: string; themes: Record<string, string> }) {
  const json = JSON.stringify(themes);
  // Before paint, so a shelf never shows a frame in the last one's theme.
  useLayoutEffect(() => {
    putShelfThemes(scope, JSON.parse(json) as Record<string, string>);
  }, [scope, json]);
  useLayoutEffect(
    () => () => {
      document.documentElement.removeAttribute("data-shelf");
    },
    [],
  );
  return null;
}

/**
 * "<Shelf>’s own look", from the View menu on a status tab or shelf: a
 * view of its own (the View menu and the sort then change this shelf
 * alone) and a theme it wears while it's on screen. Each change is saved
 * at once; a theme shows at once too.
 */
export function ShelfViewDialog({
  shelf,
  themes,
  current,
}: {
  shelf: ShelfOnScreen;
  /** Every shelf's theme, by key. */
  themes: Record<string, string>;
  /** The view on screen, which a new view of the shelf's own starts as. */
  current: Partial<Record<keyof LibraryView, unknown>>;
}) {
  const [open, setOpen] = useState(false);
  const [own, setOwn] = useState(shelf.own);
  const [theme, setTheme] = useState(shelf.theme);
  const [, startTransition] = useTransition();
  const ownId = useId();

  // Opened again, or another shelf: what's saved.
  const [seen, setSeen] = useState(shelf);
  if (!open && seen !== shelf) {
    setSeen(shelf);
    setOwn(shelf.own);
    setTheme(shelf.theme);
  }

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(SHELF_VIEW_EVENT, show);
    return () => window.removeEventListener(SHELF_VIEW_EVENT, show);
  }, []);

  function changeOwn(on: boolean) {
    setOwn(on);
    startTransition(async () => {
      await saving(setShelfOwnView(shelf.scope, on, current));
    });
  }

  function changeTheme(setting: string | null) {
    setTheme(setting ?? undefined);
    const next = { ...themes };
    if (setting) next[shelf.scope] = setting;
    else delete next[shelf.scope];
    putShelfThemes(shelf.scope, next);
    startTransition(async () => {
      await saving(setShelfTheme(shelf.scope, setting));
    });
  }

  if (!shelf.scope) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        className="sm:max-w-md"
        onCloseAutoFocus={(e) => {
          const trigger = document.querySelector<HTMLElement>(VIEW_MENU_TRIGGER);
          if (trigger) {
            e.preventDefault();
            trigger.focus();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>{shelf.name}’s own look</DialogTitle>
          <DialogDescription>
            Only for {shelf.name}. The rest of the library stays as it is.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-5">
          <div className="flex items-start gap-2.5">
            <input
              id={ownId}
              type="checkbox"
              checked={own}
              onChange={(e) => changeOwn(e.target.checked)}
              aria-describedby={`${ownId}-hint`}
              className="mt-0.5 size-4 shrink-0 accent-primary"
            />
            <div className="grid gap-0.5">
              <label htmlFor={ownId} className="text-sm font-medium">
                A view of its own
              </label>
              <p id={`${ownId}-hint`} className="text-xs text-muted-foreground">
                {own
                  ? `Layout, cover size, what cards show, sort and grouping change for ${shelf.name} alone.`
                  : `Layout, cover size, what cards show, sort and grouping, kept for ${shelf.name} alone. It starts as the library looks now.`}
              </p>
            </div>
          </div>

          <ThemeSettingField
            label="Theme"
            hint={`Worn while ${shelf.name} is on screen.`}
            value={theme}
            onChange={changeTheme}
            sameLabel="Same as the library"
            subject={shelf.name}
            stacked
          />
        </div>

        <div className="flex justify-end">
          <Button type="button" onClick={() => setOpen(false)}>
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
