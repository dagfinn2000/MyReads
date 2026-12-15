"use client";

import { useActionState, useEffect, useEffectEvent, useRef } from "react";
import type { Book, ProgressEntry } from "@prisma/client";
import { BookOwnership, ReadingStatus } from "@/lib/enums";
import { updateReading } from "@/lib/actions/books";
import { celebrateFinish } from "@/lib/celebrate";
import { toDateInputValue } from "@/lib/display";
import { customStatusOf, statusChoice } from "@/lib/statuses";
import { usePendingItems } from "@/components/offline-provider";
import { usePreferences } from "@/components/preferences-provider";
import { useSound } from "@/components/sounds";
import { pendingPage } from "@/lib/outbox";
import { currentPassEntries } from "@/lib/progress";
import { finishByLine, finishByState, keepsFinishBy } from "@/lib/finish-by";
import { pagesPerDay } from "@/lib/pace";
import { STOP_REASONS, STOP_REASON_LABELS, parseStopReason } from "@/lib/stop-reasons";
import { FinishByNote } from "@/components/finish-by-note";
import { progressFigure, unitFor } from "@/lib/progress-units";
import { submitKeepingInput } from "@/lib/submit-form";
import { keepOnFailure } from "@/lib/save-failure";
import { ProgressChart, ProgressLog } from "@/components/progress-log";
import { FinishedDateField } from "@/components/finished-date-field";
import { CurrentPageField } from "@/components/progress-input";
import { QuickLog } from "@/components/quick-log";
import { StarRatingInput } from "@/components/star-rating-input";
import { RatingBreakdownInput } from "@/components/rating-breakdown-input";
import { StatusSelectItems } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RollingNumber } from "@/components/rolling-number";
import { WaxSeal } from "@/components/wax-seal";
import { calendarDay } from "@/lib/dates";

/**
 * The "my reading of this book" panel on the detail page. On top, progress:
 * the bar in the book's unit, the quick-log row while the book is being
 * read, and the sparkline and pace drawn from the automatic reading log.
 * Then the form for status, star rating (with the plot, characters and
 * writing under it, components/rating-breakdown-input.tsx), dates and the
 * personal review, which saves through the updateReading server action,
 * and the log itself.
 *
 * While the book is Currently Reading, progress is logged only through the
 * quick row (its own form, outside this one), and saving the reading form
 * keeps the book's page as the server has it (updateReading), so saving a
 * review never moves progress. Any other status keeps a progress box in the
 * form.
 */
