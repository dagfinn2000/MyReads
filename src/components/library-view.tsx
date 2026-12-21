"use client";

import { memo, useCallback, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookFormat, BookOwnership, ReadingStatus } from "@/lib/enums";
import { Check, Dices, SquareCheckBig, X } from "lucide-react";
import { bulkDeleteBooks, bulkUpdateBooks } from "@/lib/actions/bulk";
import { noteBookOpened } from "@/lib/library-return";
import { restoreDeletedBooks } from "@/lib/actions/recently-deleted";
import { pickRandomBook } from "@/lib/actions/pick";
import { STAGGERED_CARDS, cascadeSteps } from "@/lib/card-cascade";
import { useCoverColours } from "@/lib/cover-colours";
import { isClosingBook } from "@/lib/cover-flight";
import { useGlide } from "@/lib/glide";
import { FORMAT_LABELS, OWNERSHIP_LABELS, formatNumber } from "@/lib/display";
import { orderByIds } from "@/lib/library-order";
import { cn } from "@/lib/utils";
import type { CardPrefs } from "@/components/book-card";
import { CardDetailsDialog } from "@/components/card-details-dialog";
import { compactSize, type LibraryDisplay } from "@/lib/library-view";
import { pickButtonTitle, tabStatus } from "@/lib/pick";
import { usePreferences } from "@/components/preferences-provider";
import { useSound } from "@/components/sounds";
import { StatusSelectItems } from "@/components/status-badge";
import {
  BookCard,
  BookCoverTile,
  BookOnShelf,
  BookRow,
  type BookCardBook,
} from "@/components/book-card";
import { BookSpine, spineColourOf } from "@/components/book-spine";
import { MoodIcon } from "@/components/mood-icon";
import { allMoods, offeredMoods, type Mood } from "@/lib/moods";
import { COMMON_LANGUAGES } from "@/lib/languages";
import { saved } from "@/lib/save-failure";
import type { ShelfLook } from "@/lib/shelf-look";
import { ShelfMark, shelfLookProps } from "@/components/shelf-mark";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export interface LibraryGroup {
  /** Unique among the sections ("tag:fantasy", "year:2026"). */
  key: string;
  title: string;
  books: BookCardBook[];
  /** The section's real size, which may exceed what's rendered. */
  total: number;
  /** Shown instead of the count: "5 books · 3 read · next #4". */
  detail?: string;
  /** A warning after it: "#3 missing". */
  note?: string;
  /** Where the title links: a series' card on the Series page, or an
   *  author's on the Authors page. */
  href?: string;
  /** A mood section's icon and tint. */
  mood?: Pick<Mood, "icon" | "color">;
}

/** How many more cards each "Show more" asks the server for. */
const PAGE_STEP = 200;

/** Columns per breakpoint for each cover size (the View menu). */
const GRID_COLUMNS: Record<LibraryDisplay["cardSize"], string> = {
  tiny: "grid-cols-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10",
  small: "grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8",
  medium: "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5",
  large: "grid-cols-1 min-[420px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4",
  huge: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
};

/** Space between cards, by cover size and density (the View menu). A
 *  bookshelf has none across, so its ledges join up; its slots pad the
 *  covers apart instead (globals.css). */
const GRID_GAPS: Record<LibraryDisplay["density"], Record<LibraryDisplay["cardSize"], string>> = {
  snug: { tiny: "gap-1", small: "gap-1.5", medium: "gap-2", large: "gap-2.5", huge: "gap-3" },
  cosy: { tiny: "gap-1.5 sm:gap-2", small: "gap-2 sm:gap-3", medium: "gap-3 sm:gap-4", large: "gap-4", huge: "gap-5" },
  roomy: { tiny: "gap-3", small: "gap-3 sm:gap-4", medium: "gap-4 sm:gap-6", large: "gap-6", huge: "gap-8" },
};

/** Space between list rows. */
const LIST_GAPS: Record<LibraryDisplay["density"], string> = { snug: "gap-1", cosy: "gap-2", roomy: "gap-3" };

/** The spine sizes there are: the two ends stand in for the ones beyond. */
function spineSize(size: LibraryDisplay["cardSize"]): string {
  return size === "tiny" ? "small" : size === "huge" ? "large" : size;
}

