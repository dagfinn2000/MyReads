import type { Book } from "@prisma/client";
import { BookFormat, BookOwnership, ReadingStatus } from "@/lib/enums";
import {
  ArrowLeftRight,
  CalendarClock,
  Gift,
  HandHeart,
  Heart,
  type LucideIcon,
} from "lucide-react";
import type { FinishSoon } from "@/lib/finish-by";
import { BookLink } from "@/components/book-link";
import { CoverImage } from "@/components/cover-image";
import { CoverStickers } from "@/components/cover-stickers";
import { MissingCover } from "@/components/missing-cover";
import { Badge } from "@/components/ui/badge";
import { Stars } from "@/components/stars";
import { StatusBadge } from "@/components/status-badge";
import {
  FORMAT_LABELS,
  OWNERSHIP_BADGE_LABELS,
  OWNERSHIP_LABELS,
  formatDate,
  formatNumber,
  type FormatPrefs,
} from "@/lib/display";
import { MOOD_CHIP, bookMoods, type CustomMood } from "@/lib/moods";
import { MoodIcon } from "@/components/mood-icon";
import { coverArt } from "@/lib/cover-art";
import { dustGrain, stoppedAt, stoppedNote, type StoppedAt } from "@/lib/shelf-wear";
import { coverAt, coverSrcSet, hasCoverCopies } from "@/lib/cover-src";
import type { LibraryDisplay } from "@/lib/library-view";
import { cn } from "@/lib/utils";
import { fineText } from "@/lib/fine-type";

/** Cover image, or a stand-in when the book has none.
 *  Lazy by default — grids request hundreds of covers at once, and the
 *  below-the-fold ones shouldn't compete with the visible page. The detail
 *  page passes `loading="eager"` for its above-the-fold hero cover. */
export function BookCover({
  book,
  className,
  loading = "lazy",
  flightTarget,
  tilt = false,
  reading,
  wear,
  wearTitle = true,
  stickers,
  freshStickers,
  stopped,
  gilt = false,
}: {
  book: Pick<Book, "title" | "coverUrl"> & { authors?: string[] };
  className?: string;
  loading?: "eager" | "lazy";
  /** The book's id, on the book page's own cover: where a cover clicked
   *  elsewhere flies to (lib/cover-flight.ts). */
  flightTarget?: string;
  /** Tilts toward the pointer and catches the light
   *  (components/cover-tilt.tsx). */
  tilt?: boolean;
  /** Where the reader is, for a book being read: a bookmark ribbon hangs
   *  down the cover to there (ProgressRibbon). */
  reading?: ReadingAt | null;
  /** Its shelf wear (lib/shelf-wear.ts): dust and wear drawn over the
   *  cover, and what they mean under the pointer unless `wearTitle` is
   *  false (where the link around it names the book that way). */
  wear?: CoverWear;
  wearTitle?: boolean;
  /** Stickers pinned on it (components/cover-stickers.tsx), and any pinned
   *  just now, which press on. */
  stickers?: readonly string[];
  freshStickers?: readonly string[];
  /** Where it was put down, for a book the reader stopped reading: its top
   *  corner is folded down to keep the place (DogEar). */
  stopped?: StoppedAt | null;
  /** Gilded edges, for a book rated five stars (giltEdged). */
  gilt?: boolean;
}) {
  const worn = !!wear && (!!wear.dust || !!wear.worn);
  return (
    <div
      className={cn("book-cover relative overflow-hidden rounded-md bg-muted", className)}
      data-cover-for={flightTarget}
      data-tilt={tilt ? "" : undefined}
      data-gilt={gilt ? "" : undefined}
      title={worn && wearTitle && wear.wearNote ? wear.wearNote : undefined}
    >
      {book.coverUrl ? (
        <CoverImage
          // A new picture gets a fresh try.
          key={book.coverUrl}
          title={book.title}
          author={book.authors?.[0]}
          src={book.coverUrl}
          // A cached cover comes in smaller copies (lib/cover-src.ts): the
          // browser takes the one its box needs, measured from the page
          // ("auto"; 10rem where that isn't understood). The book page's own
          // cover, loaded at once, keeps the original.
          srcSet={loading === "lazy" ? coverSrcSet(book.coverUrl) : undefined}
          sizes={loading === "lazy" && hasCoverCopies(book.coverUrl) ? "auto, 10rem" : undefined}
          alt={`Cover of ${book.title}`}
          loading={loading}
          decoding="async"
          className="h-full w-full object-cover"
        />
      ) : (
        <MissingCover title={book.title} author={book.authors?.[0]} />
      )}
      {worn && (
        <span
          className="cover-wear"
          data-dust={wear.dust || undefined}
          data-worn={wear.worn || undefined}
          data-grain={dustGrain(book.title)}
          aria-hidden="true"
        />
      )}
      {gilt && <span className="cover-gilt" aria-hidden="true" />}
      {stickers && stickers.length > 0 && (
        <CoverStickers title={book.title} stickers={stickers} fresh={freshStickers} />
      )}
      {stopped && <DogEar at={stopped} />}
      {reading && <ProgressRibbon at={reading} />}
    </div>
  );
}

