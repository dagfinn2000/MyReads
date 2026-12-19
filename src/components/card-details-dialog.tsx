"use client";

import { useEffect, useId, useState, useTransition } from "react";
import { saveLibraryView } from "@/lib/actions/library-view";
import type { BookField } from "@/lib/book-fields";
import {
  CARD_SIZES,
  DENSITIES,
  MAX_CARD_FIELDS,
  compactSize,
  type LibraryDisplay,
} from "@/lib/library-view";
import { saving } from "@/lib/save-failure";
import { cn } from "@/lib/utils";
import { BookCard, BookRow, type BookCardBook, type CardPrefs } from "@/components/book-card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/** Sent on window by the View menu to open the dialog (LibraryView holds
 *  it, with the books for its preview). */
export const CARD_DETAILS_EVENT = "myreads:card-details";

/** The View menu's trigger, where the focus goes back to after. */
export const VIEW_MENU_TRIGGER = "[data-view-menu-trigger]";

export const SIZE_LABELS: Record<LibraryDisplay["cardSize"], string> = {
  tiny: "Tiny",
  small: "Small",
  medium: "Medium",
  large: "Large",
  huge: "Huge",
};

export const DENSITY_LABELS: Record<LibraryDisplay["density"], string> = {
  snug: "Snug",
  cosy: "Cosy",
  roomy: "Roomy",
};

type Toggle = "showAuthor" | "showSeries" | "showPublished" | "showFormat" | "showPageCount" | "showRating" | "showStatus" | "showOwnership" | "showMoods" | "showTags";

const BOOK_TOGGLES: { key: Toggle; label: string }[] = [
  { key: "showAuthor", label: "Author" },
  { key: "showSeries", label: "Series" },
  { key: "showPublished", label: "Year published" },
  { key: "showPageCount", label: "Page count" },
  { key: "showFormat", label: "Ebook or audiobook" },
];

const READING_TOGGLES: { key: Toggle; label: string }[] = [
  { key: "showRating", label: "Rating" },
  { key: "showStatus", label: "Reading status" },
  { key: "showOwnership", label: "Wishlist, borrowed or given away" },
  { key: "showMoods", label: "Moods" },
  { key: "showTags", label: "Genres and tags" },
];

/**
 * "Choose what cards show", from the library's View menu: every detail a
 * card or list row can carry under its title, the cover size and how close
 * the books sit, with three of the books on screen drawn the new way as
 * each box is ticked. Each change is saved at once, and the library behind
 * draws itself again.
 */
