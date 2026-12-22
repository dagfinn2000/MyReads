import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getPreferences, signedInUser } from "@/lib/current-user";
import { dayKey } from "@/lib/dates";
import { formatShortDay } from "@/lib/display";
import { bingoCells, bingoSummary, cardFor, fillCard, spareSquares } from "@/lib/bingo";
import { bingoEntries, bingoYears } from "@/lib/bingo-query";
import { BingoCard } from "@/components/bingo-card";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Reading bingo · MyReads" };

/**
 * Reading bingo (lib/bingo.ts): a year's card, its squares filled by the
 * books finished that year, with the years to choose from, and ways to
 * swap a square or deal a new card.
 */
export default async function BingoPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id: userId } = await signedInUser();
  const prefs = await getPreferences();
  const thisYear = Number(dayKey(new Date(), prefs.timeZone).slice(0, 4));
  const asked = Number((await searchParams).year);
  const year = Number.isInteger(asked) && asked >= 1900 && asked <= thisYear + 1 ? asked : thisYear;

  const [entries, years] = await Promise.all([
    bingoEntries(userId, year, prefs.timeZone),
    bingoYears(userId, thisYear, prefs.timeZone),
  ]);
  const card = cardFor(year, prefs.bingoCards);
  const filled = fillCard(card, entries, year);
  const books = new Set(entries.map((e) => e.book.id)).size;
  const cells = bingoCells(filled, (key) => formatShortDay(key, prefs.dateFormat, false));

  return (
    <div className="grid grid-cols-1 gap-5">
      <p className="text-sm">
        <Link href="/stats" className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden />
          Stats
        </Link>
      </p>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Reading bingo {year}</h1>
        {years.length > 1 && (
          <nav aria-label="Years" className="flex flex-wrap gap-1">
            {years.map((y) => (
              <Link
                key={y}
                href={`/stats/bingo?year=${y}`}
                prefetch={false}
                aria-current={y === year ? "page" : undefined}
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-sm tabular-nums",
                  y === year ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {y}
              </Link>
            ))}
          </nav>
        )}
      </div>
      <div className="grid max-w-2xl gap-4">
        <p className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground">{bingoSummary(filled)}.</span>{" "}
          {books === 0
            ? `Squares fill by themselves as you finish books in ${year}, one book to a square.`
            : `From the ${books === 1 ? "book" : `${books} books`} you finished in ${year}, one book to a square: a book that fits two goes where it’s needed.`}
        </p>
        <BingoCard
          year={year}
          cells={cells}
          lines={filled.lines}
          spare={spareSquares(card)}
          own={String(year) in prefs.bingoCards}
        />
        <p className="text-xs leading-relaxed text-muted-foreground">
          Everyone has the same card for a year until they deal their own or swap a square. Point at
          a square for what counts; a filled one opens its book.
        </p>
      </div>
    </div>
  );
}
