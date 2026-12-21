"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { BookA, Check, FileDown, Pencil, Trash2, X } from "lucide-react";
import { ReadingStatus } from "@/lib/enums";
import { addWord, deleteWord, updateWord } from "@/lib/actions/words";
import { keepOnFailure, saving } from "@/lib/save-failure";
import { submitKeepingInput } from "@/lib/submit-form";
import { MEANING_MAX, WORD_MAX, byWord, type SavedWord } from "@/lib/words";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

const addKeepingInput = keepOnFailure(addWord);

export interface WordsBook {
  id: string;
  pageCount: number | null;
  currentPage: number | null;
  status: ReadingStatus;
}

/**
 * Words on a book's page: the ones the reader saved from it (lib/words.ts),
 * A to Z like a glossary, each with what it means and its page. A word
 * saved while reading gets the page they're on. Downloads as flashcards,
 * and Quotes › Words has every book's together.
 */
export function WordsCard({ book, words }: { book: WordsBook; words: SavedWord[] }) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const sorted = byWord(words);
  // As on Who's who: when a form closes, focus goes back to the button
  // that opened it.
  const focusNext = useRef<string | null>(null);
  useEffect(() => {
    const selector = focusNext.current;
    if (!selector) return;
    focusNext.current = null;
    document.querySelector<HTMLElement>(`#words ${selector}`)?.focus();
  }, [adding, editing]);

  return (
    <Card id="words" className="scroll-mt-20">
      <CardHeader>
        <CardTitle>
          Words
          {words.length > 0 && <span className="font-normal text-muted-foreground"> · {words.length}</span>}
        </CardTitle>
        <CardAction className="flex flex-wrap items-center justify-end gap-1">
          {words.length > 0 && (
            <Button asChild variant="ghost" size="icon-sm" title="Download as flashcards">
              <a href={`/api/words/flashcards?book=${encodeURIComponent(book.id)}`} aria-label="Download as flashcards">
                <FileDown className="size-4" />
              </a>
            </Button>
          )}
          {!adding && (
            <Button variant="ghost" size="sm" data-add-word onClick={() => setAdding(true)}>
              <BookA data-slot="icon" />
              Save a word
            </Button>
          )}
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-3">
        {words.length === 0 && !adding && (
          <p className="max-w-prose text-sm text-muted-foreground">
            Keep the words you look up, or love, with what they mean and the page they&rsquo;re on.
            They download as flashcards, and{" "}
            <Link href="/quotes/words" className="underline underline-offset-4 hover:text-foreground">
              Words
            </Link>{" "}
            has every book&rsquo;s together.
          </p>
        )}

        {sorted.length > 0 && (
          <ul className="words-list grid divide-y divide-border/60">
            {sorted.map((w) =>
              editing === w.id ? (
                <li key={w.id} className="py-2">
                  <WordForm
                    book={book}
                    word={w}
                    onDone={() => {
                      focusNext.current = `[data-edit-word="${w.id}"]`;
                      setEditing(null);
                    }}
                  />
                </li>
              ) : (
                <WordRow key={w.id} word={w} onEdit={() => setEditing(w.id)} />
              ),
            )}
          </ul>
        )}

        {adding && (
          <WordForm
            book={book}
            onDone={() => {
              focusNext.current = "[data-add-word]";
              setAdding(false);
            }}
          />
        )}

        {words.length > 0 && (
          <p className="text-sm">
            <Link href="/quotes/words" className="text-muted-foreground hover:text-foreground hover:underline">
              All your words
            </Link>
          </p>
        )}
      </CardContent>
    </Card>
  );
}