/** Whether a book's edges are gilded: rated five stars, the most there is
 *  (ratings are kept in half stars). "Gilt edges" in Preferences
 *  (`data-gilt-edges` on <html>) hides them, and globals.css "Gilt edges"
 *  draws them. */
export function giltEdged(book: { rating?: number | null }): boolean {
  return book.rating === 10;
}

/** A book's shelf wear as cards carry it (lib/shelf-wear.ts): dust and
 *  wear from 0 to 3, and what they mean. */
export type CoverWear = { dust?: number; worn?: number; wearNote?: string };

/** How far into a book the reader is: a page of so many. */
export type ReadingAt = { page: number; of: number };

/**
 * The top corner of a book the reader stopped reading, folded down to keep
 * the place for another go: the flap of the cover, its pale inside showing,
 * lies across the cover with a soft shadow under it, and the first page
 * shows in the corner it left (globals.css, "Dog-ears"). It lifts a little
 * under the pointer while animations are allowed. "Dog-eared corners" in
 * Preferences (`data-dog-ears` on <html>) hides it.
 */
function DogEar({ at }: { at: StoppedAt }) {
  return <span className="cover-dogear" title={stoppedNote(at)} aria-hidden="true" />;
}

/**
 * A satin bookmark ribbon on a book being read: it comes out of the top of
 * the book near the fore-edge and hangs down the cover as far as the reader
 * has got, from a short tail at the start to the foot of the cover at the
 * end, with a forked tip (globals.css, "Bookmark ribbons"). Its colour, or
 * the plain bar under the cover in its place, follows "Reading progress on
 * covers" in Preferences (`data-ribbon` on <html>). The exact page shows
 * under the pointer; the bar beside it, when there is one, says it to
 * screen readers as it always did.
 */
function ProgressRibbon({ at }: { at: ReadingAt }) {
  const share = at.of > 0 ? Math.min(Math.max(at.page / at.of, 0), 1) : 0;
  return (
    <span
      className="cover-ribbon"
      style={{ "--ribbon-at": share.toFixed(3) } as React.CSSProperties}
      title={`Page ${at.page} of ${at.of}`}
      aria-hidden="true"
    />
  );
}

/**
 * A soft wash of a book's cover colours behind the top of its page: the
 * cover itself, stretched across the page width, blurred until only its
 * colours are left, and faded out downwards (globals.css, `.book-backdrop`).
 * A book without a cover image gets its drawn cover's colour instead, unless
 * drawn covers are off. "Behind a book's page: Nothing" in Preferences hides
 * it, through `data-book-backdrop` on <html>.
 */
