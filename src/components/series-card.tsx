import Link from "next/link";
import { ReadingStatus } from "@/lib/enums";
import { formatNumber } from "@/lib/display";
import type { NumberFormat } from "@/lib/preferences";
import { numberLabel, placeFacts, seriesAnchor, settledInSeries, type SeriesEntry } from "@/lib/series-list";
import { BookLink } from "@/components/book-link";
import { SeriesPlaces } from "@/components/series-places";
import { Card, CardContent } from "@/components/ui/card";
import { fineText } from "@/lib/fine-type";

/**
 * One series on the Series page: its name and author, how much of it is
 * read, a segment of the bar for each book (and each gap), and the books in
 * order with the next one marked. A number the library has no book for
 * gets an empty place, with a link to add it.
 */
export function SeriesCard({
  series,
  prefs,
}: {
  series: SeriesEntry;
  prefs: { numberFormat: NumberFormat };
}) {
  const fmt = (n: number) => formatNumber(n, prefs);
  const { progress: p, next } = series;
  // The book being read, by the library heading's rule ("reading #2"):
  // the lowest-numbered one, re-reads included.
  const reading =
    p.reading === null
      ? undefined
      : series.books.find(
          (b) => b.status === ReadingStatus.READING && b.seriesNumber === p.reading,
        );
  // Asking for numbers only helps when a book still to read has none.
  const settled = settledInSeries(series.books);
  const unnumbered = series.books.some((b) => b.seriesNumber === null && !settled.has(b));
  const href = `/books?series=${encodeURIComponent(series.name)}&group=series`;

  return (
    <Card
      id={seriesAnchor(series.name)}
      className="scroll-mt-20 data-[arrived]:ring-2 data-[arrived]:ring-amber-500/60"
    >
      <CardContent className="grid grid-cols-1 gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold leading-tight wrap-anywhere">
              {/* No prefetching, here or below: see BookLink. */}
              <Link href={href} prefetch={false} className="hover:underline">
                {series.name}
              </Link>
            </h2>
            {series.authors.length > 0 && (
              <p className="text-sm text-muted-foreground">
                {series.authors.slice(0, 2).join(" & ")}
                {series.authors.length > 2 && " and others"}
              </p>
            )}
          </div>
          <p className="text-sm text-muted-foreground tabular-nums">
            {p.total > 0 && p.read === p.total ? (
              <span className="font-medium text-foreground">All read</span>
            ) : (
              <>
                <span className="font-medium text-foreground">{fmt(p.read)}</span> of{" "}
                {fmt(p.total)} read
              </>
            )}
          </p>
        </div>

        <SeriesPlaces places={series.slots.map(placeFacts)} />

        <p className="text-sm text-muted-foreground">
          {reading ? (
            <>
              Reading{" "}
              <BookLink bookId={reading.id} className="font-medium text-foreground hover:underline">
                {numberLabel(reading.seriesNumber)} {fineText(reading.title)}
              </BookLink>{" "}
              now.
            </>
          ) : next ? (
            <>
              Next:{" "}
              <BookLink bookId={next.id} className="font-medium text-foreground hover:underline">
                {numberLabel(next.seriesNumber)} {fineText(next.title)}
              </BookLink>
            </>
          ) : series.state === "finished" ? (
            p.read === p.total ? (
              "Every book you have in this series is read."
            ) : (
              "Nothing left to read in this series."
            )
          ) : unnumbered ? (
            "Give the books series numbers to see which comes next."
          ) : null}
          {p.missing.length > 0 && (
            <span>
              {" "}
              · {p.missing.length === 1 ? "No book for " : "No books for "}
              {p.missing.slice(0, 5).map(numberLabel).join(", ")}
              {p.missing.length > 5 && ` and ${fmt(p.missing.length - 5)} more`}
            </span>
          )}
        </p>
      </CardContent>
    </Card>
  );
}
