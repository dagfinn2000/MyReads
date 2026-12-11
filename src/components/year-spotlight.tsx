"use client";

import { useState } from "react";
import Link from "next/link";
import { Sparkles, X } from "lucide-react";
import { BookCover } from "@/components/book-card";
import { usePreferences } from "@/components/preferences-provider";
import { Button } from "@/components/ui/button";
import { formatNumber } from "@/lib/display";
import { SPOTLIGHT_COOKIE } from "@/lib/year-review";

export interface SpotlightBook {
  id: string;
  title: string;
  authors: string[];
  coverUrl: string | null;
}

/**
 * The card at the top of Stats through December and January that says the
 * year's review is ready (lib/year-review.ts spotlightYear): a fan of the
 * year's best books, its two big numbers, and a way into the story or the
 * page. Put away with the X, it stays away for that year in this browser.
 */
export function YearSpotlight({
  year,
  current,
  books,
  pages,
  bookWord,
  covers,
}: {
  year: number;
  /** The year is still under way (December). */
  current: boolean;
  books: number;
  pages: number;
  bookWord: "finished" | "read";
  covers: SpotlightBook[];
}) {
  const prefs = usePreferences();
  const [shown, setShown] = useState(true);
  if (!shown) return null;
  const fmt = (n: number) => formatNumber(n, prefs);
  const href = `/stats/year/${year}`;
  const mid = (covers.length - 1) / 2;

  function putAway() {
    // Until the end of January, when the card stops showing anyway.
    document.cookie = `${SPOTLIGHT_COOKIE}=${year}; Max-Age=${60 * 60 * 24 * 70}; path=/; SameSite=Lax`;
    setShown(false);
  }

  return (
    <aside
      aria-label={`${year} in books`}
      className="year-spotlight relative overflow-hidden rounded-xl border bg-card text-card-foreground"
    >
      <div className="relative flex flex-col gap-x-8 gap-y-5 p-5 sm:flex-row sm:items-center sm:pr-12">
        {covers.length > 0 && (
          <div className="relative mx-auto h-28 w-52 shrink-0 sm:mx-0" aria-hidden="true">
            {covers.map((book, i) => (
              <div
                key={book.id}
                className="year-spotlight-cover absolute bottom-0 left-1/2 w-[4.25rem] origin-bottom"
                style={
                  {
                    "--fan": `${(i - mid) * 7}deg`,
                    "--shift": `${(i - mid) * 1.45}rem`,
                    "--i": i,
                    zIndex: i,
                  } as React.CSSProperties
                }
              >
                <BookCover book={book} className="cover-shadow aspect-[2/3] w-full rounded-[3px]" />
              </div>
            ))}
          </div>
        )}
        <div className="grid min-w-0 flex-1 gap-1.5 max-sm:text-center">
          <p className="text-xs font-semibold tracking-[0.18em] text-muted-foreground uppercase">
            {current ? "Your year so far" : "Your year in books"}
          </p>
          <h2 className="font-heading text-2xl font-semibold tracking-tight">
            {current ? `${year} is nearly done` : `${year}, all wrapped up`}
          </h2>
          <p className="text-sm text-muted-foreground">
            {fmt(books)} {books === 1 ? "book" : "books"} {bookWord}
            {pages > 0 && ` and ${fmt(pages)} ${pages === 1 ? "page" : "pages"}`}
            {current ? " so far. " : ". "}
            Play it back as a story, then keep a picture of it.
          </p>
          <div className="mt-2 flex flex-wrap gap-2 max-sm:justify-center">
            <Button asChild size="sm">
              <Link href={`${href}?play`}>
                <Sparkles data-slot="icon" />
                Play your year
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href={href}>See {year} in review</Link>
            </Button>
          </div>
        </div>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="absolute top-2 right-2 text-muted-foreground"
        onClick={putAway}
        aria-label={`Put away the ${year} card`}
        title="Put away"
      >
        <X />
      </Button>
    </aside>
  );
}