export function BookBackdrop({ book }: { book: Pick<Book, "title" | "coverUrl"> }) {
  if (book.coverUrl) {
    return (
      <div className="book-backdrop" aria-hidden="true">
        {/* Blurred to its colours, so the smallest copy does. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={coverAt(book.coverUrl, 160)} alt="" decoding="async" />
      </div>
    );
  }
  const art = coverArt(book.title);
  return (
    <div
      className="book-backdrop"
      data-drawn=""
      aria-hidden="true"
      style={
        {
          "--cover-hue": art.hue,
          "--cover-sat": `${art.saturation}%`,
          "--cover-light": `${art.lightness}%`,
        } as React.CSSProperties
      }
    />
  );
}

/** The slice of a Book the library grid actually renders. The books page
 *  fetches exactly this (plus its sort keys) instead of full rows, so large
 *  text fields (description, review, searchText) never reach the client. */
export type BookCardBook = Pick<
  Book,
  | "id"
  | "title"
  | "authors"
  | "coverUrl"
  | "status"
  | "rating"
  | "currentPage"
  | "pageCount"
  | "seriesName"
  | "seriesNumber"
> & {
  /** One of the reader's own statuses (lib/statuses.ts). */
  statusKey?: string | null;
  /** True when an unreturned loan exists. Passed as a flag rather than the
   *  loan rows so the grid payload stays the card's fields only. */
  lentOut?: boolean;
  /** Lent out and past the day it was due back. */
  overdue?: boolean;
  /** A finish-by day close by, or past (lib/finish-by.ts). */
  finishSoon?: FinishSoon;
  /** For the details the View menu can add: an ownership badge, and a list
   *  row's date. */
  ownership?: BookOwnership;
  createdAt?: Date;
  dateFinished?: Date | null;
  /** Pinned on its cover (lib/stickers.ts); left out when there are none. */
  stickers?: string[];
  /** Sent only when the View menu shows them: the year it came out, its
   *  format, moods, genres and tags, and the reader's own fields as
   *  "Name: value" lines. */
  publishedYear?: string | null;
  format?: BookFormat;
  moods?: string[];
  tags?: string[];
  fieldLines?: string[];
} & CoverWear;

/** Which details a card or row shows (the library's View menu). */
export type CardDetails = Pick<
  LibraryDisplay,
  | "showRating"
  | "showStatus"
  | "showSeries"
  | "showOwnership"
  | "rowDate"
  | "showPageCount"
  | "density"
  | "showAuthor"
  | "showPublished"
  | "showFormat"
  | "showMoods"
  | "showTags"
>;

/** What a card reads from Preferences: the formats its dates and numbers
 *  are written in, and the reader's own moods. */
export type CardPrefs = FormatPrefs & { customMoods?: CustomMood[] };

const ALL_DETAILS: CardDetails = {
  showRating: true,
  showStatus: true,
  showSeries: true,
  showOwnership: false,
  rowDate: "none",
  showPageCount: false,
  density: "cosy",
  showAuthor: true,
  showPublished: false,
  showFormat: false,
  showMoods: false,
  showTags: false,
};

/** Most moods or tags a card shows; the book page has the rest. */
const CHIPS_SHOWN = 3;

/** Reading progress as 0–1 while a book is being read, else null. */
function readingProgress(book: BookCardBook): number | null {
  const at = readingAt(book);
  return at ? Math.min(at.page / at.of, 1) : null;
}

/** The page a book being read is at, of how many; null for any other
 *  book, or one without both numbers. */
export function readingAt(
  book: Pick<Book, "status" | "currentPage" | "pageCount">,
): ReadingAt | null {
  return book.status === ReadingStatus.READING && book.currentPage != null && book.pageCount
    ? { page: book.currentPage, of: book.pageCount }
    : null;
}

// The badges below wear a pale tint of their own colour, so their text
// reads at 4.5:1 whatever the card under them is (Delft's cards are blue).
function LentBadge({ overdue }: { overdue?: boolean }) {
  return overdue ? (
    <Badge
      variant="outline"
      className="border-red-400 bg-red-50 text-[10px] text-red-700 dark:border-red-700 dark:bg-red-950 dark:text-red-300"
      title="Lent out, and past the day it was due back"
    >
      <HandHeart className="size-3" />
      Overdue
    </Badge>
  ) : (
    <Badge
      variant="outline"
      className="border-amber-400 bg-amber-50 text-[10px] text-amber-700 dark:bg-amber-950 dark:text-amber-300"
      title="Lent out"
    >
      <HandHeart className="size-3" />
      Lent
    </Badge>
  );
}

/** "By Fri 21 Nov", or "Late" once the finish-by day has gone. */
function FinishSoonBadge({ soon }: { soon: FinishSoon }) {
  return soon.late ? (
    <Badge
      variant="outline"
      className="border-rose-400 bg-rose-50 text-[10px] text-rose-700 dark:border-rose-700 dark:bg-rose-950 dark:text-rose-300"
      title={`Past its finish-by day, ${soon.day}`}
    >
      <CalendarClock className="size-3" />
      Late
    </Badge>
  ) : (
    <Badge
      variant="outline"
      className="border-amber-400 bg-amber-50 text-[10px] text-amber-700 dark:bg-amber-950 dark:text-amber-300"
      title={`To finish by ${soon.day}`}
    >
      <CalendarClock className="size-3" />
      By {soon.day}
    </Badge>
  );
}

const OWNERSHIP_ICONS: Record<Exclude<BookOwnership, "OWNED">, LucideIcon> = {
  WISHLIST: Heart,
  BORROWED: ArrowLeftRight,
  GIVEN_AWAY: Gift,
};

/** Wishlist, Borrowed or Given away. Owned is the usual case and gets no
 *  badge, so the ones worth noticing stand out. */
function OwnershipBadge({ ownership }: { ownership: BookOwnership }) {
  if (ownership === BookOwnership.OWNED) return null;
  const Icon = OWNERSHIP_ICONS[ownership];
  return (
    <Badge
      variant="outline"
      className="text-[10px] text-muted-foreground"
      title={OWNERSHIP_LABELS[ownership]}
    >
      <Icon className="size-3" aria-hidden="true" />
      {OWNERSHIP_BADGE_LABELS[ownership]}
    </Badge>
  );
}

function seriesLabel(book: BookCardBook): string {
  return `${book.seriesName}${book.seriesNumber != null ? ` #${book.seriesNumber}` : ""}`;
}

/** A card's or row's line of facts: the date added or finished, the page
 *  count, the year it came out and an ebook's or audiobook's format, as
 *  the View menu asks. Empty when there is nothing to show (a date
 *  finished for a book not finished, say). */
export function cardFacts(book: BookCardBook, details: CardDetails, formatPrefs?: FormatPrefs): string {
  const facts: string[] = [];
  if (details.rowDate === "added" && book.createdAt) {
    facts.push(`Added ${formatDate(book.createdAt, formatPrefs)}`);
  }
  if (details.rowDate === "finished" && book.dateFinished) {
    facts.push(`Finished ${formatDate(book.dateFinished, formatPrefs)}`);
  }
  if (details.showPageCount && book.pageCount) {
    facts.push(`${formatNumber(book.pageCount, formatPrefs)} pages`);
  }
  if (details.showPublished && book.publishedYear) facts.push(book.publishedYear);
  if (details.showFormat && book.format && book.format !== BookFormat.PHYSICAL) {
    facts.push(FORMAT_LABELS[book.format]);
  }
  return facts.join(" · ");
}

/** A book's moods and tags as small chips, the first few of each, as the
 *  View menu asks. Moods on the smallest covers are their icons alone,
 *  each named by its tooltip and to screen readers. */
function DetailChips({
  book,
  details,
  prefs,
  compact,
  className,
}: {
  book: BookCardBook;
  details: CardDetails;
  prefs?: CardPrefs;
  compact?: boolean;
  className?: string;
}) {
  const moods = details.showMoods && book.moods?.length ? bookMoods(book.moods, { customMoods: prefs?.customMoods ?? [] }).slice(0, CHIPS_SHOWN) : [];
  const tags = details.showTags && book.tags?.length ? book.tags.slice(0, CHIPS_SHOWN) : [];
  if (moods.length === 0 && tags.length === 0) return null;
  return (
    <span className={cn("card-chips flex min-w-0 flex-wrap gap-1", className)}>
      {moods.map((m) =>
        compact ? (
          <span key={m.key} title={m.name} className={cn("mood-chip inline-flex size-5 items-center justify-center rounded-full", MOOD_CHIP[m.color])}>
            <MoodIcon mood={m} className="size-3" />
            <span className="sr-only">{m.name}</span>
          </span>
        ) : (
          <Badge key={m.key} className={cn("mood-chip h-5 max-w-full gap-1 px-1.5 text-[10px]", MOOD_CHIP[m.color])}>
            <MoodIcon mood={m} className="size-3" />
            <span className="truncate">{m.name}</span>
          </Badge>
        ),
      )}
      {tags.map((t) => (
        <Badge key={t} variant="outline" className="h-5 max-w-full px-1.5 text-[10px] font-normal text-muted-foreground">
          <span className="truncate">{t}</span>
        </Badge>
      ))}
    </span>
  );
}

/** Padding inside a card, by density and cover size. */
const CARD_PADDING: Record<CardDetails["density"], [compact: string, roomy: string]> = {
  snug: ["gap-1 p-1.5", "gap-1.5 p-2"],
  cosy: ["gap-1.5 p-2", "gap-2 p-3"],
  roomy: ["gap-2 p-2.5", "gap-2.5 p-4"],
};

/** Padding inside a list row, by density. */
const ROW_PADDING: Record<CardDetails["density"], string> = {
  snug: "gap-2.5 p-1.5",
  cosy: "gap-3 p-2",
  roomy: "gap-4 p-3",
};

/**
 * One line per book for the library's list layout: a small cover, title,
 * author and series, then rating and badges on the right. For long
 * libraries, where scanning titles beats scanning covers.
 */
export function BookRow({
  book,
  details = ALL_DETAILS,
  formatPrefs,
}: {
  book: BookCardBook;
  details?: CardDetails;
  /** The reader's date and number formats, for the date and page count
   *  line. Passed in so this file stays free of hooks: server pages import
   *  BookCover from it. */
  formatPrefs?: CardPrefs;
}) {
  const progress = readingProgress(book);
  const facts = [cardFacts(book, details, formatPrefs), ...(book.fieldLines ?? [])].filter(Boolean).join(" · ");
  return (
    <BookLink
      bookId={book.id}
      className={cn(
        "surface lift group flex items-center rounded-lg border bg-card shadow-(--surface-shadow) transition-colors hover:border-ring/60",
        ROW_PADDING[details.density],
      )}
    >
      <BookCover
        book={book}
        className="aspect-[2/3] w-10 shrink-0"
        reading={readingAt(book)}
        stopped={stoppedAt(book)}
        gilt={giltEdged(book)}
        wear={book}
      />
      <div className="grid min-w-0 flex-1 gap-0.5">
        <p className="truncate font-heading text-sm font-medium group-hover:underline">
          {fineText(book.title)}
        </p>
        {(details.showAuthor || (details.showSeries && book.seriesName)) && (
          <p className="truncate text-xs text-muted-foreground">
            {details.showAuthor && fineText(book.authors.join(", "))}
            {details.showSeries && book.seriesName && (
              <span className="italic text-muted-foreground">
                {details.showAuthor && " · "}
                {fineText(seriesLabel(book))}
              </span>
            )}
          </p>
        )}
        {facts && <p className="truncate text-xs text-muted-foreground tabular-nums">{facts}</p>}
        <DetailChips book={book} details={details} prefs={formatPrefs} className="mt-0.5 flex-nowrap overflow-hidden" />
        {progress !== null && (
          <div
            className="cover-bar mt-0.5 h-1 max-w-40 rounded-full bg-muted"
            title={`Page ${book.currentPage} of ${book.pageCount}`}
          >
            <div
              className="bar-grow h-full rounded-full bg-primary/80"
              style={{ width: `${progress * 100}%` }}
            />
          </div>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
        {details.showRating && book.rating ? <Stars value={book.rating} /> : null}
        {details.showOwnership && book.ownership && <OwnershipBadge ownership={book.ownership} />}
        {book.lentOut && <LentBadge overdue={book.overdue} />}
        {book.finishSoon && <FinishSoonBadge soon={book.finishSoon} />}
        {details.showStatus && (
          <StatusBadge status={book.status} statusKey={book.statusKey} className="hidden text-[10px] sm:inline-flex" />
        )}
      </div>
    </BookLink>
  );
}

/** Grid tile for the library view. */
export function BookCard({
  book,
  details = ALL_DETAILS,
  compact = false,
  formatPrefs,
}: {
  book: BookCardBook;
  details?: CardDetails;
  /** Small covers: tighter padding, no author line. */
  compact?: boolean;
  /** For the facts line and moods the View menu can add. */
  formatPrefs?: CardPrefs;
}) {
  const progress = readingProgress(book);
  const facts = cardFacts(book, details, formatPrefs);

  return (
    <BookLink
      bookId={book.id}
      className={cn(
        "surface lift group flex flex-col rounded-lg border bg-card shadow-(--surface-shadow) transition-colors hover:border-ring/60",
        CARD_PADDING[details.density][compact ? 0 : 1],
      )}
    >
      <BookCover
        book={book}
        className="aspect-[2/3] w-full"
        tilt
        reading={readingAt(book)}
        stopped={stoppedAt(book)}
        gilt={giltEdged(book)}
        wear={book}
        stickers={book.stickers}
      />
      {progress !== null && (
        <div
          className="cover-bar -mt-1 h-1.5 rounded-full bg-muted"
          title={`Page ${book.currentPage} of ${book.pageCount}`}
        >
          <div
            className="bar-grow h-full rounded-full bg-primary/80"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
      )}
      <div className="flex flex-1 flex-col gap-1">
        <p
          className={cn(
            "book-title-line line-clamp-2 font-heading font-medium group-hover:underline",
            compact ? "text-xs" : "text-sm",
          )}
        >
          {fineText(book.title)}
        </p>
        {!compact && details.showAuthor && (
          <p className="line-clamp-1 text-xs text-muted-foreground">
            {fineText(book.authors.join(", "))}
          </p>
        )}
        {details.showSeries && book.seriesName && (
          <p className="line-clamp-1 text-xs italic text-muted-foreground">
            {fineText(seriesLabel(book))}
          </p>
        )}
        {facts && <p className="line-clamp-2 text-[11px] leading-snug text-muted-foreground tabular-nums">{facts}</p>}
        {book.fieldLines?.map((line) => (
          <p key={line} className="line-clamp-1 text-[11px] leading-snug text-muted-foreground">
            {fineText(line)}
          </p>
        ))}
        <DetailChips book={book} details={details} prefs={formatPrefs} compact={compact} className="pt-0.5" />
        {/* flex-wrap: on narrow cards the badge drops below the stars
            instead of overflowing the card. */}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-1 pt-1">
          {details.showRating && book.rating ? <Stars value={book.rating} /> : <span />}
          <span className="flex min-w-0 max-w-full flex-wrap items-center gap-1">
            {details.showOwnership && book.ownership && (
              <OwnershipBadge ownership={book.ownership} />
            )}
            {book.lentOut && <LentBadge overdue={book.overdue} />}
            {book.finishSoon && <FinishSoonBadge soon={book.finishSoon} />}
            {details.showStatus && (
              <StatusBadge status={book.status} statusKey={book.statusKey} className="text-[10px]" />
            )}
          </span>
        </div>
      </div>
    </BookLink>
  );
}

/** "Covers only": the cover and title with no frame, details or badges. */
export function BookCoverTile({ book, compact = false }: { book: BookCardBook; compact?: boolean }) {
  const progress = readingProgress(book);
  return (
    <BookLink bookId={book.id} className="lift-cover group flex flex-col gap-1.5">
      <BookCover
        book={book}
        className="cover-shadow aspect-[2/3] w-full"
        tilt
        reading={readingAt(book)}
        stopped={stoppedAt(book)}
        gilt={giltEdged(book)}
        wear={book}
        stickers={book.stickers}
      />
      {progress !== null && (
        <div
          className="cover-bar h-1 rounded-full bg-muted"
          title={`Page ${book.currentPage} of ${book.pageCount}`}
        >
          <div
            className="bar-grow h-full rounded-full bg-primary/80"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
      )}
      <p
        className={cn(
          "book-title-line line-clamp-2 font-heading text-muted-foreground group-hover:text-foreground group-hover:underline",
          compact ? "text-[11px]" : "text-xs",
        )}
      >
        {fineText(book.title)}
      </p>
    </BookLink>
  );
}

/** "Bookshelf": just the cover, standing on the shelf its slot draws
 *  (globals.css). The title shows on hover and to screen readers. */
export function BookOnShelf({ book }: { book: BookCardBook }) {
  const byline = book.authors.length ? ` by ${book.authors.join(", ")}` : "";
  const note = book.wearNote ? `\n${book.wearNote}` : "";
  return (
    <BookLink bookId={book.id} className="lift-cover block" title={`${book.title}${byline}${note}`}>
      <BookCover
        book={book}
        className="cover-shadow aspect-[2/3] w-full"
        tilt
        reading={readingAt(book)}
        stopped={stoppedAt(book)}
        gilt={giltEdged(book)}
        wear={book}
        wearTitle={false}
        stickers={book.stickers}
      />
      <span className="sr-only">{fineText(book.title)}</span>
    </BookLink>
  );
}
