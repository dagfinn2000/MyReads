"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, FileSpreadsheet, ImageIcon, LoaderCircle, Undo2 } from "lucide-react";
import { BookOwnership } from "@/lib/enums";
import {
  csvImportLibrary,
  fillFromCatalogues,
  finishCatalogueFill,
  importCsvBooks,
  undoCsvImport,
} from "@/lib/actions/csv-import";
import {
  CsvImportError,
  SOURCE_NAMES,
  decodeExport,
  defaultShelvesAs,
  initialStatusChoice,
  readExport,
  reviewKeys,
  shelfAsName,
  shelfAsTag,
  shelfLabel,
  statusOfShelf,
  type CsvBook,
  type CsvImportOptions,
  type CsvSource,
} from "@/lib/csv-import";
import { OWNERSHIP_LABELS, formatNumber } from "@/lib/display";
import { saveFailedText } from "@/lib/save-failure";
import { bookStatusName } from "@/lib/statuses";
import { cn } from "@/lib/utils";
import { usePreferences } from "@/components/preferences-provider";
import { StatusSelectItems } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fineText } from "@/lib/fine-type";

type Review = {
  source: CsvSource;
  fileName: string;
  books: CsvBook[];
  /** Index into books → already in the library. */
  already: boolean[];
  /** The library's shelves, by lowercased name. */
  shelves: Set<string>;
  skippedRows: number;
};

type Stage =
  | { step: "pick"; error?: string; reading?: boolean }
  | { step: "review"; review: Review }
  | { step: "importing"; review: Review; done: number; total: number }
  | {
      step: "done";
      source: CsvSource;
      ids: string[];
      skipped: number;
      invalid: number;
      /** Shelves the import made, for Undo to take away again. */
      newShelves: string[];
      error?: string;
    }
  | { step: "undone"; count: number };

/** Finding the new books in the catalogues, after the import. */
type Fill =
  | { phase: "off" }
  | { phase: "running"; total: number; done: number; found: number; covers: number; waiting: boolean }
  | { phase: "done"; total: number; done: number; found: number; covers: number; stopped: boolean; failed: string | null };

/** Books a minute the lookup budget allows: 90 units, 3 a book. */
const FILLS_PER_MINUTE = 30;

/** Kept well under a server action's 1 MB, even in letters UTF-8 writes
 *  in three bytes. */
const BATCH_COUNT = 250;
const BATCH_CHARS = 250_000;

function batches(books: CsvBook[]): CsvBook[][] {
  const out: CsvBook[][] = [];
  let current: CsvBook[] = [];
  let chars = 0;
  for (const b of books) {
    const size = JSON.stringify(b).length;
    if (current.length >= BATCH_COUNT || (current.length > 0 && chars + size > BATCH_CHARS)) {
      out.push(current);
      current = [];
      chars = 0;
    }
    current.push(b);
    chars += size;
  }
  if (current.length) out.push(current);
  return out;
}

/** Rows of the book list shown before "Show all". */
const LIST_ROWS = 60;

/**
 * Import from Goodreads and StoryGraph (/books/import). The reader picks
 * the CSV their export gave them; it's read here in the browser
 * (lib/csv-import.ts) and shown before anything is saved: how many books,
 * which are already here, which status each of the app's shelves goes on,
 * what becomes of its shelves or tags, and where books not marked as owned
 * stand. Then the books go to the server a batch at a time, and the import
 * can be undone.
 */
