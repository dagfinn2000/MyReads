import Link from "next/link";
import { GoalUnit } from "@/lib/enums";
import {
  ArrowLeft,
  BookCheck,
  ChevronLeft,
  ChevronRight,
  FileText,
  Quote as QuoteIcon,
  Repeat,
  Star,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { inStatsTurn } from "@/lib/stats-turns";
import type { Preferences } from "@/lib/preferences";
import { DAY_MS, dayKey } from "@/lib/dates";
import { formatDate, formatDayKey, formatNumber } from "@/lib/display";
import { formatLength } from "@/lib/progress-units";
import { describePace, goalPace, unitWord, yearClock } from "@/lib/goals";
import {
  goalReadingDays,
  monthlyProgress,
  monthsMet,
  progressIn,
  todayRead,
} from "@/lib/goal-progress";
import { challengeHref } from "@/lib/challenges";
import { challengeBooksFor } from "@/lib/challenges-query";
import { minutesInWindow } from "@/lib/reading-time";
import { buildPasses, countWindow, ruleNotes, tally } from "@/lib/stats-count";
import { yearWindow } from "@/lib/stats-period";
import { sameDayLastYear } from "@/lib/year-versus";
import { buildCalendar } from "@/lib/reading-calendar";
import { dailyGoalTarget, goalMetDays } from "@/lib/daily-goal";
import { allMoods, bookMoods } from "@/lib/moods";
import {
  FIRST_YEAR,
  FORMAT_WORDS,
  LAST_YEAR,
  pickYearQuote,
  versusText,
  yearAuthors,
  yearFormats,
} from "@/lib/year-review";
import { aspectSummaries } from "@/lib/rating-breakdown";
import {
  dayMinuteTotals,
  dayPageTotals,
  loadStatsInputs,
  minutesByDayForUser,
  type StatsBook,
} from "@/lib/stats-query";
import { BookCover } from "@/components/book-card";
import { GoldMedal } from "@/components/gold-medal";
import { Bar, MoodBar, StatCard } from "@/components/stat-blocks";
import { ReadingHeatmap } from "@/components/reading-heatmap";
import { QuoteCardButton } from "@/components/quote-card-dialog";
import { InkWatcher } from "@/components/ink-stats";
import { StarGraphic, Stars } from "@/components/stars";
import { YearShelf } from "@/components/year-shelf";
import { YearStoryButton } from "@/components/year-story";
import {
  favouriteAuthor,
  hasStory,
  type WrappedBook,
  type WrappedFinish,
  type YearWrapped,
} from "@/lib/year-wrapped";
import { friendHref } from "@/components/friend-header";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { fineText } from "@/lib/fine-type";

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/** One finished pass through a book, in the review year. */
interface Finish {
  book: StatsBook;
  dateStarted: Date | null;
  dateFinished: Date;
  /** The finish day, "YYYY-MM-DD" in the reader's zone. */
  day: string;
  rating: number | null;
  isReread: boolean;
}

/** A friend's year, as their own page shows it (friends/[username]/year). */
export interface FriendYear {
  username: string;
}

/**
 * A year's wrap-up: everything finished that year — current passes on READ
 * books plus archived re-reads — turned into highlights, distributions, and
 * a top-rated shelf. The reader's own (stats/year/[year], linked from the
 * per-year bars on Stats) or a friend's who shares theirs
 * (friends/[username]/year/[year]). What counts follows the owner's "What
 * counts" settings, as on their Stats.
 *
 * A friend's year leaves out what's only the owner's business: goals and
 * challenges, books put down, lending, quotes and notes, and which books
 * were read on which day. Its books lead to the friend's book pages, which
 * the same switch opens (lib/shelf-sharing.ts canSeeFriendBook).
 */
type YearReviewProps = {
  ownerId: string;
  year: number;
  /** The owner's counting rules and zone, shown the viewer's way (dates,
   *  numbers, stars); ratingStyle "off" hides ratings. */
  prefs: Preferences;
  friend?: FriendYear | null;
  /** The reader's own year: the control that shares it with friends. */
  share?: React.ReactNode;
};

export async function YearReview(props: YearReviewProps) {
  // In the owner's Stats turn (lib/stats-turns.ts), counting and all: a
  // friend's year reads the friend's whole library.
  return inStatsTurn(props.ownerId, () => yearReview(props));
}

async function yearReview({ ownerId: userId, year, prefs, friend = null, share }: YearReviewProps) {
  const own = friend === null;
  const ratings = prefs.ratingStyle !== "off";
  const fmt = (n: number) => formatNumber(n, prefs);
  const bookHref = (id: string) => (own ? `/books/${id}` : friendHref.book(friend.username, id));
  const yearHref = (y: number) => (own ? `/stats/year/${y}` : friendHref.year(friend.username, y));
  /** "to you", or to the friend whose year it is. */
  const to = own ? "to you" : `to ${friend.username}`;

  // Fetch everything and slice by year in JS, with the same counting the
  // stats page uses (lib/stats-count.ts), so the numbers always agree.
  // Quotes, notes and loans are dated by an instant: fetch a day either
  // side of the year and keep the ones whose day, in the reader's zone,
  // falls in it.
  const around = {
    gte: new Date(Date.UTC(year, 0, 1) - DAY_MS),
    lt: new Date(Date.UTC(year + 1, 0, 1) + DAY_MS),
  };
  const inYear = (d: Date) => dayKey(d, prefs.timeZone).startsWith(`${year}-`);
  const [inputs, goals, dayMinutes, challenges, quotes, notesKept, loans] = await Promise.all([
    loadStatsInputs(userId, prefs.timeZone),
    own ? prisma.readingGoal.findMany({ where: { userId, year } }) : [],
    minutesByDayForUser(userId, prefs.timeZone),
    own ? prisma.challenge.findMany({ where: { userId, year }, orderBy: { createdAt: "asc" } }) : [],
    !own ? [] : prisma.quote.findMany({
      where: { book: { userId }, createdAt: around },
      select: {
        id: true,
        text: true,
        page: true,
        createdAt: true,
        book: { select: { id: true, title: true, authors: true, coverUrl: true, pageCount: true } },
      },
    }),
    !own ? [] : prisma.bookNote.findMany({
      where: { book: { userId }, createdAt: around },
      select: { createdAt: true },
    }),
    // Books lent out, and lent to this reader by friends.
    !own ? [] : prisma.loan.findMany({
      where: { lentAt: around, OR: [{ book: { userId } }, { borrowerId: userId }] },
      select: { lentAt: true, borrowerId: true, book: { select: { userId: true } } },
    }),
  ]);
  const goal = goals.find((g) => g.span === "YEAR") ?? null;
  const monthGoal = goals.find((g) => g.span === "MONTH") ?? null;
  // Time from the reading timer this year (without audiobooks when they're
  // left out of the stats).
  const minutesByDay = dayMinuteTotals(dayMinutes, prefs.statsAudiobooks === "out");
  const timeRead = minutesInWindow(minutesByDay, yearWindow(year)).minutes;
  // Pages per day, as the reading calendar counts them. The log has no date
  // bound (deltas need each entry's predecessor), so the year slice comes
  // after.
  const pageTotals = dayPageTotals(inputs.logDays);

  // Every pass that counts in this year: dated finishes (re-reads tagged,
  // see markRereads), plus books put down and pages logged when the "What
  // counts" preferences say so.
  const passes = buildPasses(inputs, prefs, prefs.timeZone);
  const counted = countWindow(passes, yearWindow(year), prefs);
  const totals = tally(counted);
  const notes = ruleNotes(prefs, { putDown: totals.putDown }, fmt);

  // The year before, by the same rules: all of it, or for a year still
  // under way, up to the same day.
  const todayKey = dayKey(new Date(), prefs.timeZone);
  const clock = yearClock(todayKey, year);
  const soFar = clock.when === "current";
  const before =
    clock.when === "future"
      ? null
      : tally(
          countWindow(
            passes,
            soFar ? { from: `${year - 1}-01-01`, to: sameDayLastYear(todayKey) } : yearWindow(year - 1),
            prefs,
          ),
        );
  const versus = (now: number, then: number | undefined) =>
    then === undefined ? null : versusText(now, then, year - 1, soFar, fmt);
  /** Passes that add a book this year: finishes, and books put down when
   *  they count as books. */
  const bookItems = counted.filter((i) => i.books > 0);

  const finishes: Finish[] = bookItems
    .filter((i) => i.pass.kind === "finished")
    .map((i) => ({
      book: i.pass.book,
      dateStarted: i.pass.dateStarted,
      dateFinished: i.pass.date!,
      day: i.pass.day!,
      rating: i.pass.rating,
      isReread: i.isReread,
    }));
  finishes.sort((a, b) => a.dateFinished.getTime() - b.dateFinished.getTime());

  // Books put down this year, dated by their finish date or last log entry.
  const putDown =
    prefs.statsStoppedBooks === "none" || !own
      ? []
      : counted
          .filter((i) => i.pass.kind === "stopped" && i.pass.day?.startsWith(`${year}-`))
          .sort((a, b) => (a.pass.day! < b.pass.day! ? -1 : a.pass.day! > b.pass.day! ? 1 : 0));

  // The reading-log rhythm for this year. Day keys are "YYYY-MM-DD", so
  // slicing by prefix matches the same local-time bucketing the heatmap uses.
  const yearDays = [...pageTotals]
    .filter(([key]) => key.startsWith(`${year}-`))
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));

  // The goals, with the pace while the year is under way: the year's, how
  // many months met their own goal, and the year's challenges.
  const goalContext = {
    passes,
    rules: prefs,
    readingDays: goalReadingDays(
      inputs.logDays,
      dayMinutes,
      new Set(inputs.books.filter((b) => b.format === "AUDIOBOOK").map((b) => b.id)),
      prefs,
    ),
  };
  const goalDone = goal ? progressIn(goal, `${year}-01-01`, `${year}-12-31`, goalContext) : 0;
  const pace = goal
    ? goalPace(
        goalDone,
        goal.target,
        goal.unit,
        clock,
        clock.when === "current" && todayRead(goal, todayKey, goalContext),
      )
    : null;
  const goalMet = pace?.kind === "reached";
  const months = monthGoal && monthsMet(monthlyProgress(monthGoal, year, todayKey, goalContext));
  const challengeBooks = challenges.length
    ? await challengeBooksFor(userId, challenges, prefs, Number(todayKey.slice(0, 4)))
    : new Map<string, unknown[]>();
  const challengeLines = challenges.map((c) => {
    const done = challengeBooks.get(c.id)?.length ?? 0;
    return { id: c.id, name: c.name, target: c.target, done, href: challengeHref(c.query, year) };
  });
  const goalLine = (goal || months || challengeLines.length > 0) && (
    <Card>
      <CardContent className="grid gap-3 pt-0">
        {goal && pace && (
          <div className="flex flex-wrap items-center gap-4">
            {goalMet && <GoldMedal animate className="h-14 w-[42px] shrink-0" />}
            <p className="text-sm">
              <span className="font-semibold tabular-nums">
                {fmt(goalDone)} of {fmt(goal.target)}
              </span>{" "}
              {goal.unit === GoalUnit.DAYS ? "reading days" : unitWord(goal.unit, goal.target)}{" "}
              toward the {year} goal
              {!goal.countRereads && goal.unit !== GoalUnit.DAYS && " (first reads only)"}.{" "}
              {describePace(pace, goal.unit, fmt, formatDayKey(`${year}-01-01`, prefs.dateFormat))}
              {goalMet && " 🎉"}
            </p>
          </div>
        )}
        {monthGoal && months && months.of > 0 && (
          <p className="text-sm">
            <span className="font-semibold tabular-nums">
              {fmt(months.met)} of {fmt(months.of)}
            </span>{" "}
            {months.of === 1 ? "month" : "months"} met the monthly goal of{" "}
            {fmt(monthGoal.target)} {unitWord(monthGoal.unit, monthGoal.target)}.
            {months.met === 12 && " Every single one. 🎉"}
          </p>
        )}
        {challengeLines.length > 0 && (
          <ul className="grid gap-1 text-sm">
            {challengeLines.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-2">
                <Link href={c.href} prefetch={false} className="font-medium hover:underline">
                  {c.name}
                </Link>
                <span className="tabular-nums text-muted-foreground">
                  {fmt(c.done)} of {fmt(c.target)} {c.target === 1 ? "book" : "books"}
                </span>
                {c.done >= c.target && <GoldMedal className="h-5 w-[15px]" />}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );

  const header = (story?: React.ReactNode) => (
    <div className="flex flex-wrap items-center gap-3">
      <Button asChild variant="ghost" size="sm">
        <Link href={own ? "/stats" : friendHref.page(friend.username)}>
          <ArrowLeft data-slot="icon" />
          {own ? "Stats" : friend.username}
        </Link>
      </Button>
      <h1 className="text-2xl font-semibold tracking-tight">
        {own ? `${year} in books` : `${friend.username}’s ${year} in books`}
      </h1>
      <span className="ml-auto flex flex-wrap items-center justify-end gap-1">
        {share}
        {story && <span className="mr-2">{story}</span>}
        {year > FIRST_YEAR && (
          <Button asChild variant="ghost" size="icon-sm" title={`${year - 1} in books`}>
            <Link href={yearHref(year - 1)} prefetch={false}>
              <ChevronLeft className="size-4" />
            </Link>
          </Button>
        )}
        {year < LAST_YEAR && (
          <Button asChild variant="ghost" size="icon-sm" title={`${year + 1} in books`}>
            <Link href={yearHref(year + 1)} prefetch={false}>
              <ChevronRight className="size-4" />
            </Link>
          </Button>
        )}
      </span>
    </div>
  );

  if (counted.length === 0 && yearDays.length === 0) {
    return (
      <div className="grid grid-cols-1 gap-6">
        {header()}
        <p className="text-sm text-muted-foreground">
          Nothing finished in {year}. No dated reads landed in this year.
        </p>
        {goalLine}
      </div>
    );
  }

  // Headline numbers.
  const rated = finishes.filter((f) => f.rating != null);
  const avgRating =
    rated.length > 0
      ? rated.reduce((sum, f) => sum + f.rating!, 0) / rated.length / 2
      : null;

  // Highlights.
  const paged = finishes.filter((f) => f.book.pageCount != null);
  const longest = paged.length
    ? paged.reduce((a, b) => (b.book.pageCount! > a.book.pageCount! ? b : a))
    : null;
  const shortest = paged.length
    ? paged.reduce((a, b) => (b.book.pageCount! < a.book.pageCount! ? b : a))
    : null;
  const timed = finishes
    .map((f) => ({
      finish: f,
      days:
        f.dateStarted && f.dateStarted <= f.dateFinished
          ? Math.max(
              1,
              Math.round(
                (f.dateFinished.getTime() - f.dateStarted.getTime()) / DAY_MS,
              ),
            )
          : null,
    }))
    .filter((t): t is { finish: Finish; days: number } => t.days !== null);
  const fastest = timed.length
    ? timed.reduce((a, b) => (b.days < a.days ? b : a))
    : null;
  const first = finishes[0] ?? null;
  const last = finishes[finishes.length - 1] ?? null;

  // Top rated: best pass per book, once per book, top 6.
  const bestByBook = new Map<string, Finish>();
  for (const f of rated) {
    const prev = bestByBook.get(f.book.id);
    if (!prev || f.rating! > prev.rating!) bestByBook.set(f.book.id, f);
  }
  const topRated = [...bestByBook.values()]
    .sort((a, b) => b.rating! - a.rating!)
    .slice(0, 6);

  // Distributions.
  const perMonth = Array.from({ length: 12 }, () => 0);
  for (const i of bookItems) perMonth[Number(i.pass.day!.slice(5, 7)) - 1] += i.books;
  const maxMonth = Math.max(...perMonth);

  const ratingCounts = new Map<number, number>();
  for (const f of rated) {
    ratingCounts.set(f.rating!, (ratingCounts.get(f.rating!) ?? 0) + 1);
  }
  const ratingRows = [...ratingCounts.entries()].sort((a, b) => b[0] - a[0]);
  // The plot, characters and writing of the books finished, each once.
  const aspects = prefs.ratingBreakdown
    ? aspectSummaries([...new Map(finishes.map((f) => [f.book.id, f.book])).values()]).filter(
        (a) => a.count > 0,
      )
    : [];
  const maxRatingCount = ratingRows[0]
    ? Math.max(...ratingRows.map(([, c]) => c))
    : 0;

  const tagCounts = new Map<string, number>();
  for (const i of bookItems) {
    for (const t of i.pass.book.tags) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
  }
  const topTags = [...tagCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const maxTag = topTags[0]?.[1] ?? 0;

  // Moods, over the same books, most common first (as on Stats).
  const moodCounts = new Map<string, number>();
  for (const i of bookItems) {
    for (const m of bookMoods(i.pass.book.moods, prefs)) moodCounts.set(m.key, (moodCounts.get(m.key) ?? 0) + 1);
  }
  const topMoods = allMoods(prefs)
    .filter((m) => moodCounts.has(m.key))
    .sort((a, b) => moodCounts.get(b.key)! - moodCounts.get(a.key)!)
    .slice(0, 8);
  const maxMood = topMoods.length > 0 ? moodCounts.get(topMoods[0].key)! : 0;

  // Authors: how many, how many read for the first time, and the one read
  // most. Every finished pass of every year decides who was new.
  const authors = yearAuthors(
    passes.filter((p) => p.kind === "finished").map((p) => ({ authors: p.book.authors, day: p.day })),
    year,
  );
  // Formats, once there's more than one.
  const formats = yearFormats(finishes.map((f) => f.book.format));
  const formatLine = formats
    .map(({ format, count }) => `${fmt(count)} ${count === 1 ? FORMAT_WORDS[format].one : FORMAT_WORDS[format].many}`)
    .join(" · ");

  // The year's quotes and notes, and one quote to keep.
  const yearQuotes = quotes.filter((q) => inYear(q.createdAt));
  const notesInYear = notesKept.filter((n) => inYear(n.createdAt)).length;
  const keptQuote = pickYearQuote(yearQuotes, year);

  // Lending: books lent out, and books friends lent this reader.
  const yearLoans = loans.filter((l) => inYear(l.lentAt));
  const lentOut = yearLoans.filter((l) => l.book.userId === userId).length;
  const borrowed = yearLoans.filter((l) => l.borrowerId === userId).length;

  // Pages logged per month this year.
  const pagesPerMonth = Array.from({ length: 12 }, () => 0);
  for (const [key, pages] of yearDays) {
    pagesPerMonth[Number(key.slice(5, 7)) - 1] += pages;
  }
  const maxPagesMonth = Math.max(...pagesPerMonth);

  // The year's reading calendar: the reading days of this year only, with
  // the days the daily goal was met.
  const dailyGoal = own ? dailyGoalTarget(prefs) : null;
  const calendar = buildCalendar({
    logDays: inputs.logDays.filter((d) => d.day.startsWith(`${year}-`)),
    dayMinutes: dayMinutes.filter((d) => d.day.startsWith(`${year}-`)),
    books: inputs.books,
    statsAudiobooks: prefs.statsAudiobooks,
    goalDays:
      dailyGoal &&
      goalMetDays(dailyGoal.unit === "pages" ? pageTotals : dayMinuteTotals(dayMinutes), dailyGoal.amount),
  });
  calendar.goalDays = calendar.goalDays.filter((d) => d.startsWith(`${year}-`));
  // A friend sees how much they read each day, not in which books.
  if (!own) {
    calendar.books = [];
    for (const day of Object.values(calendar.days)) day[2] = [];
  }

  // The year as a story (components/year-story.tsx), from the same numbers.
  const daysToRead = (f: Finish) =>
    f.dateStarted && f.dateStarted <= f.dateFinished
      ? Math.max(1, Math.round((f.dateFinished.getTime() - f.dateStarted.getTime()) / DAY_MS))
      : null;
  const storyBook = (b: Pick<StatsBook, keyof WrappedBook>): WrappedBook => ({
    id: b.id,
    title: b.title,
    authors: b.authors,
    coverUrl: b.coverUrl,
    pageCount: b.pageCount,
  });
  const storyFinish = (f: Finish): WrappedFinish => ({
    book: storyBook(f.book),
    day: f.day,
    // The story is drawn in the browser, so all of this goes there: a
    // rating only when ratings show here (for a friend's year, only when
    // the friend shares them), as the slides show none otherwise.
    rating: ratings ? f.rating : null,
    days: daysToRead(f),
  });
  const wrapped: YearWrapped = {
    year,
    who: own ? null : friend.username,
    current: clock.when === "current",
    books: totals.books,
    bookWord: prefs.statsStoppedBooks === "book" ? "read" : "finished",
    rereads: totals.rereads,
    pages: totals.pages,
    minutes: timeRead,
    days: yearDays.map(([key]) => key),
    months: perMonth,
    genres: topTags.slice(0, 3).map(([tag, count]) => ({ tag, count })),
    finishes: finishes.map(storyFinish),
    top: ratings ? topRated.slice(0, 5).map(storyFinish) : [],
    ratings,
    goal: goal && goalMet ? { done: goalDone, target: goal.target, unit: goal.unit } : null,
    moods: topMoods.slice(0, 3).map((m) => ({ ...m, count: moodCounts.get(m.key)! })),
    authors: { all: authors.authors, fresh: authors.fresh },
    quote: keptQuote && {
      text: keptQuote.text,
      page: keptQuote.page,
      book: storyBook(keptQuote.book),
      kept: yearQuotes.length,
    },
  };
  const author = favouriteAuthor(wrapped.finishes);

  return (
    <div className="grid grid-cols-1 gap-6">
      {header(hasStory(wrapped) && <YearStoryButton wrapped={wrapped} />)}
      <InkWatcher />

      {/* One tile under another where two side by side are too narrow for
          their figures (the largest Reading comfort stops on a phone). */}
      <div className="@container">
        <div
          className={`ink-stagger grid grid-cols-2 gap-4 max-lg:[&>:last-child:nth-child(odd)]:col-span-2 @max-[15rem]:flex @max-[15rem]:flex-col ${ratings ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}
        >
          <StatCard
            label={prefs.statsStoppedBooks === "book" ? "Books read" : "Books finished"}
            icon={BookCheck}
            note={notes.books.join(" · ")}
            change={versus(totals.books, before?.books)}
          >
            {fmt(totals.books)}
          </StatCard>
          <StatCard
            label={`Pages read${notes.pagesSuffix}`}
            icon={FileText}
            note={notes.pages.join(" · ")}
            change={versus(totals.pages, before?.pages)}
          >
            {fmt(totals.pages)}
          </StatCard>
          <StatCard label="Re-reads" icon={Repeat}>{fmt(totals.rereads)}</StatCard>
          {ratings && (
            <StatCard label="Average rating" icon={Star}>
              {avgRating == null ? (
                "–"
              ) : prefs.ratingStyle === "ten" ? (
                `${(avgRating * 2).toFixed(1)}/10`
              ) : (
                // Wraps, as on Stats: big text on a phone.
                <span className="flex flex-wrap items-center gap-x-2">
                  {avgRating.toFixed(1)}
                  <Stars value={Math.round(avgRating * 2)} />
                </span>
              )}
            </StatCard>
          )}
        </div>
      </div>

      {goalLine}

      {finishes.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{year} on the shelf</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            <p className="text-sm text-muted-foreground">
              {own
                ? "Every book you finished, in the order you finished it."
                : `Every book ${friend.username} finished, in the order they finished them.`}
            </p>
            <YearShelf
              year={year}
              who={own ? "you" : friend.username}
              finishes={finishes.map((f) => ({
                book: {
                  id: f.book.id,
                  title: f.book.title,
                  authors: f.book.authors,
                  coverUrl: f.book.coverUrl,
                  pageCount: f.book.pageCount,
                },
                month: Number(f.day.slice(5, 7)) - 1,
                finished: formatDate(f.dateFinished, prefs),
                reread: f.isReread,
                href: own ? undefined : bookHref(f.book.id),
              }))}
            />
          </CardContent>
        </Card>
      )}

      {ratings && topRated.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Best of {year}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-4">
              {topRated.map((f) => (
                <Link
                  key={f.book.id}
                  href={bookHref(f.book.id)}
                  prefetch={false}
                  className="group w-24"
                  title={f.book.title}
                >
                  <BookCover book={f.book} className="aspect-[2/3] w-24" />
                  <Stars value={f.rating!} className="mt-1.5" />
                  <p className="mt-1 line-clamp-2 text-xs leading-tight text-muted-foreground group-hover:text-foreground">
                    {fineText(f.book.title)}
                  </p>
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {(first || putDown.length > 0 || timeRead > 0 || lentOut + borrowed > 0) && (
        <Card>
          <CardHeader>
            <CardTitle>Highlights</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            {longest && (
              <Highlight label="Longest book">
                <TitleLink book={longest.book} href={bookHref(longest.book.id)} /> · {longest.book.pageCount} pages
              </Highlight>
            )}
            {shortest && shortest.book.id !== longest?.book.id && (
              <Highlight label="Shortest book">
                <TitleLink book={shortest.book} href={bookHref(shortest.book.id)} /> · {shortest.book.pageCount} pages
              </Highlight>
            )}
            {fastest && (
              <Highlight label="Fastest read">
                <TitleLink book={fastest.finish.book} href={bookHref(fastest.finish.book.id)} /> · {fastest.days}{" "}
                {fastest.days === 1 ? "day" : "days"}
              </Highlight>
            )}
            {first && (
              <Highlight label="First finish">
                <TitleLink book={first.book} href={bookHref(first.book.id)} /> · {formatDate(first.dateFinished, prefs)}
              </Highlight>
            )}
            {first && last && last.book.id !== first.book.id && (
              <Highlight label="Last finish">
                <TitleLink book={last.book} href={bookHref(last.book.id)} /> · {formatDate(last.dateFinished, prefs)}
              </Highlight>
            )}
            {author && (
              <Highlight label="Author of the year">
                <span className="font-medium">{author.name}</span> · {fmt(author.books.length)} books
              </Highlight>
            )}
            {authors.authors > 1 && (
              <Highlight label="Authors">
                <span className="tabular-nums">{fmt(authors.authors)}</span> in all
                {authors.fresh > 0 &&
                  (authors.fresh === authors.authors
                    ? `, every one of them new ${to}`
                    : `, ${fmt(authors.fresh)} of them new ${to}`)}
              </Highlight>
            )}
            {formats.length > 1 && <Highlight label="Formats">{formatLine}</Highlight>}
            {timeRead > 0 && (
              <Highlight label="Time reading">
                <span className="tabular-nums">{formatLength(timeRead)}</span>, with the timer
              </Highlight>
            )}
            {lentOut + borrowed > 0 && (
              <Highlight label="Lending">
                {[
                  lentOut > 0 && `Lent out ${fmt(lentOut)} ${lentOut === 1 ? "book" : "books"}`,
                  borrowed > 0 && `borrowed ${fmt(borrowed)} from friends`,
                ]
                  .filter(Boolean)
                  .join(", ")
                  .replace(/^b/, "B")}
              </Highlight>
            )}
            {putDown.length > 0 && (
              <Highlight label="Put down">
                {putDown.slice(0, 5).map((i, n) => (
                  <span key={i.pass.book.id}>
                    {n > 0 && ", "}
                    <TitleLink book={i.pass.book} href={bookHref(i.pass.book.id)} />
                    {i.pass.book.currentPage != null && ` (p. ${i.pass.book.currentPage})`}
                  </span>
                ))}
                {putDown.length > 5 && ` and ${fmt(putDown.length - 5)} more`}
              </Highlight>
            )}
          </CardContent>
        </Card>
      )}

      {keptQuote && (
        <Card>
          <CardHeader>
            <CardTitle>A line you kept</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <figure className="year-quote grid gap-3">
              <blockquote className="relative pl-7">
                <QuoteIcon
                  aria-hidden="true"
                  className="absolute top-1.5 left-0 size-4 fill-current text-primary/50"
                  strokeWidth={0}
                />
                <p className="long-text font-heading text-lg leading-relaxed text-pretty break-words whitespace-pre-line italic sm:text-xl">
                  {fineText(keptQuote.text)}
                </p>
              </blockquote>
              <figcaption className="flex flex-wrap items-center gap-x-2 pl-7 text-sm text-muted-foreground">
                <span>
                  <span aria-hidden="true">— </span>
                  <TitleLink book={keptQuote.book} href={bookHref(keptQuote.book.id)} />
                  {keptQuote.book.authors.length > 0 && `, ${keptQuote.book.authors[0]}`}
                  {keptQuote.page != null && `, p. ${keptQuote.page}`}
                </span>
                <QuoteCardButton quote={keptQuote} book={keptQuote.book} />
              </figcaption>
            </figure>
            <p className="text-xs text-muted-foreground">
              {fmt(yearQuotes.length)} {yearQuotes.length === 1 ? "quote" : "quotes"}
              {notesInYear > 0 && ` and ${fmt(notesInYear)} ${notesInYear === 1 ? "note" : "notes"}`} kept
              in {year}.{" "}
              <Link href="/quotes" className="underline-offset-2 hover:text-foreground hover:underline">
                See every quote
              </Link>
            </p>
          </CardContent>
        </Card>
      )}

      {Object.keys(calendar.days).length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Reading days</CardTitle>
          </CardHeader>
          <CardContent>
            <ReadingHeatmap
              data={calendar}
              today={todayKey}
              initialWindow={year}
              fixed
              prefs={{
                weekStart: prefs.weekStart,
                heatmapScale: prefs.heatmapScale,
                dateFormat: prefs.dateFormat,
                numberFormat: prefs.numberFormat,
              }}
            />
          </CardContent>
        </Card>
      )}

      {/* grid-cols-1: columns no wider than the page. An auto column grew to
          a card's widest row (By month in Terminal, at the largest text). */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="grid grid-cols-1 content-start gap-6">
          <Card>
            <CardHeader>
              <CardTitle>By month</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2">
              {perMonth.map((count, i) => (
                <Bar key={MONTHS[i]} label={MONTHS[i]} value={count} max={maxMonth} />
              ))}
            </CardContent>
          </Card>

          {maxPagesMonth > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Pages by month</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2">
                {pagesPerMonth.map((pages, i) => (
                  <Bar key={MONTHS[i]} label={MONTHS[i]} value={pages} max={maxPagesMonth} />
                ))}
              </CardContent>
            </Card>
          )}
        </div>

        <div className="grid grid-cols-1 content-start gap-6">
          {ratings && (ratingRows.length > 0 || aspects.length > 0) && (
            <Card>
              <CardHeader>
                <CardTitle>Ratings</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2">
                {ratingRows.map(([value, count]) => (
                  <Bar
                    key={value}
                    label={prefs.ratingStyle === "ten" ? `${value}/10` : `${value / 2} ★`}
                    value={count}
                    max={maxRatingCount}
                  />
                ))}
                {aspects.length > 0 && (
                  <dl
                    className={`grid gap-1.5 text-sm ${ratingRows.length > 0 ? "mt-2 border-t pt-3" : ""}`}
                  >
                    {aspects.map((a) => (
                      <div key={a.key} className="grid grid-cols-[7rem_1fr] items-center gap-2">
                        <dt className="text-muted-foreground">{a.label}</dt>
                        <dd className="flex flex-wrap items-center gap-x-2">
                          <span className="font-medium tabular-nums">
                            {prefs.ratingStyle === "ten"
                              ? `${a.average!.toFixed(1)}/10`
                              : (a.average! / 2).toFixed(1)}
                          </span>
                          {prefs.ratingStyle !== "ten" && <StarGraphic value={a.average!} />}
                          <span className="text-xs text-muted-foreground">
                            {fmt(a.count)} {a.count === 1 ? "book" : "books"}
                          </span>
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </CardContent>
            </Card>
          )}

          {topTags.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Genres &amp; tags</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2">
                {topTags.map(([tag, count]) => (
                  <Bar key={tag} label={tag} value={count} max={maxTag} />
                ))}
              </CardContent>
            </Card>
          )}

          {topMoods.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Moods</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2">
                {topMoods.map((m) => (
                  <MoodBar key={m.key} mood={m} value={moodCounts.get(m.key)!} max={maxMood} link={own} />
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function Highlight({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    // The value goes under its label where there's no room beside it (big
    // text on a phone).
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <span className="w-32 shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 basis-24">{children}</span>
    </div>
  );
}

function TitleLink({ book, href }: { book: Pick<StatsBook, "title">; href: string }) {
  return (
    <Link
      href={href}
      prefetch={false}
      className="font-medium hover:underline"
    >
      {fineText(book.title)}
    </Link>
  );
}