/** A card's key for the order cards rise in (lib/card-cascade.ts): the
 *  book, and its section when grouped, where a book can show twice. */
function cardKey(bookId: string, section?: string): string {
  return section === undefined ? bookId : `${section}\n${bookId}`;
}

/** Every card's key in reading order, section by section. */
function cardKeys(books: BookCardBook[], groups: LibraryGroup[] | null): string[] {
  return groups
    ? groups.flatMap((g) => g.books.map((b) => cardKey(b.id, g.key)))
    : books.map((b) => cardKey(b.id));
}

/** Comma-separated tags as typed, cleaned the way tags are stored. */
function splitTags(text: string): string[] {
  return text
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * The library grid with bulk-edit support. Normally the cards are plain
 * links; toggling select mode overlays each card with a checkbox hitbox and
 * shows a floating action bar (status, shelf, format, ownership, tags to
 * add or remove, or delete) that applies to every selected book in one
 * server action. Once every card on screen is picked, "Select all N books
 * that match" widens the selection to every book the filters match, which
 * the server finds again from the same URL parameters.
 *
 * Renders only the slice the server sent. "Show more" and "Pick for me" both
 * go back to the server rather than working from a full in-memory library.
 */
export function LibraryView({
  books,
  groups,
  limit,
  maxLimit,
  hasMore = false,
  totalCount,
  searchParams,
  shelves,
  shelfLooks,
  display,
  shelfScope,
  empty,
}: {
  /** Only the books being rendered — the server sorts everything and slices.
   *  Grouped: every book in the shown sections, once each. */
  books: BookCardBook[];
  /** Pre-grouped sections (a group-by view) or null for the flat grid. */
  groups: LibraryGroup[] | null;
  /** How many entries the server rendered (the URL's limit). A grouped view
   *  can show a book in more than one section, so it can differ from
   *  books.length. */
  limit?: number;
  /** The most the server will render, however high the URL's limit. */
  maxLimit: number;
  /** Sections were cut short, even if every book already shows in one. */
  hasMore?: boolean;
  /** How many books match the current filters, rendered or not. */
  totalCount: number;
  /** Current URL params, so "Show more" can raise the limit in place. */
  searchParams: Record<string, string>;
  shelves: { id: string; name: string }[];
  /** Grouped by shelf: the emoji and colour of each shelf that has a look,
   *  by id, for its section's heading. */
  shelfLooks?: Record<string, ShelfLook>;
  /** Cover size, grid or list, and which details cards show. */
  display: LibraryDisplay;
  /** The status tab or shelf on screen (lib/shelf-views.ts), whose own
   *  view the card details change when it keeps one. */
  shelfScope?: string;
  /** What to show when no book matches. */
  empty: React.ReactNode;
}) {
  const router = useRouter();
  const prefs = usePreferences();
  const sound = useSound();
  // Back from a book's X: the cards are already in place as the cover flies
  // home, rather than rising in again (lib/cover-flight.ts).
  const [returning] = useState(isClosingBook);
  // Each card's step as the cards rise in. Worked out again only when the
  // server sends another set of books, from the last steps, so the cards it
  // brings rise in turn from the top and the ones already showing stay put.
  const cardSource = groups ?? books;
  const [cascade, setCascade] = useState(() => ({
    source: cardSource,
    steps: cascadeSteps(cardKeys(books, groups)),
  }));
  let steps = cascade.steps;
  if (cascade.source !== cardSource) {
    steps = cascadeSteps(cardKeys(books, groups), cascade.steps);
    setCascade({ source: cardSource, steps });
  }
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [status, setStatus] = useState("keep");
  const [shelfId, setShelfId] = useState("keep");
  const [moodChange, setMoodChange] = useState("keep");
  const [format, setFormat] = useState("keep");
  const [ownership, setOwnership] = useState("keep");
  const [tags, setTags] = useState("");
  const [removeTags, setRemoveTags] = useState("");
  const [language, setLanguage] = useState("");
  // The filters (as matchKey below) for which "every book that matches" was
  // chosen. Any other filters on screen and it no longer applies.
  const [matchingFor, setMatchingFor] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, startDelete] = useTransition();
  // The books the last delete moved to Recently deleted, for its Undo.
  const [undoIds, setUndoIds] = useState<string[] | null>(null);
  const [undoing, startUndo] = useTransition();
  const cancelDeleteRef = useRef<HTMLButtonElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const messageRef = useRef<HTMLSpanElement>(null);
  const [pending, startTransition] = useTransition();
  // Why the last pick opened nothing, for the view it was made in, so it
  // clears itself when the tab or filters change.
  const [pickNote, setPickNote] = useState<{
    key: string;
    reason: "none" | "settings" | "error";
  } | null>(null);
  const viewKey = new URLSearchParams(searchParams).toString();

  // --- Bulk selection ---
  // Only books on screen count as picked. The selection outlives a change
  // of filters (this component stays mounted), and acting on books no
  // longer shown, Delete above all, is never what anyone means.
  const shownIds = new Set((groups ? groups.flatMap((g) => g.books) : books).map((b) => b.id));
  const picked = [...selected].filter((id) => shownIds.has(id));
  const matchKey = (() => {
    const params = new URLSearchParams(searchParams);
    params.delete("limit");
    return params.toString();
  })();
  const allMatching = matchingFor === matchKey;
  const selCount = allMatching ? totalCount : picked.length;
  const canSelectMatching =
    !allMatching && picked.length === shownIds.size && totalCount > shownIds.size;
  const booksLabel = (n: number) => `${formatNumber(n, prefs)} book${n === 1 ? "" : "s"}`;
  const target = () =>
    allMatching ? { matching: searchParams } : { bookIds: picked };

  // The same function every render, so the cards (LibraryCell) can skip
  // redrawing.
  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setMatchingFor(null);
    setMessage(null);
  }, [setSelected, setMatchingFor, setMessage]);

  function clearSelection() {
    setSelected(new Set());
    setMatchingFor(null);
  }

  function exitSelectMode() {
    setSelectMode(false);
    clearSelection();
    setStatus("keep");
    setShelfId("keep");
    setMoodChange("keep");
    setFormat("keep");
    setOwnership("keep");
    setTags("");
    setRemoveTags("");
    setLanguage("");
    setMessage(null);
  }

  /** Random pick from the current tab and filters, narrowed by the Pick for
   *  me switches; the All tab prefers Want to Read (actions/pick.ts).
   *
   *  Runs on the server: the page no longer ships the whole library, so
   *  picking from `books` would silently narrow the shuffle to the loaded
   *  slice instead of everything matching the filters. */
  function pickForMe() {
    const key = viewKey;
    setPickNote(null);
    startTransition(async () => {
      try {
        const res = await pickRandomBook(searchParams);
        if ("id" in res) {
          // Opened from the library like a clicked book, so its page has
          // the X (and Esc) back to this spot (lib/library-return.ts).
          noteBookOpened(res.id, null);
          router.push(`/books/${res.id}`);
        }
        else setPickNote({ key, reason: res.reason });
      } catch {
        setPickNote({ key, reason: "error" });
      }
    });
  }
  const shownPickNote = pickNote?.key === viewKey ? pickNote.reason : null;

  function apply() {
    setUndoIds(null);
    const addTags = splitTags(tags);
    const dropTags = splitTags(removeTags);
    // The shelf select's values are "add:<id>" and "remove:<id>".
    const [shelfAction, shelfTarget] = shelfId.split(":");
    // The mood select's likewise: "add:cosy", "remove:cosy".
    const [moodAction, moodTarget] = moodChange.split(":");
    if (
      status === "keep" &&
      shelfId === "keep" &&
      moodChange === "keep" &&
      format === "keep" &&
      ownership === "keep" &&
      addTags.length === 0 &&
      dropTags.length === 0 &&
      !language.trim()
    ) {
      setMessage("Pick a change first.");
      return;
    }
    startTransition(async () => {
      const res = await saved(bulkUpdateBooks({
        ...target(),
        // A status of the reader's own comes as "READING:k3f9".
        status: status === "keep" ? undefined : (status.split(":")[0] as ReadingStatus),
        statusKey: status === "keep" ? undefined : status.split(":")[1],
        format: format === "keep" ? undefined : (format as BookFormat),
        ownership: ownership === "keep" ? undefined : (ownership as BookOwnership),
        addShelfId: shelfAction === "add" ? shelfTarget : undefined,
        removeShelfId: shelfAction === "remove" ? shelfTarget : undefined,
        addMood: moodAction === "add" ? moodTarget : undefined,
        removeMood: moodAction === "remove" ? moodTarget : undefined,
        addTags: addTags.length ? addTags : undefined,
        removeTags: dropTags.length ? dropTags : undefined,
        language: language.trim() || undefined,
      }));
      if (res.error) {
        setMessage(res.error);
      } else {
        setMessage(`Updated ${booksLabel(res.count ?? 0)}.`);
        if (status.split(":")[0] === ReadingStatus.READ && res.count) sound("finished");
        else if (shelfAction === "add" && shelfTarget && res.count) sound("shelved");
        clearSelection();
        // Apply is disabled with nothing selected; focus goes to how it went
        // rather than falling to the page. The action's reply brings the
        // library drawn again (it revalidates /books), so no refresh here:
        // that drew it all a second time.
        messageRef.current?.focus();
      }
    });
  }

  function deleteSelected() {
    startDelete(async () => {
      const res = await saved(bulkDeleteBooks({
        ...target(),
        // The count the dialog named: if the matches have changed since,
        // the server refuses rather than delete a different set.
        expectedCount: allMatching ? totalCount : undefined,
      }));
      setDeleteOpen(false);
      if (res.error) {
        setMessage(res.error);
      } else {
        setMessage(`Deleted ${booksLabel(res.count ?? 0)}.`);
        setUndoIds(res.ids ?? null);
        clearSelection();
      }
    });
  }

  const hiddenCount = totalCount - books.length;
  const shownLimit = limit ?? books.length;
  /** Past the server's cap a bigger limit would bring nothing more. */
  const atCap = shownLimit >= maxLimit;

  /** Raise ?limit= and let the server send the next slice. View state lives
   *  in the URL throughout this app, so "Show more" is shareable and survives
   *  a reload like every other part of the view. */
  function showMore() {
    const next = new URLSearchParams(searchParams);
    next.set("limit", String(Math.min(shownLimit + PAGE_STEP, maxLimit)));
    router.push(`/books?${next}`, { scroll: false });
  }

  const list = display.layout === "list";
  const style = list ? null : display.cardStyle;
  const spines = style === "spines";
  // Spines take their colour from the covers, read in the browser and kept
  // there (lib/cover-colours.ts).
  const coverColours = useCoverColours(
    spines ? books.flatMap((b) => (b.coverUrl ? [b.coverUrl] : [])) : [],
  );
  // Sorted, filtered or searched, the books that stay glide to their new
  // places (lib/glide.ts); a change of view (size, list, style) doesn't.
  const glideRef = useRef<HTMLDivElement>(null);
  useGlide(glideRef, cardSource, `${display.layout}:${display.cardStyle}:${display.cardSize}`);
  const renderGrid = (items: BookCardBook[], section?: string) => (
    // no-lift: cards stay put on hover while picking, so the selection ring
    // keeps lining up with the card.
    <div
      className={cn(
        spines ? "spine-shelf" : "grid",
        list && LIST_GAPS[display.density],
        !list && !spines && GRID_COLUMNS[display.cardSize],
        style === "shelf"
          ? "bookshelf gap-y-6"
          : !list && !spines && GRID_GAPS[display.density][display.cardSize],
        selectMode && "no-lift",
      )}
      data-size={spines ? spineSize(display.cardSize) : undefined}
    >
      {items.map((book) => (
        <LibraryCell
          key={book.id}
          glideKey={cardKey(book.id, section)}
          book={book}
          step={steps.get(cardKey(book.id, section)) ?? 0}
          returning={returning}
          display={display}
          formatPrefs={prefs}
          colour={spines ? spineColourOf(book, coverColours) : undefined}
          selectMode={selectMode}
          selected={selected.has(book.id)}
          onToggle={toggle}
        />
      ))}
    </div>
  );

  // While selecting, an empty view keeps the bar, so a change that emptied
  // it (a delete, or a status moving every book off this tab) shows how it
  // went; otherwise there's nothing here to count or pick.
  // "Choose what cards show" (the View menu), with a few books to show
  // the cards on.
  const detailsDialog = (
    <CardDetailsDialog
      display={display}
      samples={(groups ? groups.flatMap((g) => g.books) : books).slice(0, 4)}
      ratings={prefs.ratingStyle !== "off"}
      fields={prefs.customFields}
      prefs={prefs}
      scope={shelfScope}
    />
  );

  if (totalCount === 0 && !selectMode) {
    return (
      <>
        {empty}
        {detailsDialog}
      </>
    );
  }

  return (
    // While selecting, room at the bottom so the action bar never covers
    // the last books. data-library-view tells a closing book page that the
    // library itself is back, not its loading skeleton (lib/cover-flight.ts).
    <div ref={glideRef} className={cn("grid gap-4", selectMode && "pb-80 sm:pb-48")} data-library-view="">
      {detailsDialog}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground tabular-nums">
          {totalCount} book{totalCount === 1 ? "" : "s"}
          {hiddenCount > 0 ? ` · showing ${books.length}` : ""}
        </p>
        {!selectMode ? (
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={pickForMe}
              disabled={books.length === 0}
              title={pickButtonTitle(tabStatus(searchParams.shelf), prefs)}
            >
              <Dices data-slot="icon" />
              Pick for me
            </Button>
            <Button variant="outline" size="sm" onClick={() => setSelectMode(true)}>
              <SquareCheckBig data-slot="icon" />
              Select
            </Button>
          </div>
        ) : (
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSelected(new Set(shownIds));
                setMatchingFor(null);
              }}
              title="Selects the books currently shown"
            >
              Select all
            </Button>
            <Button variant="ghost" size="sm" onClick={exitSelectMode}>
              <X data-slot="icon" />
              Done
            </Button>
          </div>
        )}
      </div>

      {/* Why Pick for me opened nothing. Always mounted so screen readers
          hear it; visually hidden (and out of the grid) while empty. */}
      <p
        role="status"
        className={cn("text-sm text-muted-foreground", !shownPickNote && "sr-only")}
      >
        {shownPickNote === "none" && "No books match these filters."}
        {shownPickNote === "settings" && (
          <>
            Nothing here fits your Pick for me settings.{" "}
            <Link href="/account#pick-for-me" className="underline underline-offset-2">
              Change them
            </Link>
          </>
        )}
        {shownPickNote === "error" && "Couldn’t pick a book. Try again."}
      </p>

      {totalCount === 0 ? (
        empty
      ) : groups ? (
        // grid-cols-1 (minmax(0,1fr)) caps the tracks at the page's width:
        // a bare `grid` let a group's name with a long word in it (a German
        // series, say) push the whole library past the edge.
        <div className="grid grid-cols-1 gap-6">
          {groups.map((g) => {
            // A shelf's section: its emoji before the name, the rule under
            // it in its colour.
            const look = g.key.startsWith("shelf:") ? shelfLooks?.[g.key.slice(6)] : undefined;
            const tinted = shelfLookProps(look?.colour);
            return (
              <section key={g.key} className="grid grid-cols-1 gap-3">
                <h2
                  className={cn(
                    "flex flex-wrap items-baseline gap-x-2 border-b pb-1 font-heading text-lg font-medium",
                    tinted.style && "shelf-look shelf-rule border-b-2",
                  )}
                  style={tinted.style}
                >
                  {g.href ? (
                    // No prefetching: see BookLink.
                    <Link
                      href={g.href}
                      prefetch={false}
                      className="min-w-0 wrap-anywhere hover:underline"
                      title={`${g.title} on the ${g.key.startsWith("author:") ? "Authors" : "Series"} page`}
                    >
                      {g.title}
                    </Link>
                  ) : (
                    <span className="min-w-0 wrap-anywhere">
                      {g.mood && <MoodIcon mood={g.mood} className="mr-1.5 inline size-[1em] align-[-0.125em]" />}
                      {look && <ShelfMark look={look} dot={false} className="mr-1.5" />}
                      {g.title}
                    </span>
                  )}
                  <span className="text-sm font-normal text-muted-foreground tabular-nums">
                    {/* The group's real size, even when only part of it is
                        rendered — the heading describes the shelf, not the
                        slice. */}
                    {g.detail ?? g.total}
                  </span>
                  {g.note && (
                    <span className="text-sm font-normal text-amber-700 dark:text-amber-300">
                      {g.note}
                    </span>
                  )}
                </h2>
                {renderGrid(g.books, g.key)}
              </section>
            );
          })}
        </div>
      ) : (
        renderGrid(books)
      )}

      {(hiddenCount > 0 || hasMore) &&
        (atCap ? (
          <p className="text-center text-sm text-muted-foreground">
            That’s as many as the library shows at once. Search or filter to
            find the rest.
          </p>
        ) : (
          <div className="flex justify-center">
            <Button variant="outline" onClick={showMore}>
              {/* Counts books, never repeats: grouped by tag, a book can be
                  cut from one section while it shows in another. */}
              {hiddenCount > 0 ? `Show more (${hiddenCount} not shown)` : "Show more"}
            </Button>
          </div>
        ))}

      {selectMode && (
        <div className="bulk-bar fixed bottom-4 left-1/2 z-50 grid max-h-[min(70dvh,34rem)] w-[min(64rem,calc(100vw-2rem))] -translate-x-1/2 gap-2 overflow-y-auto rounded-xl border bg-card p-3 shadow-lg">
          {/* Rows: the count (and "all that match"), the changes in two
              columns on phones and four from sm up, then Apply, Delete and
              how it went. The bar scrolls if a short screen can't fit it. */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="font-medium tabular-nums">
              {formatNumber(selCount, prefs)} selected
            </span>
            {allMatching ? (
              <>
                <span className="text-muted-foreground">
                  All {booksLabel(totalCount)} that match are selected.
                </span>
                <Button variant="link" size="sm" className="h-auto p-0" onClick={clearSelection}>
                  Clear selection
                </Button>
              </>
            ) : canSelectMatching ? (
              <Button
                variant="link"
                size="sm"
                className="h-auto p-0"
                onClick={() => setMatchingFor(matchKey)}
              >
                Select all {booksLabel(totalCount)} that match
              </Button>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger aria-label="Status" className="w-full min-w-0">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="keep">Status: don’t change</SelectItem>
                <StatusSelectItems />
              </SelectContent>
            </Select>
            {shelves.length > 0 && (
              <Select value={shelfId} onValueChange={setShelfId}>
                <SelectTrigger aria-label="Shelf" className="w-full min-w-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="keep">Shelf: don’t change</SelectItem>
                  {/* Hidden shelves too: hiding is only about the chip row. */}
                  {orderByIds(shelves, prefs.shelfOrder).map((s) => (
                    <SelectItem key={s.id} value={`add:${s.id}`}>
                      Add to “{s.name}”
                    </SelectItem>
                  ))}
                  {orderByIds(shelves, prefs.shelfOrder).map((s) => (
                    <SelectItem key={`remove-${s.id}`} value={`remove:${s.id}`}>
                      Remove from “{s.name}”
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Select value={format} onValueChange={setFormat}>
              <SelectTrigger aria-label="Format" className="w-full min-w-0">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="keep">Format: don’t change</SelectItem>
                {Object.values(BookFormat).map((f) => (
                  <SelectItem key={f} value={f}>
                    {FORMAT_LABELS[f]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={ownership} onValueChange={setOwnership}>
              <SelectTrigger aria-label="Ownership" className="w-full min-w-0">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="keep">Ownership: don’t change</SelectItem>
                {Object.values(BookOwnership).map((o) => (
                  <SelectItem key={o} value={o}>
                    {OWNERSHIP_LABELS[o]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {/* The mood, the tags and the language share a row from sm up,
                so the four menus above stay one row. */}
            <div className="col-span-2 grid grid-cols-1 gap-2 sm:col-span-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_minmax(0,3fr)_minmax(0,2fr)]">
              <Select value={moodChange} onValueChange={setMoodChange}>
                <SelectTrigger aria-label="Mood" className="w-full min-w-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="keep">Mood: don’t change</SelectItem>
                  {offeredMoods(prefs).map((m) => (
                    <SelectItem key={m.key} value={`add:${m.key}`}>
                      <MoodIcon mood={m} className="size-4" />
                      Add “{m.name}”
                    </SelectItem>
                  ))}
                  {allMoods(prefs).map((m) => (
                    <SelectItem key={`remove-${m.key}`} value={`remove:${m.key}`}>
                      <MoodIcon mood={m} className="size-4" />
                      Take off “{m.name}”
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="Add tags, comma separated"
                aria-label="Add tags, comma separated"
              />
              <Input
                value={removeTags}
                onChange={(e) => setRemoveTags(e.target.value)}
                placeholder="Remove tags, comma separated"
                aria-label="Remove tags, comma separated"
              />
              <Input
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                list="bulk-languages"
                autoComplete="off"
                maxLength={60}
                placeholder="Set language"
                aria-label="Set the language they’re read in"
              />
              <datalist id="bulk-languages">
                {COMMON_LANGUAGES.map((l) => (
                  <option key={l} value={l} />
                ))}
              </datalist>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              onClick={apply}
              disabled={pending || deleting || selCount === 0}
              className="flex-1 sm:flex-initial"
            >
              {pending ? "Applying…" : "Apply"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="text-destructive hover:text-destructive"
              onClick={() => setDeleteOpen(true)}
              disabled={pending || deleting || selCount === 0}
            >
              Delete…
            </Button>
            <span
              ref={messageRef}
              tabIndex={-1}
              role="status"
              className="basis-full text-sm text-muted-foreground outline-none sm:basis-auto"
            >
              {message}
            </span>
            {undoIds && undoIds.length > 0 && (
              <Button
                size="sm"
                variant="ghost"
                disabled={undoing}
                onClick={() =>
                  startUndo(async () => {
                    const res = await saved(restoreDeletedBooks(undoIds));
                    // A failed try keeps Undo, to try again.
                    if (!res.error || res.count) setUndoIds(null);
                    setMessage(
                      res.count ? `Put back ${booksLabel(res.count)}.` : (res.error ?? "Nothing to put back."),
                    );
                    messageRef.current?.focus();
                  })
                }
              >
                {undoing ? "Putting back…" : "Undo"}
              </Button>
            )}
          </div>
        </div>
      )}

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent
          // Start on Cancel, not the backup link: Enter shouldn't delete.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            cancelDeleteRef.current?.focus();
          }}
          // After a delete nothing is selected and the Delete button that
          // opened this is disabled, so focus goes to how it went instead
          // of falling to the page.
          onCloseAutoFocus={(e) => {
            if (selCount > 0) return;
            e.preventDefault();
            messageRef.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>Delete {booksLabel(selCount)}?</DialogTitle>
            <DialogDescription>
              They leave your library with their reading history, notes,
              quotes and loans, and wait in{" "}
              <Link href="/books/deleted">Recently deleted</Link> for 30 days in case
              you want them back.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button ref={cancelDeleteRef} variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button variant="destructive" disabled={deleting} onClick={deleteSelected}>
              {deleting ? "Deleting…" : `Delete ${booksLabel(selCount)}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** The fields of the View menu a card is drawn from. */
const CARD_DISPLAY = [
  "layout",
  "cardStyle",
  "cardSize",
  "showRating",
  "showStatus",
  "showSeries",
  "showOwnership",
  "rowDate",
  "showPageCount",
  "density",
  "showAuthor",
  "showPublished",
  "showFormat",
  "showMoods",
  "showTags",
] as const satisfies readonly (keyof LibraryDisplay)[];

/** The same display for a card: the fields above, and the same own fields. */
function sameDisplay(a: LibraryDisplay, b: LibraryDisplay): boolean {
  return CARD_DISPLAY.every((k) => a[k] === b[k]) && a.showFields.join() === b.showFields.join();
}

function sameValue(a: unknown, b: unknown): boolean {
  return (
    Object.is(a, b) ||
    (a instanceof Date && b instanceof Date && a.getTime() === b.getTime()) ||
    (Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((v, i) => Object.is(v, b[i])))
  );
}

/** Same book, field by field: each visit to the server (a filter, a sort,
 *  Show more) sends every book as a new object, mostly unchanged. */
function sameBook(a: BookCardBook, b: BookCardBook): boolean {
  if (a === b) return true;
  const keys = Object.keys(a) as (keyof BookCardBook)[];
  return (
    keys.length === Object.keys(b).length && keys.every((k) => sameValue(a[k], b[k]))
  );
}

interface CellProps {
  /** Its own key among the cards, for gliding (lib/glide.ts). */
  glideKey: string;
  book: BookCardBook;
  /** Its turn as the cards rise in (lib/card-cascade.ts). */
  step: number;
  /** Back from a book's page: no rising in. */
  returning: boolean;
  display: LibraryDisplay;
  formatPrefs: CardPrefs;
  /** A spine's colour, in the Spines view. */
  colour: string | undefined;
  selectMode: boolean;
  selected: boolean;
  onToggle: (id: string) => void;
}

/**
 * One book in the library, with its checkbox while picking books. Drawn
 * again only when something it shows has changed: picking a book redraws
 * that card alone, typing a tag in the bar redraws none, and a sort or a
 * filter redraws only the books that are new to the page. Before, each
 * redrew all 200 cards, the better part of a second a tap on a slow phone.
 * Starting to pick redraws each card's frame and checkbox, not the card.
 */
const LibraryCell = memo(
  function LibraryCell({
    glideKey,
    book,
    step,
    returning,
    display,
    formatPrefs,
    colour,
    selectMode,
    selected,
    onToggle,
  }: CellProps) {
    const list = display.layout === "list";
    const style = list ? null : display.cardStyle;
    const spines = style === "spines";
    return (
      <div
        className={cn(
          spines ? "spine-slot" : "relative rounded-lg",
          !returning && "card-in",
          // The ones after the cascade (globals.css, "Page and library
          // motion").
          !returning && step >= STAGGERED_CARDS && "card-in-rest",
          // Skipped while off screen (globals.css, "Card styles").
          list ? "card-skip card-skip-row" : !spines && style !== "shelf" && "card-skip",
          style === "shelf" && "shelf-slot",
          selectMode && selected && !spines && "ring-2 ring-primary",
        )}
        data-selected={spines && selectMode && selected ? "" : undefined}
        data-glide={glideKey}
        // On the bookshelf the book glides along its board, which stays.
        data-glide-inner={style === "shelf" ? "" : undefined}
        style={{ "--i": step } as React.CSSProperties}
      >
        <LibraryCard book={book} display={display} formatPrefs={formatPrefs} colour={colour} />
        {selectMode && (
          <button
            type="button"
            onClick={() => onToggle(book.id)}
            aria-pressed={selected}
            aria-label={`Select ${book.title}`}
            className="absolute inset-0 z-10 rounded-lg"
          >
            <span
              className={cn(
                "absolute flex items-center justify-center rounded-md border bg-background/90 shadow-sm",
                // Above a spine, in the head room of its shelf.
                spines ? "left-1/2 top-0 size-5 -translate-x-1/2" : "left-2 top-2 size-6",
                selected && "border-primary bg-primary text-primary-foreground",
              )}
            >
              {selected && <Check className="size-4" />}
            </span>
          </button>
        )}
      </div>
    );
  },
  (a, b) =>
    a.glideKey === b.glideKey &&
    sameBook(a.book, b.book) &&
    a.step === b.step &&
    a.returning === b.returning &&
    sameDisplay(a.display, b.display) &&
    a.formatPrefs === b.formatPrefs &&
    a.colour === b.colour &&
    a.selectMode === b.selectMode &&
    a.selected === b.selected &&
    a.onToggle === b.onToggle,
);

/** The card itself, in the layout and style the View menu sets. */
const LibraryCard = memo(
  function LibraryCard({
    book,
    display,
    formatPrefs,
    colour,
  }: Pick<CellProps, "book" | "display" | "formatPrefs" | "colour">) {
    if (display.layout === "list") {
      return <BookRow book={book} details={display} formatPrefs={formatPrefs} />;
    }
    const compact = compactSize(display.cardSize);
    switch (display.cardStyle) {
      case "spines":
        return <BookSpine book={book} colour={colour!} />;
      case "shelf":
        return <BookOnShelf book={book} />;
      case "covers":
        return <BookCoverTile book={book} compact={compact} />;
      default:
        return <BookCard book={book} details={display} compact={compact} formatPrefs={formatPrefs} />;
    }
  },
  (a, b) =>
    sameBook(a.book, b.book) &&
    sameDisplay(a.display, b.display) &&
    a.formatPrefs === b.formatPrefs &&
    a.colour === b.colour,
);
