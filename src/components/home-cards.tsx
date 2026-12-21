import Link from "next/link";
import { Flame, Quote, Target, Trophy, UsersRound } from "lucide-react";
import { describePace, unitWord, type GoalPace } from "@/lib/goals";
import { formatDayKey, formatNumber } from "@/lib/display";
import type { GoalUnit } from "@/lib/enums";
import type { StreakSummary } from "@/lib/home";
import type { Preferences } from "@/lib/preferences";
import { fineText } from "@/lib/fine-type";
import { cn } from "@/lib/utils";
import { BookCover } from "@/components/book-card";
import { BookLink } from "@/components/book-link";
import { FriendAvatar } from "@/components/friend-avatar";
import { FriendBookTile, type FriendBook } from "@/components/friend-books";
import { friendHref } from "@/components/friend-header";
import { Card, CardContent } from "@/components/ui/card";

/**
 * The cards a reader can add to Now reading (Arrange › the eye), beside the
 * ones it always had: the year so far, reading days, the books lately
 * finished, a quote for the day and what friends are reading. Each is a
 * small card with a muted heading, like On this day, and reads well at
 * any width the reader gives it.
 */

type FormatPrefs = Pick<Preferences, "numberFormat" | "dateFormat">;

const linkClass = "text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline";

function CardHeading({ icon: Icon, children, href, more }: {
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  children: React.ReactNode;
  href?: string;
  more?: string;
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2 className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
        <Icon className="size-4 shrink-0 self-center text-primary" aria-hidden />
        {children}
      </h2>
      {href && more && (
        <Link href={href} className={linkClass}>
          {more}
        </Link>
      )}
    </div>
  );
}

/** Books and pages finished this year, and this year's goal when there is one. */
export function HomeYearCard({
  year,
  books,
  pages,
  goal,
  prefs,
}: {
  year: number;
  books: number;
  pages: number;
  goal: { target: number; unit: GoalUnit; done: number; pace: GoalPace } | null;
  prefs: FormatPrefs;
}) {
  const fmt = (n: number) => formatNumber(n, prefs);
  const share = goal ? Math.min(1, goal.done / Math.max(1, goal.target)) : 0;
  return (
    <Card size="sm">
      <CardContent className="grid content-start gap-3">
        <CardHeading icon={Target} href="/stats" more="Stats">
          {year} so far
        </CardHeading>
        <dl className="flex flex-wrap gap-x-8 gap-y-2">
          <div className="grid">
            <dt className="text-xs text-muted-foreground">Books finished</dt>
            <dd className="font-heading text-2xl font-semibold tabular-nums">{fmt(books)}</dd>
          </div>
          <div className="grid">
            <dt className="text-xs text-muted-foreground">Pages</dt>
            <dd className="font-heading text-2xl font-semibold tabular-nums">{fmt(pages)}</dd>
          </div>
        </dl>
        {goal ? (
          <div className="grid gap-1.5">
            <div
              role="img"
              aria-label={`${fmt(goal.done)} of ${fmt(goal.target)} ${unitWord(goal.unit, goal.target)}`}
              className="h-2 overflow-hidden rounded-full bg-muted"
            >
              <div className="h-full rounded-full bg-primary" style={{ width: `${share * 100}%` }} />
            </div>
            <p className="text-xs text-muted-foreground tabular-nums">
              {fmt(goal.done)} of {fmt(goal.target)} {unitWord(goal.unit, goal.target)} ·{" "}
              {describePace(goal.pace, goal.unit, fmt)}
            </p>
          </div>
        ) : (
          <Link href="/stats" className={cn(linkClass, "justify-self-start")}>
            Set a goal for {year}
          </Link>
        )}
      </CardContent>
    </Card>
  );
}

const WEEKDAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"];

