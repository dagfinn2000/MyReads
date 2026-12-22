"use client";

import { useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Check, ChevronRight, EyeOff, Pencil, Search, Trash2, UserPlus, X } from "lucide-react";
import { ReadingStatus } from "@/lib/enums";
import { addCharacter, deleteCharacter, updateCharacter } from "@/lib/actions/characters";
import { keepOnFailure, saving } from "@/lib/save-failure";
import { submitKeepingInput } from "@/lib/submit-form";
import {
  CHARACTER_NAME_MAX,
  CHARACTER_NOTE_MAX,
  findPeople,
  revealedUpTo,
  splitAtPage,
  type Character,
  type ReaderPlace,
} from "@/lib/whos-who";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

const addKeepingInput = keepOnFailure(addCharacter);

/** More than this and the card offers a search. */
const SEARCH_FROM = 8;

export interface WhosWhoBook extends ReaderPlace {
  id: string;
  pageCount: number | null;
}

export interface CarriedOver {
  book: { id: string; title: string; seriesNumber: number | null };
  characters: Character[];
}

/**
 * Who's who on a book's page: the people in it, each with who they are and
 * the page they come in on (lib/whos-who.ts), in book order. On a first
 * read, anyone past the reader's page stays hidden until they get there,
 * unless they ask to see them. For a book in a series, the people of the
 * earlier books are a fold away.
 */
