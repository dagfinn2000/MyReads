import Link from "next/link";
import { cookies } from "next/headers";
import { BookCheck, BookOpenText, FileText, LibraryBig, Star, Timer } from "lucide-react";
import { ReadingStatus } from "@/lib/enums";
import { prisma } from "@/lib/prisma";
import { inStatsTurn } from "@/lib/stats-turns";
import { getPreferences, signedInUser } from "@/lib/current-user";
import { dayKey, shiftDayKey } from "@/lib/dates";
import { FORMAT_LABELS, formatDayKey, formatNumber, formatOneDecimal, formatShortDay } from "@/lib/display";
import { goalPace, splitGoals, yearClock } from "@/lib/goals";
import {
  goalReadingDays,
  monthlyProgress,
  monthsMet,
  progressIn,
  todayRead,
} from "@/lib/goal-progress";
import {
  challengeHref,
  challengePaceText,
  challengeSources,
  type ChallengeBook,
} from "@/lib/challenges";
import { challengeBooksFor } from "@/lib/challenges-query";
import { dailyGoalTarget, goalMetDays } from "@/lib/daily-goal";
import { minutesInWindow } from "@/lib/reading-time";
import { buildCalendar } from "@/lib/reading-calendar";
import { readingHabits } from "@/lib/reading-habits";
import { pileSummary } from "@/lib/to-read-pile";
import { yearVersus } from "@/lib/year-versus";
import { SPOTLIGHT_COOKIE, spotlightYear } from "@/lib/year-review";
import { stopSummary } from "@/lib/stop-reasons";
import { aspectSummaries, ratingDistribution, ratingLean } from "@/lib/rating-breakdown";
import {
  booksReadAllTime,
  buildPasses,
  countWindow,
  goalRuleLine,
  ruleNotes,
  tally,
} from "@/lib/stats-count";
import {
  ALL_TIME,
  PERIOD_WORDS,
  parseGoalYear,
  parsePeriod,
  periodWindow,
  statsHref,
  yearWindow,
} from "@/lib/stats-period";
import {
  dayMinuteTotals,
  dayPageTotals,
  loadStatsInputs,
  minutesByDayForUser,
  timedEntriesForUser,
} from "@/lib/stats-query";
import { ChallengesCard } from "@/components/challenges-card";
import { GoalCard } from "@/components/goal-card";
import { ReadingHabitsCard } from "@/components/reading-habits-card";
import { RatingsCard } from "@/components/ratings-card";
import { ReadingHeatmap } from "@/components/reading-heatmap";
import { ToReadPileCard } from "@/components/to-read-pile-card";
import { YearVersusCard } from "@/components/year-versus-card";
import { YearSpotlight, type SpotlightBook } from "@/components/year-spotlight";
import { StoppedCard } from "@/components/stopped-card";
import { Bar, Duration, MoodBar, StatCard } from "@/components/stat-blocks";
import { InkWatcher } from "@/components/ink-stats";
import { allMoods, bookMoods, offeredMoods } from "@/lib/moods";
import { joinNames, languageSummary, usesLanguages } from "@/lib/languages";
import { recommendationSummary, recommendedHref, usesRecommendations, type Recommender } from "@/lib/recommended";
import { StatsPeriodNav } from "@/components/stats-period-nav";
import { BingoCard } from "@/components/bingo-card";
import { bingoCells, bingoSummary, cardFor, fillCard } from "@/lib/bingo";
import { bingoEntries } from "@/lib/bingo-query";
import { StarGraphic, Stars } from "@/components/stars";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrangeButton, ArrangeCards, type ArrangeItem } from "@/components/arrange-cards";
import { HIDEABLE_STATS, STATS_CARD_LABELS, type HideableStat } from "@/lib/preferences";

/** The Stats cards that take the page's whole width (Ratings too, with
 *  its breakdown). */
const WIDE_STATS = new Set<HideableStat>(["goal", "challenges", "heatmap", "versus", "habits", "pile"]);
import { fineText } from "@/lib/fine-type";

export const dynamic = "force-dynamic";
export const metadata = { title: "Stats · MyReads" };

/** The top row's columns on a wide screen, by how many cards it has. Six
 *  go in two rows of three until the screen is wide enough for one. */
const TOP_GRID: Record<number, string> = {
  4: "lg:grid-cols-4",
  5: "lg:grid-cols-5",
  6: "lg:grid-cols-3 xl:grid-cols-6",
};

type StatsSearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function StatsPage({ searchParams }: { searchParams: StatsSearchParams }) {
  const { id: userId } = await signedInUser();
  // The whole page in the library's Stats turn (lib/stats-turns.ts): the
  // counting below costs more of the server's one thread than the load.
  return inStatsTurn(userId, () => statsPage(userId, searchParams));
}

