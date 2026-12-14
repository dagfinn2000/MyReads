"use client";

import { useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import type { Book, Read } from "@prisma/client";
import { ReadingStatus } from "@/lib/enums";
import { Pencil, Repeat, Trash2, X } from "lucide-react";
import {
  addPastRead,
  deletePastRead,
  readAgain,
  updatePastRead,
} from "@/lib/actions/reads";
import { formatDate, toDateInputValue, type FormatPrefs } from "@/lib/display";
import { submitKeepingInput } from "@/lib/submit-form";
import { usePreferences } from "@/components/preferences-provider";
import { Stars } from "@/components/stars";
import { StarRatingInput } from "@/components/star-rating-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { fineText } from "@/lib/fine-type";
import { keepOnFailure, saving } from "@/lib/save-failure";

/** "12 May 2024 – 3 Jun 2024", partial-date variants, or "Undated read". */
function readLabel(
  read: Pick<Read, "dateStarted" | "dateFinished">,
  prefs: FormatPrefs,
): string {
  const start = formatDate(read.dateStarted, prefs);
  const finish = formatDate(read.dateFinished, prefs);
  if (start && finish) return `${start} – ${finish}`;
  if (finish) return `Finished ${finish}`;
  if (start) return `Started ${start}`;
  return "Undated read";
}

/**
 * Read history on the book detail page: every past pass through the book
 * (dates + what you rated it that time), a "Read it again" button that
 * archives the current pass and restarts the book, and a form for recording
 * reads from before the app. The Book row itself always holds the latest
 * read — that's the "Latest" row here and the editable reading card above.
 */
export function ReadHistoryCard({
  book,
  reads,
}: {
  book: Pick<
    Book,
    "id" | "status" | "dateStarted" | "dateFinished" | "rating"
  >;
  reads: Read[];
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const prefs = usePreferences();
  const finished = book.status === ReadingStatus.READ;

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle>Read history</CardTitle>
        {finished && <ReadAgainButton bookId={book.id} />}
      </CardHeader>
      {/* grid-cols-1 clamps the tracks so a long unbroken token in a note
          (a pasted URL, say) wraps via break-words instead of stretching
          the card. */}
      <CardContent className="grid grid-cols-1 gap-4">
        {(reads.length > 0 || finished) && (
          <ul className="grid grid-cols-1 gap-2">
            {reads.map((read) => (
              <li key={read.id} className="grid grid-cols-1 gap-1">
                {editingId === read.id ? (
                  <PastReadForm
                    read={read}
                    onDone={() => setEditingId(null)}
                  />
                ) : (
                  <>
                    <div className="flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                      <span className="text-muted-foreground">
                        {readLabel(read, prefs)}
                      </span>
                      {read.rating != null && <Stars value={read.rating} />}
                      <span className="ml-auto flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Edit read"
                          onClick={() => setEditingId(read.id)}
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                        <DeleteReadButton readId={read.id} />
                      </span>
                    </div>
                    {read.note && (
                      <p className="long-text own-words whitespace-pre-line break-words text-sm text-muted-foreground">
                        {fineText(read.note)}
                      </p>
                    )}
                  </>
                )}
              </li>
            ))}
            {finished && (
              <li className="flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span>
                  {readLabel(book, prefs)}
                  <span className="ml-2 text-xs text-muted-foreground">
                    latest · edit it in the reading card
                  </span>
                </span>
                {book.rating != null && <Stars value={book.rating} />}
              </li>
            )}
          </ul>
        )}
        <details className="group">
          <summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">
            Read this before? Record a past read
          </summary>
          <div className="pt-3">
            <PastReadForm bookId={book.id} />
          </div>
        </details>
      </CardContent>
    </Card>
  );
}

/** Add form (pass `bookId`) or inline edit form (pass `read` + `onDone`). */
function PastReadForm({
  bookId,
  read,
  onDone,
}: {
  bookId?: string;
  read?: Read;
  onDone?: () => void;
}) {
  const action = keepOnFailure(read ? updatePastRead.bind(null, read.id) : addPastRead);
  const [state, formAction, pending] = useActionState(action, {});
  const { timeZone } = usePreferences();
  const startId = useId();
  const finishId = useId();
  const noteId = useId();

  const formRef = useRef<HTMLFormElement>(null);

  // Once a save lands, editing closes the form and adding empties it for
  // the next read. A failed save leaves what was typed (submitKeepingInput).
  useEffect(() => {
    if (!state.success) return;
    if (read) onDone?.();
    else formRef.current?.reset();
  }, [state, read, onDone]);

  return (
    <form
      ref={formRef}
      action={formAction}
      onSubmit={submitKeepingInput(formAction)}
      className="grid gap-2"
    >
      {!read && bookId && <input type="hidden" name="bookId" value={bookId} />}
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1">
          <Label htmlFor={startId} className="text-xs text-muted-foreground">
            Started
          </Label>
          <Input
            id={startId}
            name="dateStarted"
            type="date"
            className="w-40"
            defaultValue={toDateInputValue(read?.dateStarted, timeZone)}
          />
        </div>
        <div className="grid gap-1">
          <Label htmlFor={finishId} className="text-xs text-muted-foreground">
            Finished
          </Label>
          <Input
            id={finishId}
            name="dateFinished"
            type="date"
            className="w-40"
            defaultValue={toDateInputValue(read?.dateFinished, timeZone)}
          />
        </div>
        <div className="grid gap-1">
          <Label className="text-xs text-muted-foreground">
            Rating that time
          </Label>
          <StarRatingInput name="rating" defaultValue={read?.rating ?? 0} />
        </div>
      </div>
      <div className="grid gap-1">
        <Label htmlFor={noteId} className="text-xs text-muted-foreground">
          Note
        </Label>
        <Textarea
          id={noteId}
          name="note"
          rows={2}
          maxLength={2000}
          placeholder="Optional. For example, read it aloud to the kids"
          defaultValue={read?.note ?? ""}
          className="long-text own-words writing-paper"
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Dates and note are optional. An undated read still counts in your totals.
      </p>
      <div className="flex items-center gap-2">
        <Button type="submit" variant="outline" size="sm" disabled={pending}>
          {read
            ? pending
              ? "Saving…"
              : "Save"
            : pending
              ? "Adding…"
              : "Add read"}
        </Button>
        {read && (
          <Button type="button" variant="ghost" size="sm" onClick={onDone}>
            Cancel
          </Button>
        )}
      </div>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
    </form>
  );
}

/** Archives the current pass and restarts the book; inline confirm since it
 *  changes status and dates in one click. */
function ReadAgainButton({ bookId }: { bookId: string }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  if (!confirming) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setConfirming(true)}
      >
        <Repeat data-slot="icon" />
        Read it again
      </Button>
    );
  }
  return (
    <span className="flex items-center gap-1">
      <Button
        type="button"
        size="sm"
        disabled={pending}
        onClick={() => startTransition(async () => void (await saving(readAgain(bookId))))}
      >
        {pending ? "Starting…" : "Start re-read"}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Cancel re-read"
        disabled={pending}
        onClick={() => setConfirming(false)}
      >
        <X className="size-3.5" />
      </Button>
    </span>
  );
}

/** Trash icon that expands to an inline confirm, same as quotes. */
function DeleteReadButton({ readId }: { readId: string }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  if (!confirming) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Delete read"
        onClick={() => setConfirming(true)}
      >
        <Trash2 className="size-3.5" />
      </Button>
    );
  }
  return (
    <span className="flex items-center gap-1">
      <Button
        type="button"
        variant="destructive"
        size="sm"
        disabled={pending}
        onClick={() => startTransition(async () => void (await saving(deletePastRead(readId))))}
      >
        {pending ? "Deleting…" : "Delete read"}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Cancel delete"
        disabled={pending}
        onClick={() => setConfirming(false)}
      >
        <X className="size-3.5" />
      </Button>
    </span>
  );
}
