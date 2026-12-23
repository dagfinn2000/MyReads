import Link from "next/link";
import { ArrowLeft, BookA, FileDown } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getPreferences, signedInUser } from "@/lib/current-user";
import { formatNumber } from "@/lib/display";
import { byWord } from "@/lib/words";
import { WordsList } from "@/components/words-list";
import { WORDS_SHOWN } from "@/lib/page-limits";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";
export const metadata = { title: "Words · MyReads" };

/**
 * Every word saved from every book (lib/words.ts), A to Z like a glossary,
 * each with its meaning and the book it's from. Search, practise them as
 * flashcards, or download them for a flashcard app.
 */
export default async function WordsPage() {
  const { id: userId } = await signedInUser();
  const [prefs, rows, total, books] = await Promise.all([
    getPreferences(),
    // The first WORDS_SHOWN, A to Z (lib/page-limits.ts).
    prisma.bookWord.findMany({
      where: { book: { userId } },
      select: { id: true, word: true, meaning: true, page: true, book: { select: { id: true, title: true } } },
      orderBy: [{ word: "asc" }, { id: "asc" }],
      take: WORDS_SHOWN,
    }),
    prisma.bookWord.count({ where: { book: { userId } } }),
    prisma.book.count({ where: { userId, words: { some: {} } } }),
  ]);
  const words = byWord(rows);

  return (
    <div className="grid grid-cols-1 gap-4">
      <p className="text-sm">
        <Link href="/quotes" className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden />
          Quotes
        </Link>
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Words</h1>
        {words.length > 0 && (
          <span className="text-sm text-muted-foreground tabular-nums">
            {formatNumber(total, prefs)} from {formatNumber(books, prefs)} {books === 1 ? "book" : "books"}
          </span>
        )}
        {words.length > 0 && (
          <span className="ml-auto">
            <Button asChild variant="outline" size="sm">
              <a href="/api/words/flashcards" download title="Every word and its meaning, a tab apart, for Anki, Quizlet or any flashcard app">
                <FileDown data-slot="icon" />
                Download as flashcards
              </a>
            </Button>
          </span>
        )}
      </div>

      {words.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-16 text-center">
          <BookA className="size-10 text-muted-foreground/40" />
          <p className="max-w-prose text-muted-foreground">
            No words yet. Save the words you look up, or love, from the Words card on any book&rsquo;s
            page, with what they mean and where they were.
          </p>
        </div>
      ) : (
        <>
          {total > words.length && (
            <p className="text-sm text-muted-foreground">
              The first {formatNumber(words.length, prefs)}, A to Z, are here. The download has every one.
            </p>
          )}
          <WordsList words={words} />
        </>
      )}
    </div>
  );
}