export function WhosWhoCard({
  book,
  characters,
  earlier,
}: {
  book: WhosWhoBook;
  characters: Character[];
  earlier: CarriedOver[];
}) {
  const [adding, setAdding] = useState(false);
  const [showLater, setShowLater] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  // When a form closes, focus goes back to the button that opened it (the
  // one pressed to close it has gone by then).
  const focusNext = useRef<string | null>(null);
  useEffect(() => {
    const selector = focusNext.current;
    if (!selector) return;
    focusNext.current = null;
    document.querySelector<HTMLElement>(`#whos-who ${selector}`)?.focus();
  }, [adding, editing]);
  const upTo = revealedUpTo(book);
  const { shown, later } = splitAtPage(characters, upTo);
  const searching = query.trim() !== "";
  const visible = findPeople(showLater ? [...shown, ...later] : shown, query);
  const laterIds = new Set(later.map((c) => c.id));
  const earlierCount = earlier.reduce((n, b) => n + b.characters.length, 0);
  const empty = characters.length === 0;

  return (
    <Card id="whos-who" className="scroll-mt-20">
      <CardHeader>
        <CardTitle>
          Who&rsquo;s who
          {!empty && <span className="font-normal text-muted-foreground"> · {characters.length}</span>}
        </CardTitle>
        {!adding && (
          <CardAction>
            <Button variant="ghost" size="sm" data-add-person onClick={() => setAdding(true)}>
              <UserPlus data-slot="icon" />
              Add someone
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="grid gap-3">
        {empty && !adding && (
          <p className="max-w-prose text-sm text-muted-foreground">
            Note the people in this book as you meet them: who they are and the page they come in
            on. While you read, anyone further on stays hidden.
          </p>
        )}

        {characters.length > SEARCH_FROM && (
          <div className="relative max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find someone"
              aria-label="Find someone"
              className="pl-8"
            />
          </div>
        )}

        {visible.length > 0 && (
          <ul className="whos-who-list grid divide-y divide-border/60">
            {visible.map((c) =>
              editing === c.id ? (
                <li key={c.id} className="py-2">
                  <CharacterForm
                    book={book}
                    character={c}
                    onDone={() => {
                      focusNext.current = `[data-edit-person="${c.id}"]`;
                      setEditing(null);
                    }}
                  />
                </li>
              ) : (
                <CharacterRow
                  key={c.id}
                  character={c}
                  later={laterIds.has(c.id)}
                  onEdit={() => setEditing(c.id)}
                />
              ),
            )}
          </ul>
        )}
        {searching && visible.length === 0 && (
          <p className="text-sm text-muted-foreground">Nobody by that name{later.length > 0 && !showLater ? " so far" : ""}.</p>
        )}

        {later.length > 0 && (
          <p className="flex items-start gap-2 text-sm text-muted-foreground">
            <EyeOff className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              {showLater
                ? `Showing ${later.length === 1 ? "the one" : `all ${later.length}`} further on than page ${upTo}. `
                : `${later.length} more further on than page ${upTo}, hidden until you get there. `}
              <button
                type="button"
                className="font-medium text-foreground underline-offset-4 hover:underline"
                onClick={() => setShowLater((s) => !s)}
              >
                {showLater ? "Hide them again" : "Show anyway"}
              </button>
            </span>
          </p>
        )}

        {adding && (
          <CharacterForm
            book={book}
            onDone={() => {
              focusNext.current = "[data-add-person]";
              setAdding(false);
            }}
          />
        )}

        {earlierCount > 0 && (
          <details className="group rounded-lg border border-border/60 px-3 py-2">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-medium [&::-webkit-details-marker]:hidden">
              <ChevronRight className="size-4 transition-transform group-open:rotate-90" aria-hidden />
              From earlier in the series
              <span className="font-normal text-muted-foreground">· {earlierCount}</span>
            </summary>
            <div className="grid gap-3 pt-2 pb-1">
              {earlier.map(({ book: b, characters: people }) => (
                <section key={b.id} className="grid gap-1">
                  <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    <Link href={`/books/${b.id}#whos-who`} prefetch={false} className="hover:text-foreground hover:underline">
                      {b.seriesNumber != null ? `Book ${b.seriesNumber} · ` : ""}
                      {b.title}
                    </Link>
                  </h3>
                  <ul className="grid gap-1 text-sm">
                    {people.map((c) => (
                      <li key={c.id}>
                        <span className="font-medium">{c.name}</span>
                        {c.note && <span className="text-muted-foreground"> · {c.note}</span>}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </details>
        )}
      </CardContent>
    </Card>
  );
}

/** A person's monogram, name, who they are and their page. */
function CharacterRow({
  character: c,
  later,
  onEdit,
}: {
  character: Character;
  /** Further on than the reader has got, shown because they asked. */
  later: boolean;
  onEdit: () => void;
}) {
  return (
    <li className="group flex items-start gap-3 py-2" data-later={later || undefined}>
      <span
        aria-hidden
        className="whos-who-initial grid size-8 shrink-0 place-items-center rounded-full bg-muted font-serif text-sm text-muted-foreground"
      >
        {initialOf(c.name)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium wrap-anywhere">{c.name}</p>
        {c.note && <p className="text-sm text-muted-foreground wrap-anywhere">{c.note}</p>}
      </div>
      {c.page != null && (
        <span
          className="flex shrink-0 items-center gap-1 pt-0.5 text-xs text-muted-foreground tabular-nums"
          title={later ? "Further on than you are" : undefined}
        >
          {later && <EyeOff className="size-3" aria-label="Further on than you are" />}
          p. {c.page}
        </span>
      )}
      {/* With a mouse, the buttons come up as the pointer reaches the row
          (or a key reaches a button); on a touch screen they always show. */}
      <span className="flex shrink-0 items-center transition-opacity pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:focus-within:opacity-100">
        <Button variant="ghost" size="icon-sm" aria-label={`Edit ${c.name}`} data-edit-person={c.id} onClick={onEdit}>
          <Pencil className="size-3.5" />
        </Button>
        <DeleteCharacter id={c.id} name={c.name} />
      </span>
    </li>
  );
}

/** The first letter of a name, skipping "the" and quote marks. */
function initialOf(name: string): string {
  const word = name.replace(/^(the|a|an)\s+/i, "").match(/\p{L}|\p{N}/u);
  return word ? word[0].toLocaleUpperCase() : "?";
}

/** Remove, then Remove or Keep them; focus follows (to Keep them, back to
 *  the bin, or to Add someone once they're gone). */
function DeleteCharacter({ id, name }: { id: string; name: string }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const ask = (yes: boolean) => {
    setConfirming(yes);
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(yes ? `[data-keep-person="${id}"]` : `[data-remove-person="${id}"]`)?.focus(),
    );
  };
  if (!confirming) {
    return (
      <Button variant="ghost" size="icon-sm" aria-label={`Remove ${name}`} data-remove-person={id} onClick={() => ask(true)}>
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
            if (await saving(deleteCharacter(id))) {
              document.querySelector<HTMLElement>("#whos-who [data-add-person]")?.focus();
            }
          })
        }
      >
        {pending ? "Removing…" : "Remove"}
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Keep them"
        data-keep-person={id}
        disabled={pending}
        onClick={() => ask(false)}
      >
        <X className="size-3.5" />
      </Button>
    </span>
  );
}

/**
 * Adding someone, or changing them. Adding keeps the form open, emptied,
 * for the next person, with the page the reader is on filled in.
 */
function CharacterForm({
  book,
  character,
  onDone,
}: {
  book: WhosWhoBook;
  character?: Character;
  onDone: () => void;
}) {
  const action = character ? keepOnFailure(updateCharacter.bind(null, character.id)) : addKeepingInput;
  const [state, formAction, pending] = useActionState(action, {});
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const reading = book.status === ReadingStatus.READING && book.currentPage ? book.currentPage : null;

  // A change closes the form; an addition empties it for the next person.
  useEffect(() => {
    if (!state.success) return;
    if (character) return onDone();
    formRef.current?.reset();
    formRef.current?.querySelector<HTMLInputElement>("input[name=name]")?.focus();
  }, [state, character, onDone]);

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
          name="name"
          required
          maxLength={CHARACTER_NAME_MAX}
          placeholder="Name"
          aria-label="Name"
          autoComplete="off"
          defaultValue={character?.name ?? ""}
          autoFocus
        />
        <Input
          name="note"
          maxLength={CHARACTER_NOTE_MAX}
          placeholder="Who they are"
          aria-label="Who they are"
          autoComplete="off"
          defaultValue={character?.note ?? ""}
        />
        <Input
          id={`${id}-page`}
          name="page"
          type="number"
          min={1}
          max={book.pageCount ?? undefined}
          placeholder="Page"
          aria-label="Page they come in on"
          defaultValue={character ? (character.page ?? "") : (reading ?? "")}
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
          {character ? (pending ? "Saving…" : "Save") : pending ? "Adding…" : "Add"}
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={onDone}>
          {character ? "Cancel" : "Done"}
        </Button>
      </div>
    </form>
  );
}