/** The last five weeks as dots, the streak going now and the best one. */
export function HomeStreakCard({ summary, prefs }: { summary: StreakSummary; prefs: FormatPrefs }) {
  const fmt = (n: number) => formatNumber(n, prefs);
  const first = summary.weeks[0]?.[0]?.key;
  const firstDay = first ? new Date(`${first}T12:00:00Z`).getUTCDay() : 1;
  const streak =
    summary.current === 0
      ? "No streak just now"
      : `${fmt(summary.current)} ${summary.current === 1 ? "day" : "days"} in a row`;
  return (
    <Card size="sm">
      <CardContent className="grid content-start gap-3">
        <CardHeading icon={Flame} href="/stats" more="Calendar">
          Reading days
        </CardHeading>
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="grid gap-0.5">
            <p className="font-heading text-lg font-semibold tabular-nums">{streak}</p>
            <p className="text-xs text-muted-foreground tabular-nums">
              {summary.waiting ? "Read today to keep it going · " : ""}
              {fmt(summary.lastThirty)} of the last 30 days · best {fmt(summary.longest)}
            </p>
          </div>
          <table className="streak-dots border-separate border-spacing-1" aria-label="The last five weeks">
            <thead>
              <tr>
                {WEEKDAY_LETTERS.map((_, i) => (
                  <th key={i} scope="col" className="text-[10px] font-normal text-muted-foreground">
                    {WEEKDAY_LETTERS[(firstDay + i) % 7]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {summary.weeks.map((week) => (
                <tr key={week[0].key}>
                  {week.map((day) => (
                    <td key={day.key} className="p-0">
                      <span
                        title={day.ahead ? undefined : formatDayKey(day.key, prefs.dateFormat)}
                        aria-label={
                          day.ahead
                            ? undefined
                            : `${formatDayKey(day.key, prefs.dateFormat)}: ${day.read ? "read" : "no reading"}`
                        }
                        role={day.ahead ? undefined : "img"}
                        className={cn(
                          "block size-3.5 rounded-[4px]",
                          day.read ? "bg-primary" : "bg-muted",
                          day.ahead && "opacity-35",
                          day.today && "ring-2 ring-foreground/40 ring-offset-1 ring-offset-card",
                        )}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

export interface FinishedBook {
  id: string;
  title: string;
  authors: string[];
  coverUrl: string | null;
  dateFinished: Date | null;
}

/** The books finished most lately, as covers in a row. */
export function HomeFinishedCard({ books }: { books: FinishedBook[] }) {
  return (
    <Card size="sm">
      <CardContent className="grid content-start gap-3">
        <CardHeading icon={Trophy} href="/books?shelf=READ&sort=dateFinished" more="All read">
          Lately finished
        </CardHeading>
        {books.length === 0 ? (
          <p className="text-sm text-muted-foreground">Books you finish show up here.</p>
        ) : (
          <ul
            data-focus-inside=""
            className="scroll-row relative grid auto-cols-[4.5rem] grid-flow-col gap-3 overflow-x-auto pb-1"
          >
            {books.map((b) => (
              <li key={b.id}>
                <BookLink bookId={b.id} className="lift-cover block" title={b.title}>
                  <BookCover book={b} className="cover-shadow aspect-[2/3] w-full" />
                  <span aria-hidden="true" className="mt-1.5 line-clamp-2 text-[11px] leading-tight text-muted-foreground">
                    {fineText(b.title)}
                  </span>
                  {!b.coverUrl && <span className="sr-only">{fineText(b.title)}</span>}
                </BookLink>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/** One of the reader's quotes, a different one each day. */
export function HomeQuoteCard({
  quote,
}: {
  quote: { text: string; page: number | null; bookId: string; title: string } | null;
}) {
  return (
    <Card size="sm">
      <CardContent className="grid content-start gap-3">
        <CardHeading icon={Quote} href="/quotes" more="All quotes">
          A quote for today
        </CardHeading>
        {quote ? (
          <figure className="grid gap-1.5">
            <blockquote className="long-text line-clamp-6 border-l-2 border-primary/50 pl-3 text-sm leading-relaxed whitespace-pre-line break-words">
              {fineText(quote.text)}
            </blockquote>
            <figcaption className="pl-3.5 text-xs text-muted-foreground">
              <Link
                href={`/books/${quote.bookId}`}
                className="font-medium text-foreground underline-offset-2 hover:underline"
              >
                {fineText(quote.title)}
              </Link>
              {quote.page != null && <>, page {quote.page}</>}
            </figcaption>
          </figure>
        ) : (
          <p className="text-sm text-muted-foreground">
            Save a line you love from a book’s page, and it turns up here some day.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

/** What friends who share their reading are reading now. */
export function HomeFriendsCard({ friends }: { friends: { username: string; books: FriendBook[] }[] }) {
  const reading = friends.filter((f) => f.books.length > 0);
  return (
    <Card size="sm">
      <CardContent className="grid content-start gap-3">
        <CardHeading icon={UsersRound} href="/friends" more="Friends">
          Friends are reading
        </CardHeading>
        {reading.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {friends.length === 0
              ? "When friends share what they’re reading, it shows up here."
              : "None of your friends is reading anything just now."}
          </p>
        ) : (
          <ul className="grid gap-3">
            {reading.map((f) => (
              <li key={f.username} className="grid gap-2">
                <Link
                  href={friendHref.page(f.username)}
                  prefetch={false}
                  className="flex items-center gap-2 justify-self-start text-sm font-medium underline-offset-2 hover:underline"
                >
                  <FriendAvatar username={f.username} className="size-6 text-[11px]" />
                  {f.username}
                </Link>
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-3">
                  {f.books.map((b) => (
                    <li key={b.id}>
                      <FriendBookTile book={b} reading href={friendHref.book(f.username, b.id)} />
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
