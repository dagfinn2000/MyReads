"use client";

import { useState } from "react";
import Link from "next/link";
import { Layers, Search, Shuffle, X } from "lucide-react";
import { findWords, shuffled, wordLetter, type LibraryWord } from "@/lib/words";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addTo } from "@/lib/utils";

/**
 * The Words page's list: every saved word A to Z under its letter, with a
 * search, and Practise, which turns them into flashcards one at a time.
 */
export function WordsList({ words }: { words: LibraryWord[] }) {
  const [query, setQuery] = useState("");
  const [deck, setDeck] = useState<LibraryWord[] | null>(null);
  const found = findWords(words, query);

  const letters = new Map<string, LibraryWord[]>();
  for (const w of found) {
    const l = wordLetter(w.word);
    addTo(letters, l, w);
  }

  if (deck) {
    return (
      <Practice
        deck={deck}
        onReshuffle={() => setDeck(shuffled(deck))}
        onClose={() => {
          setDeck(null);
          // Back on the list, focus goes back to Practise.
          requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-practise]")?.focus());
        }}
      />
    );
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a word, a meaning or a book"
            aria-label="Find a word"
            className="pl-8"
          />
        </div>
        <Button variant="outline" size="sm" disabled={found.length === 0} data-practise onClick={() => setDeck(shuffled(found))}>
          <Layers data-slot="icon" />
          Practise{query.trim() && found.length > 0 ? ` these ${found.length}` : ""}
        </Button>
      </div>

      {found.length === 0 && <p className="text-sm text-muted-foreground">No words match that.</p>}

      <div className="grid gap-6">
        {[...letters].map(([letter, list]) => (
          <section key={letter} aria-labelledby={`letter-${letter}`} className="grid gap-1">
            <h2
              id={`letter-${letter}`}
              className="border-b pb-1 font-serif text-lg font-semibold text-muted-foreground"
            >
              {letter}
            </h2>
            <ul className="grid gap-x-8 sm:grid-cols-2">
              {list.map((w) => (
                <li key={w.id} className="break-inside-avoid py-1.5">
                  <p>
                    <span className="font-serif text-base font-semibold wrap-anywhere">{w.word}</span>
                    {w.meaning && <span className="text-sm text-muted-foreground"> · {w.meaning}</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    <Link
                      href={`/books/${w.book.id}#words`}
                      prefetch={false}
                      className="hover:text-foreground hover:underline"
                    >
                      {w.book.title}
                    </Link>
                    {w.page ? `, p. ${w.page}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

/** One card at a time: the word, then on a tap what it means. */
function Practice({
  deck,
  onReshuffle,
  onClose,
}: {
  deck: LibraryWord[];
  onReshuffle: () => void;
  onClose: () => void;
}) {
  const [at, setAt] = useState(0);
  const [shown, setShown] = useState(false);
  const done = at >= deck.length;
  const card = deck[Math.min(at, deck.length - 1)];
  const next = () => {
    setShown(false);
    setAt((i) => i + 1);
  };

  return (
    <div
      className="grid gap-4"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="flex items-center gap-2">
        <span className="text-sm text-muted-foreground tabular-nums" aria-live="polite">
          {done ? `All ${deck.length} done` : `${at + 1} of ${deck.length}`}
        </span>
        <Button variant="ghost" size="sm" className="ml-auto" onClick={onClose}>
          <X data-slot="icon" />
          Back to the list
        </Button>
      </div>
      <div className="word-card mx-auto grid min-h-64 w-full max-w-xl place-items-center gap-4 rounded-xl border bg-card p-8 text-center shadow-sm">
        {done ? (
          <div className="grid gap-3">
            <p className="font-serif text-2xl font-semibold">That&rsquo;s every card.</p>
            <div className="flex justify-center gap-2">
              <Button
                onClick={() => {
                  onReshuffle();
                  setAt(0);
                  setShown(false);
                }}
              >
                <Shuffle data-slot="icon" />
                Shuffle and go again
              </Button>
              <Button variant="outline" onClick={onClose}>
                Done
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid gap-4">
            <p className="font-serif text-3xl font-semibold wrap-anywhere sm:text-4xl">{card.word}</p>
            {shown ? (
              <div key={card.id} className="grid gap-1 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-300">
                <p className="text-lg wrap-anywhere">{card.meaning ?? <span className="italic text-muted-foreground">No meaning saved</span>}</p>
                <p className="text-sm text-muted-foreground">
                  {card.book.title}
                  {card.page ? `, p. ${card.page}` : ""}
                </p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Say what it means, then turn the card.</p>
            )}
            <div className="flex justify-center gap-2">
              {shown ? (
                <Button onClick={next} autoFocus>
                  Next
                </Button>
              ) : (
                <Button onClick={() => setShown(true)} autoFocus>
                  Turn the card
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