async function statsPage(userId: string, searchParams: StatsSearchParams) {
  const sp = await searchParams;
  const prefs = await getPreferences();
  const hidden = new Set(prefs.hiddenStats);
  const ratings = prefs.ratingStyle !== "off";
  const fmt = (n: number) => formatNumber(n, prefs);

  // Today, and the period the buttons (or Preferences) chose, in the
  // reader's zone.
  const todayKey = dayKey(new Date(), prefs.timeZone);
  const currentYear = Number(todayKey.slice(0, 4));
  const period = parsePeriod(sp.period, prefs.statsPeriod);
  const words = PERIOD_WORDS[period];

  const showChallenges = !hidden.has("challenges");
  // Reading bingo's finishes, read alongside everything else.
  const bingoLoad = hidden.has("bingo") ? null : bingoEntries(userId, currentYear, prefs.timeZone);
  const [
    inputs,
    goals,
    quoteCount,
    randomQuotes,
    dayMinutes,
    timedEntries,
    challenges,
    shelves,
    views,
  ] = await Promise.all([
    // Books, past reads and the log by book and day: what lib/stats-count.ts
    // turns into passes, by the "What counts" preferences.
    loadStatsInputs(userId, prefs.timeZone),
    prisma.readingGoal.findMany({
      where: { userId },
      orderBy: { year: "desc" },
    }),
    prisma.quote.count({ where: { book: { userId } } }),
    // A random quote for the serendipity card — new one on every visit.
    // ORDER BY random() picks uniformly in one query, where the previous
    // count-then-skip needed the count first (a second round-trip).
    prisma.$queryRaw<
      { id: string; text: string; page: number | null; bookId: string; bookTitle: string }[]
    >`
      SELECT q."id", q."text", q."page", b."id" AS "bookId", b."title" AS "bookTitle"
      FROM "Quote" q
      JOIN "Book" b ON b."id" = q."bookId"
      WHERE b."userId" = ${userId}
      ORDER BY random()
      LIMIT 1`,
    // Time from the reading timer, by day, and each timed stretch.
    minutesByDayForUser(userId, prefs.timeZone),
    hidden.has("habits") ? [] : timedEntriesForUser(userId, prefs.timeZone),
    // Challenges, and the shelves and saved views a new one can count.
    showChallenges
      ? prisma.challenge.findMany({
          where: { userId },
          orderBy: [{ year: "desc" }, { createdAt: "asc" }],
        })
      : [],
    // Shelves of both kinds, smart ones after the reader's own.
    showChallenges
      ? Promise.all([
          prisma.shelf.findMany({
            where: { userId },
            select: { id: true, name: true },
            orderBy: { name: "asc" },
          }),
          prisma.smartShelf.findMany({
            where: { userId },
            select: { id: true, name: true },
            orderBy: { name: "asc" },
          }),
        ]).then(([own, smart]) => [...own, ...smart])
      : [],
    showChallenges
      ? prisma.savedView.findMany({
          where: { userId },
          select: { id: true, name: true },
          orderBy: { createdAt: "asc" },
        })
      : [],
  ]);

  const randomQuote = randomQuotes[0] ?? null;
  // Pages per day, from the log loaded above (for the daily goal's days).
  const pageTotals = dayPageTotals(inputs.logDays);
  const { books } = inputs;
  const reading = books.filter((b) => b.status === ReadingStatus.READING);

  // Every pass through every book, counted all time and in the period.
  const passes = buildPasses(inputs, prefs, prefs.timeZone);
  const allTime = countWindow(passes, ALL_TIME, prefs);
  const counted =
    period === "all" ? allTime : countWindow(passes, periodWindow(period, todayKey), prefs);
  const totals = tally(counted);
  // Time read in the period, without audiobooks when they're left out. The
  // card only appears once something has been timed, so a reader who never
  // uses the timer doesn't get an empty one.
  const minutesByDay = dayMinuteTotals(dayMinutes, prefs.statsAudiobooks === "out");
  const timed = dayMinutes.length > 0;
  const timeRead = minutesInWindow(
    minutesByDay,
    period === "all" ? ALL_TIME : periodWindow(period, todayKey),
  );
  const topCards = 4 + (ratings ? 1 : 0) + (timed ? 1 : 0);

  // In December and January, a card saying the year's review is ready,
  // until it's put away (components/year-spotlight.tsx).
  const spotYear = spotlightYear(todayKey);
  const spotlight =
    spotYear !== null && (await cookies()).get(SPOTLIGHT_COOKIE)?.value !== String(spotYear)
      ? (() => {
          const items = countWindow(passes, yearWindow(spotYear), prefs);
          const t = tally(items);
          if (t.books === 0) return null;
          // The best-rated books if any are rated, else the last finished.
          const finished = items.filter((i) => i.pass.kind === "finished");
          const byRating = ratings && finished.some((i) => i.pass.rating != null);
          const order = byRating
            ? [...finished].sort((a, b) => (b.pass.rating ?? 0) - (a.pass.rating ?? 0))
            : [...finished].reverse();
          const seen = new Set<string>();
          const covers: SpotlightBook[] = order
            .map((i) => i.pass.book)
            .filter((b) => !seen.has(b.id) && seen.add(b.id))
            .slice(0, 5)
            .map((b) => ({ id: b.id, title: b.title, authors: b.authors, coverUrl: b.coverUrl }));
          return { year: spotYear, books: t.books, pages: t.pages, covers };
        })()
      : null;
  // The daily goal's days, counted as Now reading counts them: every book,
  // audiobooks too.
  const dailyGoal = dailyGoalTarget(prefs);
  const goalDays =
    dailyGoal &&
    goalMetDays(
      dailyGoal.unit === "pages" ? pageTotals : dayMinuteTotals(dayMinutes),
      dailyGoal.amount,
    );
  // The reading calendar: every reading day, how much, and in which books.
  const calendar = hidden.has("heatmap")
    ? null
    : buildCalendar({
        logDays: inputs.logDays,
        dayMinutes,
        books,
        statsAudiobooks: prefs.statsAudiobooks,
        goalDays,
      });

  // Books read: all time it's the books on the Read shelf, each once. In a
  // period it's finishes, re-reads included, so it says "Books finished".
  const readAllTime = booksReadAllTime(books, prefs);
  const notes = ruleNotes(
    prefs,
    period === "all"
      ? { putDown: readAllTime.putDown }
      : { rereads: totals.rereads, putDown: totals.putDown },
    fmt,
  );
  const booksLabel =
    period === "all" || prefs.statsStoppedBooks === "book" ? "Books read" : "Books finished";

  // Average rating: all time, every rated book (any status); in a period,
  // the rated finishes in it.
  const ratedBooks =
    period === "all"
      ? books.filter((b) => !(prefs.statsAudiobooks === "out" && b.format === "AUDIOBOOK"))
      : null;
  const finishes = counted.filter((i) => i.books > 0 && i.pass.kind === "finished");
  const ratingValues = ratedBooks
    ? ratedBooks.flatMap((b) => (b.rating != null ? [b.rating] : []))
    : finishes.flatMap((i) => (i.pass.rating != null ? [i.pass.rating] : []));
  const avgRating =
    ratingValues.length > 0
      ? ratingValues.reduce((sum, r) => sum + r, 0) / ratingValues.length / 2
      : null;
  // The Ratings card: those ratings across the scale, and the plot,
  // characters and writing of the same books (each once in a period, however
  // often it was finished), as the book has them now.
  const aspectBooks =
    ratedBooks ?? [...new Map(finishes.map((i) => [i.pass.book.id, i.pass.book])).values()];
  const ratingsCard = !hidden.has("ratings") && prefs.ratingStyle !== "off" && (
    <RatingsCard
      words={words}
      style={prefs.ratingStyle}
      buckets={ratingDistribution(ratingValues, prefs.ratingStyle)}
      aspects={prefs.ratingBreakdown ? aspectSummaries(aspectBooks) : null}
      lean={prefs.ratingBreakdown ? ratingLean(aspectBooks) : null}
      fmt={fmt}
      allTime={period === "all"}
    />
  );

  // Books per year: every dated pass that counts as a book, re-reads
  // included. A 2026 re-read of an old favourite shows up in 2026.
  const perYear = new Map<number, number>();
  for (const i of allTime) {
    if (i.books === 0 || !i.pass.day) continue;
    const year = Number(i.pass.day.slice(0, 4));
    perYear.set(year, (perYear.get(year) ?? 0) + i.books);
  }
  const years = [...perYear.entries()].sort((a, b) => a[0] - b[0]);
  const maxYear = Math.max(...perYear.values(), 0);

  // Reading goals: one year at a time (this year unless the address picks
  // next year or a past one), with progress by the goal's own rule and the
  // same counting as the cards. A year can also have a goal for each month.
  const goalContext = {
    passes,
    rules: prefs,
    readingDays: goalReadingDays(
      inputs.logDays,
      dayMinutes,
      new Set(books.filter((b) => b.format === "AUDIOBOOK").map((b) => b.id)),
      prefs,
    ),
  };
  const yearGoals = goals.filter((g) => g.span === "YEAR");
  const monthGoals = goals.filter((g) => g.span === "MONTH");
  const { upcoming, past } = splitGoals(yearGoals, currentYear);
  const pastYears = [
    ...new Set([...goals].filter((g) => g.year < currentYear).map((g) => g.year)),
  ].sort((a, b) => b - a);
  const goalYear = parseGoalYear(sp.goalYear, currentYear, new Set(pastYears));
  const shownYear = goalYear ?? currentYear;
  const shownGoal = yearGoals.find((g) => g.year === shownYear) ?? null;
  const progressFor = (g: (typeof goals)[number]) =>
    progressIn(g, `${g.year}-01-01`, `${g.year}-12-31`, goalContext);
  const clock = yearClock(todayKey, shownYear);
  const goalDone = shownGoal ? progressFor(shownGoal) : 0;
  const nextGoal = upcoming.find((g) => g.year === currentYear + 1) ?? null;
  const shownMonthGoal = monthGoals.find((g) => g.year === shownYear) ?? null;
  const monthsFor = (g: (typeof goals)[number]) =>
    monthlyProgress(g, g.year, todayKey, goalContext);

  // Challenges: books from a slice of the library finished in the year,
  // the same books each one's "See the books" link lists.
  const challengeBooks = showChallenges
    ? await challengeBooksFor(userId, challenges, prefs, currentYear)
    : new Map<string, ChallengeBook[]>();
  // Reading bingo: this year's card, filled from this year's finishes.
  const bingo = !bingoLoad
    ? null
    : await bingoLoad.then((entries) => {
        const filled = fillCard(cardFor(currentYear, prefs.bingoCards), entries, currentYear);
        return { filled, cells: bingoCells(filled, (key) => formatShortDay(key, prefs.dateFormat, false)) };
      });
  const challengeViews = challenges.map((c) => {
    const counted = challengeBooks.get(c.id) ?? [];
    const done = counted.length;
    const pace = goalPace(done, c.target, "BOOKS", yearClock(todayKey, c.year));
    return {
      id: c.id,
      name: c.name,
      year: c.year,
      target: c.target,
      done,
      met: done >= c.target,
      paceText: challengePaceText(pace, fmt, formatDayKey(`${c.year}-01-01`, prefs.dateFormat)),
      href: challengeHref(c.query, c.year),
      books: counted.map(({ id, title, authors, coverUrl }) => ({ id, title, authors, coverUrl })),
    };
  });
  // Tags a library filter can hold (tagList drops "all" and very long ones).
  const tags = [...new Set(books.flatMap((b) => b.tags))]
    .filter((t) => t !== "all" && t.length <= 100)
    .sort((a, b) => a.localeCompare(b));

  // Genres and formats: every book in the library, or (Preferences) the
  // books read in the period, each once however many times it was read.
  const byPeriod = prefs.statsBreakdown === "period";
  const breakdownBooks = byPeriod
    ? [
        ...new Map(
          counted.filter((i) => i.books > 0).map((i) => [i.pass.book.id, i.pass.book]),
        ).values(),
      ]
    : books;
  const breakdownNote = byPeriod
    ? `books read · ${words}`
    : period === "all"
      ? null
      : "every book in the library";
  const nothingRead = period === "all" ? "Nothing read yet." : "Nothing in this period.";

  // When the reading happens, in the period: from the same passes as Pages
  // read, and the timer's stretches.
  const habits = readingHabits(
    passes,
    period === "all" ? ALL_TIME : periodWindow(period, todayKey),
    timedEntries,
    {
      weekStart: prefs.weekStart,
      timeZone: prefs.timeZone,
      withoutAudiobooks: prefs.statsAudiobooks === "out",
    },
  );

  // This year so far against last year by the same day, by the same rules
  // as the cards. Only once last year has something in it.
  const versus = hidden.has("versus")
    ? null
    : yearVersus(passes, todayKey, prefs, goalContext.readingDays, timed ? minutesByDay : null);

  // The to-read pile: how it grew over twelve months, and how long it lasts
  // at the pace of the last twelve (books read by the cards' rules).
  const pile = hidden.has("pile") ? null : pileSummary(books, new Date(), prefs.timeZone);
  const pilePace = pile
    ? tally(countWindow(passes, { from: shiftDayKey(todayKey, -364), to: todayKey }, prefs)).books
    : 0;

  // Genre/tag breakdown, top 10.
  const tagCounts = new Map<string, number>();
  for (const b of breakdownBooks) {
    for (const t of b.tags) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
  }
  const topTags = [...tagCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);
  const maxTag = topTags[0]?.[1] ?? 0;

  // Moods, over the same books, most common first. The card only shows
  // once some book in the library has a mood, so Stats looks as it always
  // has to a reader who doesn't use them.
  const usesMoods = books.some((b) => bookMoods(b.moods, prefs).length > 0);
  const moodCounts = new Map<string, number>();
  for (const b of breakdownBooks) {
    for (const m of bookMoods(b.moods, prefs)) moodCounts.set(m.key, (moodCounts.get(m.key) ?? 0) + 1);
  }
  const topMoods = allMoods(prefs)
    .filter((m) => moodCounts.has(m.key))
    .sort((a, b) => moodCounts.get(b.key)! - moodCounts.get(a.key)!)
    .slice(0, 10);
  const maxMood = topMoods.length > 0 ? moodCounts.get(topMoods[0].key)! : 0;

  // Languages, over the same books: what they're read in and how many are
  // translations. Like Moods, only once some book says.
  const usesLanguage = usesLanguages(books);
  const languageStats = usesLanguage ? languageSummary(breakdownBooks) : null;
  const maxLanguage = languageStats?.languages[0]?.count ?? 0;

  // Who recommended the same books, and how their picks went. Only once
  // some book says.
  const usesRecommended = usesRecommendations(books);
  const recommendationStats = usesRecommended ? recommendationSummary(breakdownBooks) : null;
  // An average rating in words, in the reader's rating style.
  const averageWords = (avg: number) =>
    prefs.ratingStyle === "ten" ? `${formatOneDecimal(avg, prefs)}/10` : `${formatOneDecimal(avg / 2, prefs)} stars`;
  const picksLine = (r: Recommender) =>
    [
      `${fmt(r.books)} ${r.books === 1 ? "pick" : "picks"}`,
      `${fmt(r.read)} read`,
      r.toRead > 0 && `${fmt(r.toRead)} to read`,
      r.stopped > 0 && `${fmt(r.stopped)} put down`,
    ]
      .filter(Boolean)
      .join(" · ");

  // Why books were put down: every book on Did Not Finish now, once there
  // is one.
  const stoppedBooks = books.filter((b) => b.status === ReadingStatus.DNF);
  const stopped =
    hidden.has("stopped") || stoppedBooks.length === 0 ? null : stopSummary(stoppedBooks);

  // Format breakdown.
  const formatCounts = new Map<string, number>();
  for (const b of breakdownBooks) {
    const label = FORMAT_LABELS[b.format];
    formatCounts.set(label, (formatCounts.get(label) ?? 0) + 1);
  }
  const maxFormat = Math.max(...formatCounts.values(), 0);

  // A reader with no books yet gets one card saying what will fill in here,
  // rather than eight that each say they're empty. The totals, the goal and
  // challenges stay: a goal is a good thing to set on day one.
  const noBooks = books.length === 0;

  // Each card, or null where it isn't drawn: hidden, or nothing to show.
  // They go on the page in the reader's order (ArrangeCards), where Arrange
  // lets them be dragged about.
  const statsCards: Record<HideableStat, React.ReactNode> = {
    goal:
      !hidden.has("goal") ? (
        <GoalCard
          year={shownYear}
          currentYear={currentYear}
          goal={shownGoal}
          done={goalDone}
          pace={
            shownGoal
              ? goalPace(
                  goalDone,
                  shownGoal.target,
                  shownGoal.unit,
                  clock,
                  clock.when === "current" && todayRead(shownGoal, todayKey, goalContext),
                )
              : null
          }
          clock={clock}
          nextYear={
            nextGoal && { ...nextGoal, href: statsHref({ period, goalYear: nextGoal.year }) }
          }
          monthly={{
            goal: shownMonthGoal,
            months: shownMonthGoal ? monthsFor(shownMonthGoal) : [],
          }}
          past={pastYears.map((year) => {
            const yearly = past.find((g) => g.year === year);
            const monthly = monthGoals.find((g) => g.year === year);
            const done = yearly ? progressFor(yearly) : 0;
            return {
              year,
              yearly: yearly
                ? { target: yearly.target, unit: yearly.unit, done, met: done >= yearly.target }
                : null,
              monthly: monthly
                ? { target: monthly.target, unit: monthly.unit, ...monthsMet(monthsFor(monthly)) }
                : null,
              editHref: statsHref({ period, goalYear: year, hash: "goal" }),
            };
          })}
          yearOptions={[...new Set([currentYear, currentYear + 1, shownYear])]
            .sort((a, b) => a - b)
            .map((y) => ({
              year: y,
              href: statsHref({ period, goalYear: y === currentYear ? null : y }),
            }))}
          ruleLine={goalRuleLine(prefs)}
          prefs={prefs}
        />
      ) : null,
    challenges:
      showChallenges ? (
        <ChallengesCard
          challenges={challengeViews}
          currentYear={currentYear}
          sources={challengeSources({ tags, shelves, views, moods: offeredMoods(prefs) })}
          prefs={prefs}
        />
      ) : null,
    bingo: bingo ? (
      <Card>
        <CardHeader>
          <CardTitle>Reading bingo {currentYear}</CardTitle>
        </CardHeader>
        {/* The words go under the card where the card is too narrow for
            them beside it (big text on a phone). */}
        <CardContent className="@container">
          <div className="grid grid-cols-1 items-center gap-4 @min-[17rem]:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
            <div className="max-w-48">
              <BingoCard year={currentYear} cells={bingo.cells} lines={bingo.filled.lines} compact />
            </div>
            <div className="grid gap-2 text-sm">
              <p className="font-medium">{bingoSummary(bingo.filled)}.</p>
              <p className="text-muted-foreground">
                Squares fill as you finish books: a translation, a re-read, one over 500 pages.
              </p>
              <Link href={`/stats/bingo?year=${currentYear}`} className="justify-self-start font-medium hover:underline">
                Open your card
              </Link>
            </div>
          </div>
        </CardContent>
      </Card>
    ) : null,
    heatmap:
      calendar && !noBooks ? (
        <Card>
          <CardHeader>
            <CardTitle>Reading days</CardTitle>
          </CardHeader>
          <CardContent>
            {/* Its own buttons pick the last 12 months or a year; it opens
                on this year when the page shows this year. */}
            <ReadingHeatmap
              key={period}
              data={calendar}
              today={todayKey}
              initialWindow={period === "year" ? currentYear : "recent"}
              prefs={{
                weekStart: prefs.weekStart,
                heatmapScale: prefs.heatmapScale,
                dateFormat: prefs.dateFormat,
                numberFormat: prefs.numberFormat,
              }}
            />
          </CardContent>
        </Card>
      ) : null,
    versus:
      versus ? (
        <YearVersusCard versus={versus} />
      ) : null,
    habits:
      !hidden.has("habits") && !noBooks ? (
        <ReadingHabitsCard
          habits={habits}
          words={words}
          fmt={fmt}
          emptyText={
            period === "all"
              ? "Log your reading as you go, and this shows when you read."
              : "Nothing logged in this period."
          }
        />
      ) : null,
    pile:
      pile && !noBooks ? (
        <ToReadPileCard
          // Only what the covers show goes to the browser.
          pile={{
            ...pile,
            oldest: pile.oldest.map((b) => ({
              id: b.id,
              title: b.title,
              authors: b.authors,
              coverUrl: b.coverUrl,
              status: b.status,
              createdAt: b.createdAt,
              dateStarted: b.dateStarted,
              dateFinished: b.dateFinished,
            })),
          }}
          perYear={pilePace}
        />
      ) : null,
    ratings:
      !noBooks ? (
        ratingsCard
      ) : null,
    perYear:
      !hidden.has("perYear") && !noBooks ? (
        <Card>
          <CardHeader>
            <CardTitle>Books read per year</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            {years.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Finish a book (with a finished date) and it shows up here.
              </p>
            ) : (
              <>
                {years.map(([year, count]) => (
                  <Link
                    key={year}
                    href={`/stats/year/${year}`}
                    prefetch={false}
                    className="-mx-1.5 rounded px-1.5 py-0.5 transition-colors hover:bg-accent/50"
                    title={`${year} in review`}
                  >
                    <Bar label={String(year)} value={count} max={maxYear} />
                  </Link>
                ))}
                <p className="pt-1 text-xs text-muted-foreground">
                  Click a year for its full wrap-up.
                </p>
              </>
            )}
          </CardContent>
        </Card>
      ) : null,
    tags:
      !hidden.has("tags") && !noBooks ? (
        <Card>
          <CardHeader>
            <CardTitle>
              Genres &amp; tags
              {breakdownNote && (
                <span className="font-normal text-muted-foreground"> · {breakdownNote}</span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            {topTags.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {byPeriod && breakdownBooks.length === 0
                  ? nothingRead
                  : "Tag your books to see the breakdown."}
              </p>
            ) : (
              topTags.map(([tag, count]) => (
                <Bar key={tag} label={tag} value={count} max={maxTag} />
              ))
            )}
          </CardContent>
        </Card>
      ) : null,
    moods:
      usesMoods && !hidden.has("moods") && !noBooks ? (
        <Card>
          <CardHeader>
            <CardTitle>
              Moods
              {breakdownNote && (
                <span className="font-normal text-muted-foreground"> · {breakdownNote}</span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            {topMoods.length === 0 ? (
              <p className="text-sm text-muted-foreground">{nothingRead}</p>
            ) : (
              topMoods.map((m) => (
                <MoodBar key={m.key} mood={m} value={moodCounts.get(m.key)!} max={maxMood} />
              ))
            )}
          </CardContent>
        </Card>
      ) : null,
    languages:
      languageStats && !hidden.has("languages") && !noBooks ? (
        <Card>
          <CardHeader>
            <CardTitle>
              Languages
              {breakdownNote && (
                <span className="font-normal text-muted-foreground"> · {breakdownNote}</span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            {languageStats.total === 0 ? (
              <p className="text-sm text-muted-foreground">{nothingRead}</p>
            ) : (
              <>
                {languageStats.languages.slice(0, 8).map(({ language, count }) => (
                  <Bar key={language} label={language} value={count} max={maxLanguage} />
                ))}
                {languageStats.languages.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    None of these books says what it’s read in yet.
                  </p>
                )}
                <p className="pt-1 text-sm text-muted-foreground">
                  {languageStats.translated === 0 ? (
                    "No translations."
                  ) : (
                    <>
                      <Link href="/books?translated=yes" className="font-medium text-foreground hover:underline">
                        {fmt(languageStats.translated)} in translation
                      </Link>
                      {` of ${fmt(languageStats.total)} (${Math.round((languageStats.translated / languageStats.total) * 100)}%)`}
                      {languageStats.from.length > 0 &&
                        `, from ${
                          languageStats.from.length > 4
                            ? `${languageStats.from
                                .slice(0, 4)
                                .map((f) => f.language)
                                .join(", ")} and more`
                            : joinNames(languageStats.from.map((f) => f.language))
                        }`}
                      .
                    </>
                  )}
                  {languageStats.translators.length > 0 &&
                    ` ${languageStats.translators.length === 1 ? "The translator" : "Translators"} you read most: ${joinNames(
                      languageStats.translators.map((t) => `${t.name} (${fmt(t.count)})`),
                    )}.`}
                </p>
              </>
            )}
          </CardContent>
        </Card>
      ) : null,
    recommendations:
      recommendationStats && !hidden.has("recommendations") && !noBooks ? (
        <Card>
          <CardHeader>
            <CardTitle>
              Recommendations
              {breakdownNote && (
                <span className="font-normal text-muted-foreground"> · {breakdownNote}</span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {recommendationStats.total === 0 ? (
              <p className="text-sm text-muted-foreground">{nothingRead}</p>
            ) : recommendationStats.recommended === 0 ? (
              <p className="text-sm text-muted-foreground">None of these books says who recommended it.</p>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  <Link href={recommendedHref()} className="font-medium text-foreground hover:underline">
                    {fmt(recommendationStats.recommended)} of {fmt(recommendationStats.total)}
                  </Link>
                  {` came recommended (${Math.round((recommendationStats.recommended / recommendationStats.total) * 100)}%), by ${
                    recommendationStats.recommenders.length === 1
                      ? "one person"
                      : `${fmt(recommendationStats.recommenders.length)} people`
                  }.`}
                </p>
                <ul className="grid gap-0.5">
                  {recommendationStats.recommenders.slice(0, 6).map((r) => (
                    <li key={r.name}>
                      <Link
                        href={recommendedHref(r.name)}
                        prefetch={false}
                        className="-mx-1 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 rounded-md px-1 py-1 text-sm hover:bg-muted/60"
                      >
                        <span className="truncate font-medium">{r.name}</span>
                        {ratings && r.averageRating !== null ? (
                          <span
                            className="inline-flex items-center gap-1.5 tabular-nums"
                            title={`Average of ${fmt(r.rated)} ${r.rated === 1 ? "rating" : "ratings"}`}
                          >
                            {prefs.ratingStyle === "ten"
                              ? `${formatOneDecimal(r.averageRating, prefs)}/10`
                              : formatOneDecimal(r.averageRating / 2, prefs)}
                            {prefs.ratingStyle !== "ten" && <StarGraphic value={r.averageRating} />}
                          </span>
                        ) : (
                          <span />
                        )}
                        <span className="col-span-2 text-xs text-muted-foreground">{picksLine(r)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
                {ratings && recommendationStats.loved && (
                  <p className="text-sm text-muted-foreground">
                    Whose picks you rate highest:{" "}
                    <span className="font-medium text-foreground">{recommendationStats.loved.name}</span>
                    {`, ${averageWords(recommendationStats.loved.averageRating!)} on average from ${fmt(recommendationStats.loved.rated)} ratings`}
                    {recommendationStats.averageRating !== null &&
                      `, against ${averageWords(recommendationStats.averageRating)} for all you rate`}
                    .
                  </p>
                )}
              </>
            )}
          </CardContent>
        </Card>
      ) : null,
    formats:
      !hidden.has("formats") && !noBooks ? (
        <Card>
          <CardHeader>
            <CardTitle>
              Formats
              {breakdownNote && (
                <span className="font-normal text-muted-foreground"> · {breakdownNote}</span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            {[...formatCounts.entries()].map(([label, count]) => (
              <Bar key={label} label={label} value={count} max={maxFormat} />
            ))}
            {formatCounts.size === 0 && (
              <p className="text-sm text-muted-foreground">
                {byPeriod ? nothingRead : "No books yet."}
              </p>
            )}
          </CardContent>
        </Card>
      ) : null,
    stopped:
      stopped && !noBooks ? (
        <StoppedCard summary={stopped} fmt={fmt} />
      ) : null,
    quote:
      randomQuote && !hidden.has("quote") && !noBooks ? (
        <Card>
          <CardHeader>
            <CardTitle>From your quotes</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3">
            <blockquote className="long-text whitespace-pre-line break-words border-l-2 border-primary/50 pl-3 text-sm leading-relaxed">
              {fineText(randomQuote.text)}
            </blockquote>
            <p className="text-sm text-muted-foreground">
              —{" "}
              <Link
                href={`/books/${randomQuote.bookId}`}
                className="font-medium hover:underline"
              >
                {randomQuote.bookTitle}
              </Link>
              {randomQuote.page != null && `, p. ${randomQuote.page}`}
              {" · "}
              <Link href="/quotes" className="hover:underline">
                browse all {quoteCount}
              </Link>
            </p>
          </CardContent>
        </Card>
      ) : null,
  };
  // Only the cards this reader can have: no Moods card without moods, no
  // Ratings card with ratings off.
  const statsItems: ArrangeItem[] = prefs.statsOrder
    .filter(
      (id) =>
        (id !== "moods" || usesMoods) &&
        (id !== "languages" || usesLanguage) &&
        (id !== "recommendations" || usesRecommended) &&
        (id !== "ratings" || prefs.ratingStyle !== "off"),
    )
    .map((id) => ({
      id,
      label: STATS_CARD_LABELS[id],
      node: statsCards[id],
      wide: WIDE_STATS.has(id) || (id === "ratings" && prefs.ratingBreakdown),
    }));

  return (
    <div className="stats-page grid grid-cols-1 gap-6">
      <InkWatcher />
      <div className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">Stats</h1>
          <ArrangeButton kind="stats">Arrange cards</ArrangeButton>
        </div>
        <StatsPeriodNav period={period} goalYear={goalYear} />
      </div>

      {spotlight && (
        <YearSpotlight
          year={spotlight.year}
          current={spotlight.year === currentYear}
          books={spotlight.books}
          pages={spotlight.pages}
          bookWord={prefs.statsStoppedBooks === "book" ? "read" : "finished"}
          covers={spotlight.covers}
        />
      )}

      {/* @container: where two tiles side by side are too narrow for their
          figures (the largest Reading comfort stops on a phone), one under
          another. */}
      <div className="@container grid gap-3">
        <div
          className={`ink-stagger grid grid-cols-2 gap-4 max-lg:[&>:last-child:nth-child(odd)]:col-span-2 @max-[15rem]:flex @max-[15rem]:flex-col ${TOP_GRID[topCards]}`}
        >
          <StatCard label="Books in library" icon={LibraryBig}>{fmt(books.length)}</StatCard>
          <StatCard label={`${booksLabel} · ${words}`} icon={BookCheck} note={notes.books.join(" · ")}>
            {fmt(period === "all" ? readAllTime.books : totals.books)}
          </StatCard>
          <StatCard label="Currently reading" icon={BookOpenText}>{fmt(reading.length)}</StatCard>
          <StatCard
            label={`Pages read · ${words}${notes.pagesSuffix}`}
            icon={FileText}
            note={notes.pages.join(" · ")}
          >
            {fmt(totals.pages)}
          </StatCard>
          {timed && (
            <StatCard
              label={`Time read · ${words}`}
              icon={Timer}
              note={
                timeRead.days > 0
                  ? `on ${fmt(timeRead.days)} ${timeRead.days === 1 ? "day" : "days"}, with the timer`
                  : "with the timer"
              }
            >
              {timeRead.minutes > 0 ? <Duration minutes={timeRead.minutes} /> : "–"}
            </StatCard>
          )}
          {ratings && (
            <StatCard
              label={`Average rating · ${words}`}
              icon={Star}
              note={`${fmt(ratingValues.length)} rated`}
            >
              {avgRating != null ? (
                <AverageRating stars={avgRating} style={prefs.ratingStyle} />
              ) : (
                "–"
              )}
            </StatCard>
          )}
        </div>
        {period === "year" && (
          <p className="text-sm">
            <Link
              href={`/stats/year/${currentYear}`}
              className="text-muted-foreground hover:text-foreground hover:underline"
            >
              See {currentYear} in review
            </Link>
          </p>
        )}
      </div>

      {/* Between the totals and the cards that go into them (globals.css,
          "Fine dividers"). */}
      <hr className="fine-rule fine-rule-alone" />

      <ArrangeCards
        kind="stats"
        items={statsItems}
        hidden={prefs.hiddenStats}
        defaults={[...HIDEABLE_STATS]}
        className="stats-pair grid grid-cols-1 gap-6 lg:grid-cols-2"
        arrangeClassName="grid grid-cols-1 gap-2 lg:grid-cols-2"
      />

      {noBooks && <StatsStartCard />}
    </div>
  );
}

/** What a reader with no books yet sees in place of the cards that need
 *  books: what will show up here, and the two ways to start. */
function StatsStartCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Your stats fill in as you read</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <p className="max-w-prose text-sm text-muted-foreground">
          Add your books and update the page you&rsquo;re on as you go. This page then shows the
          days you read and the hours you read at, how you rate what you finish, how long books
          wait on your to-read pile, your genres, moods and formats, and each year in review.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm">
            <Link href="/books/new">Add a book</Link>
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link href="/books/import">Import from Goodreads or StoryGraph</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/** The average rating in the reader's rating style: "3.6" with stars, or
 *  "7.2/10". */
function AverageRating({ stars, style }: { stars: number; style: string }) {
  if (style === "ten") return <>{(stars * 2).toFixed(1)}/10</>;
  return (
    // Wraps: on a phone with large text the stars don't fit beside the
    // number in a tile half the screen wide.
    <span className="flex flex-wrap items-center gap-x-2">
      {stars.toFixed(1)}
      <Stars value={Math.round(stars * 2)} />
    </span>
  );
}