export function ReadingCard({
  book,
  progress,
}: {
  /** Without the folded search copies, which have no business in the page. */
  book: Omit<Book, "searchText" | "reviewSearchText" | "fieldSearchText">;
  progress: ProgressEntry[];
}) {
  // A failed save says why beside the button, and keeps what was typed.
  const action = keepOnFailure(updateReading.bind(null, book.id));
  const [state, formAction, pending] = useActionState(action, {});
  const prefs = usePreferences();
  const saveButton = useRef<HTMLButtonElement>(null);
  const sound = useSound();
  const info = unitFor(book, prefs);
  const reading = book.status === ReadingStatus.READING;

  // Finishing a book sets off a celebration from the save button, and
  // the chime with sounds on. Each save returns a new state object, so this
  // runs once per save.
  const finished = useEffectEvent(() => {
    celebrateFinish(saveButton.current);
    sound("finished");
  });
  useEffect(() => {
    if (state.finished) finished();
  }, [state]);

  // Remount the form whenever the server-side reading data changes. A save
  // leaves the fields as they were sent (submitKeepingInput), so a failed
  // one keeps the review being typed; but the server may have saved
  // something else (Read fills in today's finish date), and a fresh mount
  // re-reads every default from the just-saved book. It also keeps the
  // Radix Select honest: its hidden native select reverts to its
  // *mount-time* value whenever the form is reset, behind React's back. When
  // nothing changed the key is stable and the form stays put. A quick log changes the page of a book being read without
  // touching the form, so then the page is left out: logging must not
  // remount the form and throw away a review being typed.
  const formKey = [
    book.status,
    book.statusKey ?? "",
    book.rating ?? 0,
    book.plotRating ?? 0,
    book.charactersRating ?? 0,
    book.writingRating ?? 0,
    book.dateStarted?.getTime() ?? 0,
    book.dateFinished?.getTime() ?? 0,
    reading ? "reading" : (book.currentPage ?? 0),
    book.finishBy?.getTime() ?? 0,
    book.stopReason ?? "",
    book.review ?? "",
  ].join("|");

  // The sparkline shows the current pass; entries from earlier passes still
  // feed the stats heatmap and stay in the log below.
  const passEntries = currentPassEntries(progress, book.dateStarted, prefs.timeZone);
  // The bar goes as far as this device has logged, sent or not.
  const saved = usePendingItems(book.id);
  const page = reading ? pendingPage([...saved.items, ...saved.held], book.id, book.currentPage) : book.currentPage;
  const showBar = page != null && !!book.pageCount;
  // The day to finish by, and what it takes from the page this device is on.
  const now = new Date();
  const deadline = finishByState(
    { ...book, currentPage: page },
    reading ? pagesPerDay(passEntries, prefs.paceFrom, now, prefs.timeZone) : null,
    now,
    prefs.timeZone,
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>My reading</CardTitle>
        {/* A finished book is sealed, with the year it was finished; the
            seal is stamped on as you finish it. */}
        {prefs.waxSeal !== "off" && book.status === ReadingStatus.READ && (
          <CardAction className="wax-seal-place">
            <WaxSeal
              seed={book.id}
              wax={prefs.waxSeal}
              year={book.dateFinished ? Number(calendarDay(book.dateFinished, prefs.timeZone).slice(0, 4)) : null}
              press={state.finished ? state : undefined}
            />
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="grid gap-4">
        {deadline && (
          <FinishByNote
            className="justify-self-start"
            line={finishByLine(deadline, info, now, prefs, book.ownership === BookOwnership.BORROWED)}
          />
        )}
        {(showBar || reading || passEntries.length >= 2) && (
          <div className="grid gap-3">
            {showBar && (
              <div className="grid max-w-sm gap-1">
                <div className="h-2 rounded-full bg-muted">
                  <div
                    className="bar-grow progress-fill h-full rounded-full bg-primary/80"
                    style={{
                      width: `${Math.min((page! / book.pageCount!) * 100, 100)}%`,
                    }}
                  />
                </div>
                <p className="text-xs text-muted-foreground tabular-nums">
                  <RollingNumber text={progressFigure(page!, info)} />
                </p>
              </div>
            )}
            {reading && <QuickLog book={book} />}
            <ProgressChart entries={passEntries} status={book.status} info={info} />
          </div>
        )}

        <form
          key={formKey}
          action={formAction}
          onSubmit={submitKeepingInput(formAction)}
          className="grid gap-4"
        >
          <div className="flex flex-wrap items-end gap-4">
            <div className="grid gap-2">
              <Label htmlFor="status">Status</Label>
              <Select name="status" defaultValue={statusChoice(book.status, customStatusOf(book, prefs)?.key)}>
                <SelectTrigger id="status" className="w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <StatusSelectItems />
                </SelectContent>
              </Select>
            </div>
            {book.status === ReadingStatus.DNF && (
              <div className="grid gap-2">
                <Label htmlFor="stopReason">Why you stopped</Label>
                <Select name="stopReason" defaultValue={parseStopReason(book.stopReason) ?? "none"}>
                  <SelectTrigger id="stopReason" className="w-48">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {/* Radix needs a value for "not said". */}
                    <SelectItem value="none">Not said</SelectItem>
                    {STOP_REASONS.map((r) => (
                      <SelectItem key={r} value={r}>
                        {STOP_REASON_LABELS[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="grid gap-2">
              <Label>Rating</Label>
              <StarRatingInput name="rating" defaultValue={book.rating ?? 0} />
            </div>
          </div>

          <RatingBreakdownInput book={book} />

          <div className="flex flex-wrap gap-4">
            <div className="grid gap-2">
              <Label htmlFor="dateStarted">Started</Label>
              <Input
                id="dateStarted"
                name="dateStarted"
                type="date"
                className="w-40"
                defaultValue={toDateInputValue(book.dateStarted, prefs.timeZone)}
              />
            </div>
            <FinishedDateField
              defaultDate={toDateInputValue(book.dateFinished, prefs.timeZone)}
              defaultUnknown={book.status === ReadingStatus.READ && !book.dateFinished}
            />
            {keepsFinishBy(book.status) && (
              <div className="grid gap-2">
                <Label htmlFor="finishBy">Finish by</Label>
                <Input
                  id="finishBy"
                  name="finishBy"
                  type="date"
                  className="w-40"
                  defaultValue={toDateInputValue(book.finishBy, prefs.timeZone)}
                />
              </div>
            )}
            {reading ? (
              // Ignored while the book is still being read (the server keeps
              // its own page); it matters only if another tab has moved the
              // book off Currently Reading since.
              <input type="hidden" name="currentPage" value={book.currentPage ?? ""} />
            ) : (
              <CurrentPageField bookId={book.id} info={info} initialPage={book.currentPage} />
            )}
          </div>

          <div className="grid gap-2">
            <Label htmlFor="review">Review / notes</Label>
            <Textarea
              id="review"
              name="review"
              rows={5}
              className="long-text own-words writing-paper"
              placeholder="What did you think?"
              defaultValue={book.review ?? ""}
            />
          </div>

          {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
          <div className="flex items-center gap-3">
            <Button ref={saveButton} type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save reading data"}
            </Button>
            {/* Always there, so a screen reader hears "Saved" when it
                fills in. */}
            <span role="status" className="text-sm text-muted-foreground">
              {state.success ? "Saved ✓" : null}
            </span>
          </div>
        </form>

        {progress.length > 0 && (
          <div className="fine-rule border-t pt-3">
            <ProgressLog entries={progress} book={book} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