/** A word as a glossary has it: the word, then what it means. */
function WordRow({ word: w, onEdit }: { word: SavedWord; onEdit: () => void }) {
  return (
    <li className="group flex items-start gap-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="font-serif text-base font-semibold wrap-anywhere">{w.word}</p>
        <p className="text-sm text-muted-foreground wrap-anywhere">
          {w.meaning ?? <span className="italic">No meaning yet</span>}
        </p>
      </div>
      {w.page != null && (
        <span className="shrink-0 pt-1 text-xs text-muted-foreground tabular-nums">p. {w.page}</span>
      )}
      {/* As on Who's who: with a mouse they come up on the row. */}
      <span className="flex shrink-0 items-center transition-opacity pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:focus-within:opacity-100">
        <Button variant="ghost" size="icon-sm" aria-label={`Edit ${w.word}`} data-edit-word={w.id} onClick={onEdit}>
          <Pencil className="size-3.5" />
        </Button>
        <ForgetWord id={w.id} word={w.word} />
      </span>
    </li>
  );
}

/** Forget, then Forget or Keep it; focus follows (to Keep it, back to the
 *  bin, or to Save a word once it's gone). */
function ForgetWord({ id, word }: { id: string; word: string }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const ask = (yes: boolean) => {
    setConfirming(yes);
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(yes ? `[data-keep-word="${id}"]` : `[data-forget-word="${id}"]`)?.focus(),
    );
  };
  if (!confirming) {
    return (
      <Button variant="ghost" size="icon-sm" aria-label={`Forget ${word}`} data-forget-word={id} onClick={() => ask(true)}>
        <Trash2 className="size-3.5" />
      </Button>
    );
  }
  return (
    <span className="flex items-center gap-1">
      <Button
        variant="destructive"
        size="sm"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            if (await saving(deleteWord(id))) document.querySelector<HTMLElement>("#words [data-add-word]")?.focus();
          })
        }
      >
        {pending ? "Forgetting…" : "Forget"}
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Keep it"
        data-keep-word={id}
        disabled={pending}
        onClick={() => ask(false)}
      >
        <X className="size-3.5" />
      </Button>
    </span>
  );
}

/** Saving a word, or changing one. Saving keeps the form open, emptied,
 *  for the next word. */
function WordForm({ book, word, onDone }: { book: WordsBook; word?: SavedWord; onDone: () => void }) {
  const action = word ? keepOnFailure(updateWord.bind(null, word.id)) : addKeepingInput;
  const [state, formAction, pending] = useActionState(action, {});
  const formRef = useRef<HTMLFormElement>(null);
  const reading = book.status === ReadingStatus.READING && book.currentPage ? book.currentPage : null;

  useEffect(() => {
    if (!state.success) return;
    if (word) return onDone();
    formRef.current?.reset();
    formRef.current?.querySelector<HTMLInputElement>("input[name=word]")?.focus();
  }, [state, word, onDone]);

  return (
    <form
      ref={formRef}
      action={formAction}
      onSubmit={submitKeepingInput(formAction)}
      className="grid gap-2"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !pending) {
          e.preventDefault();
          onDone();
        }
      }}
    >
      <input type="hidden" name="bookId" value={book.id} />
      <div className="grid gap-2 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_6rem]">
        <Input
          name="word"
          required
          maxLength={WORD_MAX}
          placeholder="Word"
          aria-label="Word"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          defaultValue={word?.word ?? ""}
          autoFocus
        />
        <Input
          name="meaning"
          maxLength={MEANING_MAX}
          placeholder="What it means"
          aria-label="What it means"
          autoComplete="off"
          defaultValue={word?.meaning ?? ""}
        />
        <Input
          name="page"
          type="number"
          min={1}
          max={book.pageCount ?? undefined}
          placeholder="Page"
          aria-label="Page"
          defaultValue={word ? (word.page ?? "") : (reading ?? "")}
        />
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          <Check data-slot="icon" />
          {word ? (pending ? "Saving…" : "Save") : pending ? "Saving…" : "Save word"}
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={onDone}>
          {word ? "Cancel" : "Done"}
        </Button>
      </div>
    </form>
  );
}
