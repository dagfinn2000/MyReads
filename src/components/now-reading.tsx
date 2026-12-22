"use client";

import { Suspense, memo, useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { CloudUpload, Hourglass } from "lucide-react";
import { undoMoveFromReading } from "@/lib/actions/progress";
import { dayKey } from "@/lib/dates";
import { LOG_HASH } from "@/lib/shortcuts";
import { lastReadText } from "@/lib/on-this-day";
import { pendingPage, removeFromOutbox, type OutboxItem, type SentResult } from "@/lib/outbox";
import { nowReadingPaceText, pagesPerDay } from "@/lib/pace";
import { finishByLine, finishByState } from "@/lib/finish-by";
import { BookOwnership } from "@/lib/enums";
import { currentPassEntries } from "@/lib/progress";
import { progressFigure, unitFor } from "@/lib/progress-units";
import { speedText } from "@/lib/reading-time";
import type { UndoMove } from "@/lib/reading-log";
import { usePreferences } from "@/components/preferences-provider";
import { BookCover } from "@/components/book-card";
import { BookLink } from "@/components/book-link";
import { FinishByNote } from "@/components/finish-by-note";
import { SENT_EVENT, useOffline, usePendingItems } from "@/components/offline-provider";
import { RecentEntries, type LogBook } from "@/components/progress-log";
import { StopReasonChips } from "@/components/stop-reason-chips";
import { QuickLog, type MovedResult, type QuickLogBook } from "@/components/quick-log";
import { giveBackTime } from "@/components/reading-timer";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { fineText } from "@/lib/fine-type";
import { saved } from "@/lib/save-failure";
import { RollingNumber } from "@/components/rolling-number";

/** The book logged last, or started last when none has been logged. */
export function bookReadLast(books: readonly Pick<NowReadingBook, "id" | "progress" | "dateStarted">[]): string | null {
  let best: { id: string; at: number } | null = null;
  for (const book of books) {
    const last = book.progress.at(-1)?.date ?? book.dateStarted;
    const at = last ? new Date(last).getTime() : 0;
    if (!best || at > best.at) best = { id: book.id, at };
  }
  return best?.id ?? null;
}

export interface NowReadingBook extends QuickLogBook, LogBook {
  authors: string[];
  coverUrl: string | null;
  /** The day to finish it by (lib/finish-by.ts), and whether it's a
   *  borrowed copy, whose day reads as its due date. */
  finishBy: Date | null;
  ownership: BookOwnership;
  progress: { id: string; page: number; date: Date; minutes: number | null }[];
}

interface Moved {
  bookId: string;
  message: string;
  undo: UndoMove;
}

/**
 * The rows of the Now reading page, one per book being read, with the
 * quick-log row, Finished and Stopped.
 *
 * Rows keep the order the page first had for this visit: logging a page
 * makes a book the most recent, but moving it to the top under the
 * reader's finger (and losing their focus) would be worse. A book moved to
 * Read or Did Not Finish leaves the page's list, so its row stays here in
 * place as a line with Undo until the visit ends.
 *
 * Finished or Stopped without a connection is saved on the device
 * (lib/outbox.ts): the row becomes a line saying so, whose Undo takes it
 * back before it's sent. Once it's sent, the line is the usual one, with
 * the server's Undo.
 */
export function NowReading({
  books,
  empty,
}: {
  books: NowReadingBook[];
  /** Shown when nothing is being read (and nothing was just moved). */
  empty: React.ReactNode;
}) {
  const [order] = useState(() => books.map((b) => b.id));
  const [moved, setMoved] = useState<Map<string, Moved>>(() => new Map());
  // Opened to log pages (the home-screen shortcut, or p elsewhere: the
  // address ends #log, which a saved copy serves offline too): straight
  // into the box of the book read last. Read once, as the page arrives.
  const [focusId, setFocusId] = useState<string | null>(() =>
    typeof window !== "undefined" && window.location.hash === LOG_HASH ? bookReadLast(books) : null,
  );
  useEffect(() => {
    if (window.location.hash !== LOG_HASH) return;
    // Done with: a reload shouldn't jump to the box again.
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  }, []);
  // The same function every time, so the rows can skip redrawing.
  const handleMoved = useCallback(
    (id: string, result: MovedResult) =>
      setMoved((m) => new Map(m).set(id, { bookId: id, message: result.message, undo: result.undo })),
    [],
  );
  // Rows say "Yesterday" and "Last read 3 days ago": they draw again when
  // the day turns, even if nothing else has changed.
  const today = dayKey(new Date(), usePreferences().timeZone);
  const offline = useOffline();
  const queuedMoves = new Map(
    (offline?.items ?? []).filter((i) => i.kind === "move" && !i.error).map((i) => [i.bookId, i]),
  );
  const sentMoves = new Set((offline?.held ?? []).filter((i) => i.kind === "move").map((i) => i.bookId));

  // A Finished or Stopped saved offline has gone: offer the server's Undo.
  useEffect(() => {
    const onSent = (e: Event) => {
      const { written, results } = (e as CustomEvent<{ written: OutboxItem[]; results: SentResult[] }>).detail;
      for (const item of written) {
        const result = results.find((r) => r.id === item.id);
        if (item.kind !== "move" || !result?.ok || !result.undo) continue;
        const undo = result.undo;
        setMoved((m) => new Map(m).set(item.bookId, { bookId: item.bookId, message: result.message, undo }));
      }
    };
    window.addEventListener(SENT_EVENT, onSent);
    return () => window.removeEventListener(SENT_EVENT, onSent);
  }, []);

  const byId = new Map(books.map((b) => [b.id, b]));
  // Books started since the page loaded (another tab, say) go first.
  const ids = [...books.map((b) => b.id).filter((id) => !order.includes(id)), ...order].filter(
    (id) => byId.has(id) || moved.has(id),
  );
  if (ids.length === 0) return <>{empty}</>;

  // A book in the page's list always shows as a row, so whichever lands
  // first, the move's result or the refreshed list, nothing flickers: the
  // row stays until the list drops the book, and comes back as soon as an
  // undo returns it.
  //
  // Each row is a Suspense boundary of its own, though nothing in it
  // waits: React then wakes the rows one by one in short tasks, the row
  // tapped first, instead of all of them in one that a slow phone took two
  // seconds over while every tap waited. Rows out of sight are skipped
  // until they come near the screen (card-skip, globals.css).
  return (
    <ul className="grid grid-cols-1 gap-3">
      {ids.map((id) => {
        const queued = queuedMoves.get(id);
        if (queued) {
          return (
            <li key={id}>
              <QueuedMoveRow item={queued} onUndone={() => setFocusId(id)} />
            </li>
          );
        }
        // Just sent: the line with Undo, while the list still has the book.
        const book = sentMoves.has(id) && moved.has(id) ? undefined : byId.get(id);
        if (book) {
          return (
            <li key={id} className="card-skip card-skip-tall">
              <Suspense fallback={null}>
                <NowReadingRow
                  book={book}
                  today={today}
                  autoFocus={focusId === id}
                  onMoved={handleMoved}
                />
              </Suspense>
            </li>
          );
        }
        return (
          <li key={id}>
            <MovedRow moved={moved.get(id)!} onUndone={() => setFocusId(id)} />
          </li>
        );
      })}
    </ul>
  );
}

/** Equal as data: the same values, dates and lists, however new the
 *  objects. */
function sameData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a instanceof Date || b instanceof Date) {
    return a instanceof Date && b instanceof Date && a.getTime() === b.getTime();
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => sameData(v, b[i]));
  }
  if (a && b && typeof a === "object" && typeof b === "object") {
    const keys = Object.keys(a);
    return (
      keys.length === Object.keys(b).length &&
      keys.every((k) => sameData((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
    );
  }
  return false;
}

function sameRow(
  a: { book: NowReadingBook; today: string; autoFocus: boolean; onMoved: unknown },
  b: { book: NowReadingBook; today: string; autoFocus: boolean; onMoved: unknown },
): boolean {
  return (
    a.today === b.today &&
    a.autoFocus === b.autoFocus &&
    a.onMoved === b.onMoved &&
    sameData(a.book, b.book)
  );
}

/**
 * One book being read. A save (a page logged, a book finished or put
 * back) sends the whole page again, every book as a new object, and only
 * the book it touched has anything new to show: the others, compared as
 * data, aren't drawn again. With forty books on the go that was every row
 * for each page logged.
 */
const NowReadingRow = memo(function NowReadingRow({
  book,
  autoFocus,
  onMoved,
}: {
  book: NowReadingBook;
  /** Today, in the reader's time zone (see NowReading): only compared. */
  today: string;
  autoFocus: boolean;
  onMoved: (bookId: string, result: MovedResult) => void;
}) {
  const prefs = usePreferences();
  const info = unitFor(book, prefs);
  const pass = currentPassEntries(book.progress, book.dateStarted, prefs.timeZone);
  // With what this device saved and hasn't sent yet.
  const saved = usePendingItems(book.id);
  const kept = [...saved.items, ...saved.held].filter((i) => !i.error);
  const currentPage = pendingPage(kept, book.id, book.currentPage);
  const pace = nowReadingPaceText({ pass, info, from: prefs.paceFrom, now: new Date(), prefs });
  const speed = speedText(pass, info);
  // Put down for a while? Finished and Stopped are right below. The newest
  // entry, or the start when that's later (a re-read not logged yet).
  const lastEntry = book.progress[book.progress.length - 1]?.date ?? null;
  const lastKept = kept.length > 0 ? new Date(Math.max(...kept.map((i) => i.at))) : null;
  const quiet = lastReadText(
    [lastEntry, book.dateStarted, lastKept].reduce<Date | null>((a, d) => (d && (!a || d > a) ? d : a), null),
    new Date(),
    prefs.timeZone,
  );
  const pct =
    currentPage != null && book.pageCount ? Math.min((currentPage / book.pageCount) * 100, 100) : null;
  const now = new Date();
  const deadline = finishByState(
    { ...book, currentPage },
    pagesPerDay(pass, prefs.paceFrom, now, prefs.timeZone),
    now,
    prefs.timeZone,
  );

  return (
    <Card size="sm">
      <CardContent className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-3 sm:grid-cols-[4.5rem_minmax(0,1fr)]">
        <BookLink bookId={book.id} className="lift-cover self-start" title={book.title}>
          <BookCover
            book={book}
            className="cover-shadow aspect-[2/3] w-full"
            reading={currentPage != null && book.pageCount ? { page: currentPage, of: book.pageCount } : null}
          />
        </BookLink>
        {/* grid-cols-1 (minmax(0,1fr)): a bare grid's column grew to fit the
            widest log row, which pushed the pencils past the card's edge on
            a phone. */}
        <div className="grid min-w-0 grid-cols-1 content-start gap-2">
          <div className="min-w-0">
            <h2 data-focus-inside="" className="truncate font-heading text-base font-medium">
              <Link href={`/books/${book.id}`} prefetch={false} className="hover:underline">
                {fineText(book.title)}
              </Link>
            </h2>
            {book.authors.length > 0 && (
              <p className="truncate text-sm text-muted-foreground">{fineText(book.authors.join(", "))}</p>
            )}
            {(quiet || deadline) && (
              <div className="mt-1.5 flex flex-wrap items-start gap-1.5">
                {deadline && (
                  <FinishByNote
                    line={finishByLine(
                      deadline,
                      info,
                      now,
                      prefs,
                      book.ownership === BookOwnership.BORROWED,
                    )}
                  />
                )}
                {quiet && (
                  <p className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                    <Hourglass className="size-3" aria-hidden="true" />
                    {quiet}
                  </p>
                )}
              </div>
            )}
          </div>
          {pct !== null && (
            <div className="h-2 rounded-full bg-muted">
              <div className="bar-grow progress-fill h-full rounded-full bg-primary/80" style={{ width: `${pct}%` }} />
            </div>
          )}
          <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-xs text-muted-foreground tabular-nums sm:text-sm">
            <RollingNumber text={currentPage != null ? progressFigure(currentPage, info) : "Not started"} />
            <span className="grid sm:justify-items-end">
              <span>{pace}</span>
              {speed && <span>{speed}</span>}
            </span>
          </div>
          <QuickLog
            book={book}
            showMoveButtons
            onMoved={(result) => onMoved(book.id, result)}
            autoFocus={autoFocus}
          />
          <div className="grid grid-cols-1 gap-1">
            <RecentEntries entries={book.progress} book={book} />
            <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
              {book.progress.length > 0 && (
                <Link
                  href={`/books/${book.id}#progress-log`}
                  className="underline-offset-2 hover:text-foreground hover:underline"
                >
                  Full log
                </Link>
              )}
              {/* Opens the book's Notes & quotes card on a new note, its
                  page box at the page just logged. Not when that card is
                  hidden, as it then may not be there. */}
              {!prefs.hiddenBookPageCards.includes("quotes") && (
                <Link
                  href={`/books/${book.id}#add-note`}
                  className="underline-offset-2 hover:text-foreground hover:underline"
                >
                  Add a note
                </Link>
              )}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}, sameRow);

/** A book just moved to Read or Did Not Finish: what happened, and Undo. */
function MovedRow({ moved, onUndone }: { moved: Moved; onUndone: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const undoRef = useRef<HTMLButtonElement>(null);

  // The button that was pressed is gone with the row; Undo is the obvious
  // next stop for focus.
  useEffect(() => {
    undoRef.current?.focus();
  }, []);

  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-3 py-3 text-sm text-muted-foreground ring-1 ring-foreground/10"
    >
      <span className="min-w-0">{moved.message}</span>
      <Button
        ref={undoRef}
        type="button"
        variant="ghost"
        size="sm"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await saved(undoMoveFromReading(moved.bookId, moved.undo));
            if (result.error) return setError(result.error);
            if (result.minutes) giveBackTime(moved.bookId, result.minutes);
            onUndone();
          })
        }
      >
        {pending ? "Undoing…" : "Undo"}
      </Button>
      {error && <span role="alert" className="w-full text-destructive">{error}</span>}
      {moved.undo.from === "DNF" && <StopReasonChips bookId={moved.bookId} />}
    </div>
  );
}

/**
 * A book finished or stopped without a connection: saved on this device
 * until it's sent. Undo takes it back, and gives the reading timer its
 * time back.
 */
function QueuedMoveRow({ item, onUndone }: { item: OutboxItem; onUndone: () => void }) {
  const undoRef = useRef<HTMLButtonElement>(null);
  const offline = useOffline();

  // As with a move that went through: the button pressed went with the row.
  useEffect(() => {
    undoRef.current?.focus();
  }, []);

  const target = item.kind === "move" && item.to === "DNF" ? "Did Not Finish" : "Read";
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-3 py-3 text-sm text-muted-foreground ring-1 ring-foreground/10"
    >
      <CloudUpload className="size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        {item.title} moves to {target}{" "}
        {offline?.state === "sending" ? "now." : "once you’re back online. It’s saved on this device."}
      </span>
      <Button
        ref={undoRef}
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => {
          const removed = removeFromOutbox(item.id);
          if (removed?.minutes) giveBackTime(removed.bookId, removed.minutes);
          onUndone();
        }}
      >
        Undo
      </Button>
    </div>
  );
}