export function CsvImport() {
  const router = useRouter();
  const prefs = usePreferences();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<Stage>({ step: "pick" });
  const [dragging, setDragging] = useState(false);
  const [statuses, setStatuses] = useState<Record<string, string>>({});
  const [shelvesAs, setShelvesAs] = useState<CsvImportOptions["shelvesAs"]>("shelves");
  const [unowned, setUnowned] = useState<BookOwnership>(prefs.newBookOwnership);
  const [findDetails, setFindDetails] = useState(true);
  const [fill, setFill] = useState<Fill>({ phase: "off" });
  const stopFill = useRef(false);
  const n = (count: number) => formatNumber(count, prefs);

  // Leaving the page stops the lookups; Tidy up can carry on later.
  useEffect(
    () => () => {
      stopFill.current = true;
    },
    [],
  );

  /**
   * Asks the catalogues about each new book in turn (fillFromCatalogues),
   * filling in covers, page counts and descriptions. When the lookup budget
   * runs out it waits and carries on; Stop ends the run.
   */
  async function runFill(ids: string[]) {
    stopFill.current = false;
    let done = 0;
    let found = 0;
    let covers = 0;
    let failed: string | null = null;
    const total = ids.length;
    setFill({ phase: "running", total, done, found, covers, waiting: false });
    for (let i = 0; i < ids.length && !stopFill.current; ) {
      let res: Awaited<ReturnType<typeof fillFromCatalogues>>;
      try {
        res = await fillFromCatalogues(ids[i]);
      } catch (err) {
        failed = saveFailedText(err);
        break;
      }
      if (res.kind === "paused") {
        setFill({ phase: "running", total, done, found, covers, waiting: true });
        // In short steps, so Stop doesn't wait out the minute.
        const until = Date.now() + res.retryInMs + 250;
        while (Date.now() < until && !stopFill.current) await new Promise((r) => setTimeout(r, 250));
        continue; // the same book again
      }
      if (res.kind === "error") {
        failed = res.message;
        // The catalogues being out of reach won't change for the next book.
        if (res.message.startsWith("Couldn’t reach")) break;
      }
      if (res.kind === "filled") {
        found++;
        if (res.cover) covers++;
      }
      done++;
      i++;
      setFill({ phase: "running", total, done, found, covers, waiting: false });
    }
    try {
      await finishCatalogueFill();
    } catch {
      // The refresh below shows what landed all the same.
    }
    setFill({ phase: "done", total, done, found, covers, stopped: done < total && !failed, failed });
    router.refresh();
  }

  async function readFile(file: File | undefined) {
    if (!file) return;
    setStage({ step: "pick", reading: true });
    try {
      const [bytes, library] = await Promise.all([file.arrayBuffer(), csvImportLibrary()]);
      const { source, books, skipped } = readExport(decodeExport(new Uint8Array(bytes)));
      const have = new Set(library.keys);
      const already = books.map((b) => reviewKeys(b, "file").some((k) => have.has(k)));
      const shelves = new Set(library.shelves.map((s) => s.toLowerCase()));
      setStatuses(
        Object.fromEntries([...new Set(books.map((b) => b.shelf))].map((s) => [s, initialStatusChoice(source, s, prefs)])),
      );
      setShelvesAs(defaultShelvesAs(source));
      setUnowned(prefs.newBookOwnership);
      setStage({ step: "review", review: { source, fileName: file.name, books, already, shelves, skippedRows: skipped } });
    } catch (err) {
      setStage({
        step: "pick",
        error: err instanceof CsvImportError ? err.message : `That file couldn’t be read. ${saveFailedText(err)}`,
      });
    } finally {
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function runImport(review: Review) {
    const fresh = review.books.filter((_, i) => !review.already[i]);
    const options: CsvImportOptions = { statuses, shelvesAs, unowned };
    const newShelves =
      shelvesAs === "shelves"
        ? [...new Map(fresh.flatMap((b) => b.shelves.map((s) => [shelfAsName(s).toLowerCase(), shelfAsName(s)]))).entries()]
            .filter(([key]) => !review.shelves.has(key))
            .map(([, name]) => name)
        : [];
    const ids: string[] = [];
    let skipped = review.already.filter(Boolean).length;
    let invalid = 0;
    let error: string | undefined;
    let done = 0;
    setStage({ step: "importing", review, done, total: fresh.length });
    for (const part of batches(fresh)) {
      try {
        const res = await importCsvBooks({ books: part, options });
        if ("error" in res) {
          error = res.error;
          break;
        }
        ids.push(...res.ids);
        skipped += res.skipped;
        invalid += res.invalid;
        if (res.stopped) {
          error = "The server stopped part way. Import the same file again to add the rest; books already added are left out.";
          break;
        }
      } catch (err) {
        error = `${saveFailedText(err)} Import the same file again to add the rest; books already added are left out.`;
        break;
      }
      done += part.length;
      setStage({ step: "importing", review, done, total: fresh.length });
    }
    setStage({ step: "done", source: review.source, ids, skipped, invalid, newShelves, error });
    router.refresh();
    if (findDetails && ids.length > 0) void runFill(ids);
  }

  async function undo(ids: string[], shelves: string[]) {
    stopFill.current = true;
    setFill({ phase: "off" });
    try {
      const res = await undoCsvImport({ ids, shelves });
      if ("error" in res) return;
      setStage({ step: "undone", count: res.count });
      router.refresh();
    } catch (err) {
      setStage((s) => (s.step === "done" ? { ...s, error: saveFailedText(err) } : s));
    }
  }

  if (stage.step === "review" || stage.step === "importing") {
    return (
      <ReviewStep
        stage={stage}
        statuses={statuses}
        onStatus={(shelf, value) => setStatuses((s) => ({ ...s, [shelf]: value }))}
        shelvesAs={shelvesAs}
        onShelvesAs={setShelvesAs}
        findDetails={findDetails}
        onFindDetails={setFindDetails}
        unowned={unowned}
        onUnowned={setUnowned}
        onImport={() => stage.step === "review" && void runImport(stage.review)}
        onCancel={() => setStage({ step: "pick" })}
      />
    );
  }

  if (stage.step === "done") {
    const added = stage.ids.length;
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Check className="size-5 text-primary" aria-hidden />
            {added === 0 ? "Nothing new to add" : `Added ${n(added)} ${added === 1 ? "book" : "books"}`}
          </CardTitle>
          <CardDescription role="status">
            {[
              stage.skipped > 0 &&
                `${n(stage.skipped)} ${stage.skipped === 1 ? "was" : "were"} already in your library and left as ${stage.skipped === 1 ? "it was" : "they were"}.`,
              stage.invalid > 0 && `${n(stage.invalid)} couldn’t be added.`,
              stage.error,
            ]
              .filter(Boolean)
              .join(" ") || `Everything from ${SOURCE_NAMES[stage.source]} is in your library now.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {fill.phase !== "off" && <FillProgress fill={fill} onStop={() => (stopFill.current = true)} />}
          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link href="/books">Open your library</Link>
            </Button>
            {added > 0 && (
              <Button variant="outline" onClick={() => void undo(stage.ids, stage.newShelves)}>
                <Undo2 data-slot="icon" />
                Undo this import
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    );
  }

  if (stage.step === "undone") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Import undone</CardTitle>
          <CardDescription role="status">
            {n(stage.count)} {stage.count === 1 ? "book is" : "books are"} in{" "}
            <Link href="/books/deleted" className="underline underline-offset-2">
              Recently deleted
            </Link>{" "}
            for 30 days, in case you want any of them back.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={() => setStage({ step: "pick" })}>
            Choose a file
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-4">
      <label
        htmlFor={inputId}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void readFile(e.dataTransfer.files[0]);
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed bg-card px-4 py-10 text-center transition-colors",
          "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
          dragging ? "border-primary bg-primary/5" : "hover:border-foreground/30 hover:bg-muted/50",
        )}
      >
        {stage.reading ? (
          <LoaderCircle className="size-8 animate-spin text-muted-foreground" aria-hidden />
        ) : (
          <FileSpreadsheet className="size-8 text-muted-foreground" aria-hidden />
        )}
        <span className="font-medium">{stage.reading ? "Reading your file…" : "Choose your export file"}</span>
        <span className="text-sm text-muted-foreground">or drop it here. Nothing is added until you’ve checked it.</span>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          disabled={stage.reading}
          onChange={(e) => void readFile(e.target.files?.[0])}
        />
      </label>
      {stage.error && (
        <p className="text-sm text-destructive" role="alert">
          {stage.error}
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-base">From Goodreads</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            <ol className="list-decimal space-y-1 pl-5">
              <li>
                Open{" "}
                <a
                  href="https://www.goodreads.com/review/import"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-foreground underline underline-offset-2"
                >
                  Import and export
                </a>{" "}
                (My Books, then Tools) on the Goodreads website.
              </li>
              <li>Press Export Library, wait a moment, and download the file it links to.</li>
            </ol>
            <p className="mt-2">Brings your shelves, ratings, reviews, read dates and private notes.</p>
          </CardContent>
        </Card>
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-base">From StoryGraph</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            <ol className="list-decimal space-y-1 pl-5">
              <li>Open Manage account from your profile menu on the StoryGraph website.</li>
              <li>Choose Export StoryGraph library, then download the file it makes.</li>
            </ol>
            <p className="mt-2">Brings your statuses, ratings, reviews, every read date, moods and tags.</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function ReviewStep({
  stage,
  statuses,
  onStatus,
  shelvesAs,
  onShelvesAs,
  findDetails,
  onFindDetails,
  unowned,
  onUnowned,
  onImport,
  onCancel,
}: {
  stage: Extract<Stage, { step: "review" | "importing" }>;
  statuses: Record<string, string>;
  onStatus: (shelf: string, value: string) => void;
  shelvesAs: CsvImportOptions["shelvesAs"];
  onShelvesAs: (v: CsvImportOptions["shelvesAs"]) => void;
  findDetails: boolean;
  onFindDetails: (v: boolean) => void;
  unowned: BookOwnership;
  onUnowned: (v: BookOwnership) => void;
  onImport: () => void;
  onCancel: () => void;
}) {
  const prefs = usePreferences();
  const n = (count: number) => formatNumber(count, prefs);
  const { review } = stage;
  const busy = stage.step === "importing";
  const app = SOURCE_NAMES[review.source];
  const [showAll, setShowAll] = useState(false);
  const [showAlready, setShowAlready] = useState(false);

  const fresh = useMemo(() => review.books.filter((_, i) => !review.already[i]), [review]);
  const alreadyCount = review.books.length - fresh.length;
  const shelfCounts = useMemo(() => countBy(fresh.map((b) => b.shelf)), [fresh]);
  const nameCounts = useMemo(() => {
    const counts = new Map<string, { name: string; count: number }>();
    for (const b of fresh) {
      for (const s of b.shelves) {
        const name = shelvesAs === "tags" ? shelfAsTag(s) : shelfAsName(s);
        const entry = counts.get(name.toLowerCase()) ?? { name, count: 0 };
        entry.count++;
        counts.set(name.toLowerCase(), entry);
      }
    }
    return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [fresh, shelvesAs]);
  const notOwned = fresh.filter((b) => !b.owned).length;
  const listed = showAlready ? review.books.filter((_, i) => review.already[i]) : fresh;
  const shown = showAll ? listed : listed.slice(0, LIST_ROWS);
  const kind = review.source === "goodreads" ? "shelves" : "tags";
  /** What a book on this shelf of the file will be, as chosen above. */
  const statusNameOf = (shelf: string) => bookStatusName(statusOfShelf(shelf, { statuses }, prefs), prefs);

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader>
          <CardTitle>
            {n(review.books.length)} {review.books.length === 1 ? "book" : "books"} from {app}
          </CardTitle>
          <p className="text-xs text-muted-foreground wrap-anywhere">{review.fileName}</p>
          <CardDescription>
            {fresh.length === 0
              ? "All of them are already in your library, so there’s nothing to add."
              : alreadyCount > 0
                ? `${n(fresh.length)} new. ${n(alreadyCount)} ${alreadyCount === 1 ? "is" : "are"} already in your library and will be left as ${alreadyCount === 1 ? "it is" : "they are"}.`
                : "None of them are in your library yet."}{" "}
            Nothing is added until you press Import.
            {review.skippedRows > 0 &&
              ` ${n(review.skippedRows)} ${review.skippedRows === 1 ? "row has" : "rows have"} no title and ${review.skippedRows === 1 ? "is" : "are"} left out.`}
          </CardDescription>
        </CardHeader>
        {fresh.length > 0 && (
          <CardContent className="grid gap-6">
            <section aria-labelledby="csv-statuses" className="grid gap-2">
              <h3 id="csv-statuses" className="text-sm font-medium">
                Statuses
              </h3>
              <p className="hidden text-xs text-muted-foreground sm:grid sm:grid-cols-[1fr_14rem] sm:gap-4" aria-hidden>
                <span>On {app}</span>
                <span>In MyReads</span>
              </p>
              <ul className="grid gap-2">
                {shelfCounts.map(([shelf, count]) => (
                  <li key={shelf} className="grid items-center gap-1.5 sm:grid-cols-[1fr_14rem] sm:gap-4">
                    <span className="text-sm">
                      {shelfLabel(review.source, shelf)}{" "}
                      <span className="text-muted-foreground tabular-nums">({n(count)})</span>
                    </span>
                    <Select value={statuses[shelf]} onValueChange={(v) => onStatus(shelf, v)} disabled={busy}>
                      <SelectTrigger
                        className="w-full"
                        aria-label={`Status for ${app}’s ${shelfLabel(review.source, shelf)} books`}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <StatusSelectItems />
                      </SelectContent>
                    </Select>
                  </li>
                ))}
              </ul>
            </section>

            {nameCounts.length > 0 && (
              <section aria-labelledby="csv-shelves" className="grid gap-2">
                <div className="grid items-center gap-1.5 sm:grid-cols-[1fr_14rem] sm:gap-4">
                  <h3 id="csv-shelves" className="text-sm font-medium">
                    Your {app} {kind}{" "}
                    <span className="font-normal text-muted-foreground tabular-nums">({n(nameCounts.length)})</span>
                  </h3>
                  <Select
                    value={shelvesAs}
                    onValueChange={(v) => onShelvesAs(v as CsvImportOptions["shelvesAs"])}
                    disabled={busy}
                  >
                    <SelectTrigger className="w-full" aria-label={`What your ${app} ${kind} become`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="shelves">Make them shelves</SelectItem>
                      <SelectItem value="tags">Make them tags</SelectItem>
                      <SelectItem value="none">Leave them out</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {shelvesAs !== "none" && (
                  <ul className="flex flex-wrap gap-1.5" aria-label={shelvesAs === "tags" ? "Tags" : "Shelves"}>
                    {nameCounts.slice(0, 40).map(({ name, count }) => (
                      <li
                        key={name}
                        className="rounded-full border bg-background/60 px-2.5 py-0.5 text-xs"
                        title={
                          shelvesAs === "shelves" && review.shelves.has(name.toLowerCase())
                            ? "You have this shelf already"
                            : undefined
                        }
                      >
                        {name} <span className="text-muted-foreground tabular-nums">{n(count)}</span>
                      </li>
                    ))}
                    {nameCounts.length > 40 && (
                      <li className="px-1 text-xs text-muted-foreground">and {n(nameCounts.length - 40)} more</li>
                    )}
                  </ul>
                )}
              </section>
            )}

            {notOwned > 0 && (
              <section className="grid items-center gap-1.5 sm:grid-cols-[1fr_14rem] sm:gap-4">
                <div>
                  <h3 className="text-sm font-medium" id="csv-owned">
                    Books {app} doesn’t mark as owned{" "}
                    <span className="font-normal text-muted-foreground tabular-nums">({n(notOwned)})</span>
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {notOwned === fresh.length
                      ? `${app} only knows you own a book if you told it so.`
                      : `The other ${n(fresh.length - notOwned)} go in as owned.`}
                  </p>
                </div>
                <Select value={unowned} onValueChange={(v) => onUnowned(v as BookOwnership)} disabled={busy}>
                  <SelectTrigger className="w-full" aria-labelledby="csv-owned">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.values(BookOwnership).map((o) => (
                      <SelectItem key={o} value={o}>
                        {OWNERSHIP_LABELS[o]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </section>
            )}

            <section className="grid gap-1">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={findDetails}
                  onChange={(e) => onFindDetails(e.target.checked)}
                  disabled={busy}
                  aria-describedby="csv-find-hint"
                  className="size-4 accent-primary"
                />
                Find covers, descriptions and page counts in the catalogues
              </label>
              <p id="csv-find-hint" className="pl-6 text-xs text-muted-foreground">
                {app}’s export has no covers. Open Library and your other catalogues (Account › Library › Book
                search) are asked about each book after the import, about {FILLS_PER_MINUTE} a minute
                {fresh.length > FILLS_PER_MINUTE * 2 && `, so about ${n(Math.ceil(fresh.length / FILLS_PER_MINUTE))} minutes for these`}
                . Keep the page open while it runs.
              </p>
            </section>
          </CardContent>
        )}
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        {busy ? (
          <p className="flex items-center gap-2 text-sm" role="status">
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
            Adding books… {n(stage.done)} of {n(stage.total)}
          </p>
        ) : (
          <>
            {fresh.length > 0 && (
              <Button onClick={onImport}>
                Import {n(fresh.length)} {fresh.length === 1 ? "book" : "books"}
              </Button>
            )}
            <Button variant="outline" onClick={onCancel}>
              Choose another file
            </Button>
          </>
        )}
        {busy && (
          <div
            className="h-1.5 min-w-32 flex-1 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-label="Import progress"
            aria-valuemin={0}
            aria-valuemax={stage.total}
            aria-valuenow={stage.done}
          >
            <div
              className="h-full rounded-full bg-primary transition-[width]"
              style={{ width: `${stage.total ? (stage.done / stage.total) * 100 : 0}%` }}
            />
          </div>
        )}
      </div>

      <Card className="gap-3">
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">
            {showAlready ? "Already in your library" : "New books"}{" "}
            <span className="font-normal text-muted-foreground tabular-nums">({n(listed.length)})</span>
          </CardTitle>
          {alreadyCount > 0 && fresh.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setShowAlready((v) => !v);
                setShowAll(false);
              }}
            >
              {showAlready ? "Show the new ones" : `Show the ${n(alreadyCount)} already here`}
            </Button>
          )}
        </CardHeader>
        <CardContent>
          <ul className="divide-y">
            {shown.map((b, i) => (
              <li key={i} className="flex items-baseline gap-3 py-1.5 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="font-medium wrap-anywhere">{fineText(b.title)}</span>
                  {b.authors[0] && <span className="text-muted-foreground"> · {b.authors.join(", ")}</span>}
                  {b.seriesName && (
                    <span className="text-muted-foreground">
                      {" "}
                      · {b.seriesName}
                      {b.seriesNumber !== null && ` #${b.seriesNumber}`}
                    </span>
                  )}
                </span>
                <span className="flex w-28 shrink-0 flex-col items-end text-right text-xs text-muted-foreground sm:w-auto sm:flex-row sm:items-baseline sm:gap-3">
                  {b.rating !== null && (
                    <span className="tabular-nums" aria-label={`Rated ${b.rating / 2} of 5`}>
                      {"★".repeat(Math.floor(b.rating / 2))}
                      {b.rating % 2 ? "½" : ""}
                    </span>
                  )}
                  <span className="max-w-full truncate sm:w-32">{statusNameOf(b.shelf)}</span>
                </span>
              </li>
            ))}
          </ul>
          {listed.length > shown.length && (
            <Button variant="ghost" size="sm" className="mt-2" onClick={() => setShowAll(true)}>
              Show all {n(listed.length)}
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** Each value with how many times it comes, most first. */
function countBy(values: string[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

/** How finding the new books in the catalogues is going, with Stop. */
function FillProgress({ fill, onStop }: { fill: Exclude<Fill, { phase: "off" }>; onStop: () => void }) {
  const prefs = usePreferences();
  const n = (count: number) => formatNumber(count, prefs);
  const left = fill.total - fill.done;
  const minutes = Math.ceil(left / FILLS_PER_MINUTE);
  const found =
    fill.found === 0
      ? "nothing found yet"
      : `${n(fill.found)} filled in${fill.covers > 0 ? `, ${n(fill.covers)} with a cover` : ""}`;

  if (fill.phase === "done") {
    return (
      <p className="flex items-start gap-2 rounded-lg border bg-muted/40 p-3 text-sm" role="status">
        <ImageIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span>
          {fill.found === 0
            ? "The catalogues had nothing to add for these books."
            : `Found ${n(fill.found)} ${fill.found === 1 ? "book" : "books"} in the catalogues${
                fill.covers > 0 ? `, ${n(fill.covers)} with a cover` : ""
              }.`}
          {fill.stopped && ` Stopped with ${n(left)} still to look up.`}
          {fill.failed && ` ${fill.failed}`}
          {(fill.stopped || fill.failed || fill.covers < fill.total) && (
            <>
              {" "}
              <Link href="/books/tidy" className="underline underline-offset-2">
                Tidy up
              </Link>{" "}
              can look for missing covers later.
            </>
          )}
        </span>
      </p>
    );
  }

  return (
    <div className="grid gap-2 rounded-lg border bg-muted/40 p-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <LoaderCircle className="size-4 animate-spin text-muted-foreground" aria-hidden />
        <span role="status" className="min-w-0 flex-1">
          {fill.waiting ? "Waiting a moment for the catalogues" : "Looking up covers and details"}:{" "}
          {n(fill.done)} of {n(fill.total)}, {found}.
          {minutes > 1 && <span className="text-muted-foreground"> About {n(minutes)} minutes left; keep this page open.</span>}
        </span>
        <Button type="button" variant="ghost" size="sm" onClick={onStop}>
          Stop
        </Button>
      </div>
      <div
        className="h-1.5 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label="Looking up covers and details"
        aria-valuemin={0}
        aria-valuemax={fill.total}
        aria-valuenow={fill.done}
      >
        <div
          className="h-full rounded-full bg-primary transition-[width]"
          style={{ width: `${fill.total ? (fill.done / fill.total) * 100 : 0}%` }}
        />
      </div>
    </div>
  );
}