export function CardDetailsDialog({
  display,
  samples,
  ratings,
  fields,
  prefs,
  scope,
}: {
  display: LibraryDisplay;
  /** A few of the books on screen, for the preview. */
  samples: BookCardBook[];
  ratings: boolean;
  /** The reader's own book fields (Preferences). */
  fields: readonly BookField[];
  prefs: CardPrefs;
  /** The status tab or shelf on screen, saved to when it keeps its own view. */
  scope?: string;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(display);
  const [, startTransition] = useTransition();
  const baseId = useId();

  // Opened again, or changed elsewhere while closed: what's saved.
  const [seen, setSeen] = useState(display);
  if (!open && seen !== display) {
    setSeen(display);
    setDraft(display);
  }

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(CARD_DETAILS_EVENT, show);
    return () => window.removeEventListener(CARD_DETAILS_EVENT, show);
  }, []);

  function change(patch: Partial<LibraryDisplay>) {
    setDraft((d) => ({ ...d, ...patch }));
    startTransition(async () => {
      await saving(saveLibraryView(patch, scope || undefined));
    });
  }

  const list = draft.layout === "list";
  const plain = !list && draft.cardStyle !== "cards";
  const compact = compactSize(draft.cardSize);
  const fieldsFull = draft.showFields.length >= MAX_CARD_FIELDS;

  const checkbox = (key: Toggle, label: string) => (
    <label key={key} className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        checked={draft[key]}
        onChange={(e) => change({ [key]: e.target.checked })}
        className="size-4 shrink-0 accent-primary"
      />
      {label}
    </label>
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        className="max-h-[min(92dvh,48rem)] overflow-y-auto sm:max-w-3xl"
        onOpenAutoFocus={(e) => {
          // The size in use, not the first size, so the ring doesn't
          // look like the choice.
          const chosen = (e.target as HTMLElement | null)?.querySelector<HTMLElement>(
            "input[type=radio]:checked",
          );
          if (chosen) {
            e.preventDefault();
            chosen.focus();
          }
        }}
        onCloseAutoFocus={(e) => {
          const trigger = document.querySelector<HTMLElement>(VIEW_MENU_TRIGGER);
          if (trigger) {
            e.preventDefault();
            trigger.focus();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>Choose what cards show</DialogTitle>
          <DialogDescription>
            Tick what you want under each book. The library changes as you go.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,4fr)]">
          {/* The preview: a few books from the shelf on screen. It stays in
              sight while the boxes beside (or, on a phone, below) it scroll. */}
          <div className="sticky -top-4 z-10 -mx-4 bg-popover px-4 py-2 md:top-0 md:mx-0 md:self-start md:p-0">
            <div className="card-details-preview grid content-start gap-3 overflow-y-auto overscroll-contain rounded-xl bg-muted/50 p-3 max-md:max-h-[38dvh]" aria-label="Preview" role="group">
              {samples.length === 0 ? (
                <p className="text-sm text-muted-foreground">Add a book to see a card here.</p>
              ) : plain ? (
                <div className="grid gap-2 text-sm text-muted-foreground">
                  <p>
                    {draft.cardStyle === "covers" ? "Covers only" : draft.cardStyle === "shelf" ? "Bookshelf" : "Spines"}{" "}
                    shows the books without their details.
                  </p>
                  <Button type="button" size="sm" variant="outline" className="justify-self-start" onClick={() => change({ cardStyle: "cards" })}>
                    Show cards instead
                  </Button>
                </div>
              ) : list ? (
                <div className="grid gap-2">
                  {samples.map((b) => (
                    <div key={b.id} className="pointer-events-none" inert>
                      <BookRow book={b} details={draft} formatPrefs={prefs} />
                    </div>
                  ))}
                </div>
              ) : (
                <div className={cn("grid gap-3", compact ? "grid-cols-4" : "grid-cols-3")}>
                  {samples.slice(0, compact ? 4 : 3).map((b) => (
                    <div key={b.id} className="pointer-events-none min-w-0" inert>
                      <BookCard book={b} details={draft} compact={compact} formatPrefs={prefs} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid content-start gap-5">
            <fieldset className="grid gap-2">
              <legend className="mb-1.5 text-sm font-medium">Cover size</legend>
              <Segmented
                name={`${baseId}-size`}
                value={draft.cardSize}
                options={CARD_SIZES.map((v) => ({ value: v, label: SIZE_LABELS[v] }))}
                onChange={(v) => change({ cardSize: v })}
              />
            </fieldset>
            <fieldset className="grid gap-2">
              <legend className="mb-1.5 text-sm font-medium">Density</legend>
              <Segmented
                name={`${baseId}-density`}
                value={draft.density}
                options={DENSITIES.map((v) => ({ value: v, label: DENSITY_LABELS[v] }))}
                onChange={(v) => change({ density: v })}
              />
            </fieldset>
            <fieldset className="grid gap-1.5">
              <legend className="mb-1.5 text-sm font-medium">The book</legend>
              {BOOK_TOGGLES.map((t) => checkbox(t.key, t.label))}
            </fieldset>
            <fieldset className="grid gap-1.5">
              <legend className="mb-1.5 text-sm font-medium">Your reading</legend>
              {READING_TOGGLES.filter((t) => ratings || t.key !== "showRating").map((t) => checkbox(t.key, t.label))}
            </fieldset>
            <fieldset className="grid gap-2">
              <legend className="mb-1.5 text-sm font-medium">Date</legend>
              <Segmented
                name={`${baseId}-date`}
                value={draft.rowDate}
                options={[
                  { value: "none", label: "None" },
                  { value: "added", label: "Added" },
                  { value: "finished", label: "Finished" },
                ]}
                onChange={(v) => change({ rowDate: v })}
              />
            </fieldset>
            {fields.length > 0 && (
              <fieldset className="grid gap-1.5">
                <legend className="mb-1.5 text-sm font-medium">Your fields</legend>
                {fields.map((f) => {
                  const on = draft.showFields.includes(f.id);
                  return (
                    <label key={f.id} className={cn("flex items-center gap-2 text-sm", !on && fieldsFull && "text-muted-foreground")}>
                      <input
                        type="checkbox"
                        checked={on}
                        disabled={!on && fieldsFull}
                        onChange={(e) =>
                          change({
                            // In the order Preferences lists them.
                            showFields: fields
                              .map((x) => x.id)
                              .filter((id) => (id === f.id ? e.target.checked : draft.showFields.includes(id))),
                          })
                        }
                        className="size-4 shrink-0 accent-primary"
                      />
                      {f.name}
                    </label>
                  );
                })}
                {fieldsFull && (
                  <p className="text-xs text-muted-foreground">Up to {MAX_CARD_FIELDS} fit on a card.</p>
                )}
              </fieldset>
            )}
          </div>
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

/** A row of choices, one of which is on: radio buttons drawn as a
 *  segmented control. */
function Segmented<T extends string>({
  name,
  value,
  options,
  onChange,
}: {
  name: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1 rounded-lg border bg-muted/40 p-1">
      {options.map((o) => (
        <label
          key={o.value}
          className={cn(
            "relative flex min-w-0 flex-1 cursor-pointer items-center justify-center rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
            value === o.value && "bg-background text-foreground shadow-sm",
          )}
        >
          <input
            type="radio"
            name={name}
            value={o.value}
            checked={value === o.value}
            onChange={() => onChange(o.value)}
            className="sr-only"
          />
          {o.label}
        </label>
      ))}
    </div>
  );
}
