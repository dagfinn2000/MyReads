import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { BookOwnership, GoalSpan, ReadingStatus } from "@/lib/enums";
import { BookOpenText } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getPreferences, signedInUser } from "@/lib/current-user";
import { dailyGoalLines, dailyGoalStatus, dailyGoalTarget } from "@/lib/daily-goal";
import { dayKey } from "@/lib/dates";
import { formatWeekdayDay } from "@/lib/display";
import { onThisDay } from "@/lib/on-this-day";
import { onThisDayCandidates } from "@/lib/on-this-day-query";
import { overdueReminder } from "@/lib/overdue-query";
import { finishByLine, finishBySoon, finishByState } from "@/lib/finish-by";
import { unitFor } from "@/lib/progress-units";
import {
  bookDayPageTotalsForUser,
  dayMinuteTotals,
  dayPageTotals,
  minutesByDayForUser,
  pagesByDayForUser,
} from "@/lib/stats-query";
import { UP_NEXT_SHOWN, upNext, upNextWithPicks } from "@/lib/up-next";
import { friendsOf, friendsReadingNow } from "@/lib/friends";
import { goalPace, yearClock } from "@/lib/goals";
import { goalReadingDays, progressIn, todayRead } from "@/lib/goal-progress";
import {
  HOME_ARRANGE_GRID,
  HOME_GRID,
  HOME_SIZE_OPTIONS,
  quoteOfTheDay,
  shownHomeCards,
  streakSummary,
} from "@/lib/home";
import { HOME_CARDS, HOME_CARDS_OFF, HOME_CARD_LABELS, type HomeCard } from "@/lib/preferences";
import { buildPasses, countWindow, tally } from "@/lib/stats-count";
import { yearWindow } from "@/lib/stats-period";
import { loadStatsInputs } from "@/lib/stats-query";
import { BookCover } from "@/components/book-card";
import { BookLink } from "@/components/book-link";
import { DailyGoalRing } from "@/components/daily-goal-ring";
import { FinishByNote } from "@/components/finish-by-note";
import { NowReading } from "@/components/now-reading";
import { formatNumber } from "@/lib/display";
import { OnThisDayCard } from "@/components/on-this-day-card";
import { OverdueNotice } from "@/components/overdue-notice";
import { UpNextEditor } from "@/components/up-next-editor";
import { UpNextPile } from "@/components/up-next-pile";
import { READING_LOG_SHOWN, READING_SHOWN, UP_NEXT_EDITOR_SHOWN } from "@/lib/page-limits";
import { recentlyReadIds } from "@/lib/recently-read";
import { Button } from "@/components/ui/button";
import { ArrangeButton, ArrangeCards } from "@/components/arrange-cards";
import {
  HomeFinishedCard,
  HomeFriendsCard,
  HomeQuoteCard,
  HomeStreakCard,
  HomeYearCard,
} from "@/components/home-cards";
import { fineText } from "@/lib/fine-type";

export const dynamic = "force-dynamic";
export const metadata = { title: "Now reading · MyReads" };

/** The friends' books the Friends are reading card shows, at most. */
const FRIEND_BOOKS = 6;

/**
 * Every book being read on one page, each with the quick-log row, so
 * telling the app where you are doesn't mean opening each book. With them,
 * what happened on this day in earlier years, and the Want to Read books
 * that are up next: the reader's own picks, then suggestions
 * (lib/up-next.ts).
 *
 * The page is the reader's to arrange (lib/home.ts): each card can be
 * shown or hidden, moved and made narrower, and more can be added (the
 * year so far, reading days, books lately finished, a quote for the day,
 * friends' reading). A hidden card costs no query.
 */
export default async function NowReadingPage() {
  const { id: userId } = await signedInUser();
  const prefs = await getPreferences();
  const goal = dailyGoalTarget(prefs);
  const todayKey = dayKey(new Date(), prefs.timeZone);

  const shown = shownHomeCards(prefs);
  const wantsList = shown.has("soon") || shown.has("upNext");
  const wantsDays = shown.has("streak") || shown.has("year");
  const year = Number(todayKey.slice(0, 4));

  // Pages by day, across every book: from the log by book when the year's
  // card loads that anyway.
  const pagesByDay = () =>
    shown.has("year")
      ? bookDayPageTotalsForUser(userId, prefs.timeZone).then(dayPageTotals)
      : pagesByDayForUser(userId, prefs.timeZone);

  const [
    { books: reading, total: readingTotal },
    wantToRead,
    seriesBooks,
    goalByDay,
    memories,
    overdueNote,
    days,
    yearInputs,
    finished,
    quote,
    friends,
  ] = await Promise.all([
    shown.has("reading") ? loadReading(userId) : { books: [], total: 0 },
    !wantsList ? [] : prisma.book.findMany({
      where: { userId, status: ReadingStatus.WANT_TO_READ },
      select: {
        id: true,
        title: true,
        authors: true,
        coverUrl: true,
        status: true,
        timesRead: true,
        seriesName: true,
        seriesNumber: true,
        upNextRank: true,
        // For "Finish by" (lib/finish-by.ts).
        finishBy: true,
        ownership: true,
        format: true,
        pageCount: true,
        lengthMinutes: true,
        currentPage: true,
      },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    }),
    // For "next in the series": every book that has a series.
    !shown.has("upNext") ? [] : prisma.book.findMany({
      where: { userId, seriesName: { not: null } },
      select: { seriesName: true, seriesNumber: true, status: true, timesRead: true },
    }),
    // The daily goal's unit by day, across every book (one finished today
    // still counts): pages as the reading calendar counts them, or minutes
    // from the reading timer.
    goal === null || !shown.has("goal")
      ? null
      : goal.unit === "pages"
        ? pagesByDay()
        : minutesByDayForUser(userId, prefs.timeZone).then((rows) => dayMinuteTotals(rows)),
    shown.has("onThisDay") ? onThisDayCandidates(userId, todayKey) : null,
    overdueReminder(userId, prefs),
    // Reading days, for the streak and a days goal: pages and timed
    // minutes, every book.
    wantsDays
      ? Promise.all([pagesByDay(), minutesByDayForUser(userId, prefs.timeZone)])
      : null,
    shown.has("year")
      ? Promise.all([
          loadStatsInputs(userId, prefs.timeZone),
          prisma.readingGoal.findFirst({ where: { userId, year, span: GoalSpan.YEAR } }),
        ])
      : null,
    shown.has("finished")
      ? prisma.book.findMany({
          where: { userId, status: ReadingStatus.READ, dateFinished: { not: null } },
          select: { id: true, title: true, authors: true, coverUrl: true, dateFinished: true },
          orderBy: [{ dateFinished: "desc" }, { id: "asc" }],
          take: 8,
        })
      : [],
    shown.has("quote") ? quoteForToday(userId, todayKey) : null,
    shown.has("friends") ? friendsReading(userId) : [],
  ]);
  const goalStatus = goal && goalByDay && dailyGoalStatus(goalByDay, goal, todayKey);

  // Every day with pages or minutes logged, for the streak card.
  const readingDays = days
    ? [
        ...new Set([
          ...days[0].keys(),
          ...days[1].filter((m) => m.minutes > 0).map((m) => m.day),
        ]),
      ]
    : [];

  // The year so far, counted as Stats counts it, and its goal.
  const yearCard = (() => {
    if (!yearInputs || !days) return null;
    const [inputs, yearGoal] = yearInputs;
    const passes = buildPasses(inputs, prefs, prefs.timeZone);
    const totals = tally(countWindow(passes, yearWindow(year), prefs));
    if (!yearGoal) return { ...totals, goal: null };
    const ctx = {
      passes,
      rules: prefs,
      readingDays: goalReadingDays(
        inputs.logDays,
        days[1],
        new Set(inputs.books.filter((b) => b.format === "AUDIOBOOK").map((b) => b.id)),
        prefs,
      ),
    };
    const done = progressIn(yearGoal, `${year}-01-01`, `${year}-12-31`, ctx);
    const pace = goalPace(done, yearGoal.target, yearGoal.unit, yearClock(todayKey, year), todayRead(yearGoal, todayKey, ctx));
    return { ...totals, goal: { target: yearGoal.target, unit: yearGoal.unit, done, pace } };
  })();

  // The book read most recently first: its newest log entry, or when it
  // was started.
  const lastTouched = (b: (typeof reading)[number]) =>
    (b.progress[b.progress.length - 1]?.date ?? b.dateStarted)?.getTime() ?? 0;
  reading.sort((a, b) => lastTouched(b) - lastTouched(a) || a.title.localeCompare(b.title));

  // Books still to start whose finish-by day is near or past, soonest
  // first: there's no row of theirs above to say so.
  const now = new Date();
  const dueSoon = wantToRead
    .flatMap((b) => {
      const state = finishByState(b, null, now, prefs.timeZone);
      return state && finishBySoon(state) ? [{ book: b, state }] : [];
    })
    .sort((a, b) => a.state.due.localeCompare(b.state.due) || a.book.title.localeCompare(b.book.title));

  const { picks, suggested } = upNextWithPicks(wantToRead, seriesBooks, UP_NEXT_SHOWN);
  const next = [...picks, ...suggested];
  // What the list editor offers to add: the suggestions first, then the
  // rest of Want to Read, newest first.
  const unpicked = wantToRead.filter((b) => b.upNextRank === null);
  const suggestedFirst = upNext(unpicked, seriesBooks, unpicked.length);
  const suggestedSet = new Set(suggestedFirst);
  const others = [...suggestedFirst, ...unpicked.filter((b) => !suggestedSet.has(b))];
  const editorItem = ({ id, title, authors, coverUrl }: (typeof wantToRead)[number]) => ({
    id,
    title,
    authors,
    coverUrl,
  });
  const pileBook = ({ id, title, authors, coverUrl, pageCount }: (typeof wantToRead)[number]) => ({
    id,
    title,
    authors,
    coverUrl,
    pageCount,
  });

  const nowReading = (
    <NowReading
      books={reading}
      empty={
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-12 text-center">
          <BookOpenText className="size-10 text-muted-foreground/40" />
          <p className="text-muted-foreground">You’re not reading anything right now.</p>
          {next.length > 0 ? (
            <p className="text-sm text-muted-foreground">
              Pick one from Up next and set it to Currently Reading on its page.
            </p>
          ) : (
            <Button asChild size="sm">
              <Link href="/books/new">Add a book</Link>
            </Button>
          )}
        </div>
      }
    />
  );

  // Each card, or null where it isn't drawn: hidden, or nothing to show.
  const cards: Record<HomeCard, ReactNode> = {
    goal:
      goal && goalStatus ? (
        <DailyGoalRing
          target={goal}
          today={goalStatus.today}
          met={goalStatus.met}
          {...dailyGoalLines(goalStatus, goal, prefs)}
        />
      ) : null,
    reading:
      // Past READING_SHOWN, a line under the list says how many more.
      readingTotal > reading.length ? (
        <div className="grid gap-3">
          {nowReading}
          <p className="text-sm text-muted-foreground">
            {formatNumber(readingTotal - reading.length, prefs)} more being read, in{" "}
            <Link href="/books?shelf=READING" prefetch={false} className="underline underline-offset-4 hover:text-foreground">
              your library
            </Link>
            .
          </p>
        </div>
      ) : (
        nowReading
      ),
    soon:
      dueSoon.length > 0 ? (
        // Two across once the card is wide enough, however wide the page.
        <section className="@container grid min-w-0 gap-2" aria-labelledby="finish-soon">
          <h2 id="finish-soon" className="text-sm font-medium text-muted-foreground">
            To start soon
          </h2>
          <ul className="grid grid-cols-1 gap-2 @min-[36rem]:grid-cols-2">
            {dueSoon.map(({ book: b, state }) => (
              <li key={b.id}>
                <BookLink
                  bookId={b.id}
                  className="lift-cover flex items-start gap-3 rounded-lg border bg-card p-2.5 text-card-foreground"
                >
                  <BookCover book={b} className="cover-shadow aspect-[2/3] w-10 shrink-0" />
                  <span className="grid min-w-0 gap-1">
                    <span className="truncate font-heading text-sm font-medium">{fineText(b.title)}</span>
                    <FinishByNote
                      className="justify-self-start"
                      line={finishByLine(
                        state,
                        unitFor(b, prefs),
                        now,
                        prefs,
                        b.ownership === BookOwnership.BORROWED,
                      )}
                    />
                  </span>
                </BookLink>
              </li>
            ))}
          </ul>
        </section>
      ) : null,
    onThisDay: memories && (
      <OnThisDayCard {...onThisDay(memories.events, memories.quotes, todayKey, prefs.timeZone)} />
    ),
    upNext:
      next.length > 0 ? (
        <section className="grid min-w-0 gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <h2 className="text-sm font-medium text-muted-foreground">Up next</h2>
            <span className="flex flex-wrap items-baseline gap-x-4">
              <UpNextEditor picks={picks.map(editorItem)} others={others.slice(0, UP_NEXT_EDITOR_SHOWN).map(editorItem)} />
              <Link
                href="/reading/plan"
                className="text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              >
                Plan ahead
              </Link>
              <Link
                href="/books?shelf=WANT_TO_READ"
                className="text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              >
                All Want to Read
              </Link>
            </span>
          </div>
          {prefs.upNextLook === "pile" ? (
            <UpNextPile picks={picks.map(pileBook)} suggested={suggested.map(pileBook)} />
          ) : (
          /* Scrolls inside its own box on a phone, never the page. */
          <ul data-focus-inside="" className="scroll-row relative flex gap-3 overflow-x-auto pb-1">
            {next.map((b, i) => (
              <Fragment key={b.id}>
                {/* The reader's picks, then the suggestions. */}
                {i === picks.length && i > 0 && (
                  <li aria-hidden="true" className="my-3 w-px shrink-0 self-stretch bg-border" />
                )}
                <li className="shrink-0">
                  <BookLink bookId={b.id} className="lift-cover block w-16 sm:w-20" title={b.title}>
                    <span className="relative block">
                      <BookCover book={b} className="cover-shadow aspect-[2/3] w-full" />
                      {i < picks.length && (
                        <span
                          aria-hidden="true"
                          className="absolute top-1 left-1 grid size-5 place-items-center rounded-full bg-primary text-[10px] font-semibold text-primary-foreground tabular-nums shadow-sm ring-2 ring-background/70"
                        >
                          {i + 1}
                        </span>
                      )}
                    </span>
                    {/* A cover this small has no room for its own title. */}
                    <span aria-hidden="true" className="mt-1.5 line-clamp-2 text-[11px] leading-tight text-muted-foreground">
                      {fineText(b.title)}
                    </span>
                    {/* A cover image is named by its alt text; a drawn one isn't. */}
                    {!b.coverUrl && <span className="sr-only">{fineText(b.title)}</span>}
                    {i < picks.length && <span className="sr-only">, number {i + 1} on your list</span>}
                  </BookLink>
                </li>
              </Fragment>
            ))}
          </ul>
          )}
        </section>
      ) : null,
    year: yearCard && (
      <HomeYearCard year={year} books={yearCard.books} pages={yearCard.pages} goal={yearCard.goal} prefs={prefs} />
    ),
    streak: days && <HomeStreakCard summary={streakSummary(readingDays, todayKey, prefs.weekStart)} prefs={prefs} />,
    finished: shown.has("finished") && <HomeFinishedCard books={finished} />,
    quote: shown.has("quote") && <HomeQuoteCard quote={quote} />,
    friends: shown.has("friends") && <HomeFriendsCard friends={friends} />,
  };

  return (
    <div className="grid grid-cols-1 gap-6">
      {overdueNote && (
        <OverdueNotice
          message={overdueNote.message}
          href={overdueNote.href}
          several={overdueNote.href.startsWith("/books?")}
        />
      )}
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Now reading</h1>
        <span className="flex flex-wrap items-center gap-x-2">
          <span className="text-sm text-muted-foreground">{formatWeekdayDay(new Date(), prefs)}</span>
          <ArrangeButton kind="home" className="-my-1 -mr-2 text-muted-foreground" />
        </span>
      </div>

      <ArrangeCards
        kind="home"
        items={prefs.homeCards.map((id) => ({
          id,
          label: HOME_CARD_LABELS[id],
          node: shown.has(id) ? cards[id] || null : null,
        }))}
        hidden={prefs.hiddenHomeCards}
        defaults={[...HOME_CARDS]}
        defaultHidden={[...HOME_CARDS_OFF]}
        className={HOME_GRID}
        arrangeClassName={HOME_ARRANGE_GRID}
        sizes={{
          options: HOME_SIZE_OPTIONS,
          chosen: prefs.homeCardSizes,
          fallback: "full",
        }}
      />
    </div>
  );
}

/** Today's quote (lib/home.ts quoteOfTheDay), or null without any. */
async function quoteForToday(userId: string, todayKey: string) {
  const where = { book: { userId } };
  const count = await prisma.quote.count({ where });
  const at = quoteOfTheDay(count, todayKey);
  if (at < 0) return null;
  const row = await prisma.quote.findFirst({
    where,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    skip: at,
    select: { text: true, page: true, book: { select: { id: true, title: true } } },
  });
  return row ? { text: row.text, page: row.page, bookId: row.book.id, title: row.book.title } : null;
}

/** Friends who share their reading, each with what they're reading now. */
async function friendsReading(userId: string) {
  const sharing = (await friendsOf(userId)).filter((f) => f.sharing.reading);
  if (sharing.length === 0) return [];
  const { books } = await friendsReadingNow(
    sharing.map((f) => f.id),
    FRIEND_BOOKS,
  );
  return sharing.map((f) => ({
    username: f.username,
    books: books.filter((b) => b.userId === f.id),
  }));
}

/**
 * The books being read that Now reading shows: the ones read most
 * recently, up to READING_SHOWN, each with its newest log entries, oldest
 * first (lib/page-limits.ts); and how many are being read in all.
 */
async function loadReading(userId: string) {
  const { ids, total } = await recentlyReadIds(userId, READING_SHOWN);
  const books = await prisma.book.findMany({
    where: { userId, id: { in: ids } },
    select: {
      id: true,
      title: true,
      authors: true,
      coverUrl: true,
      status: true,
      format: true,
      pageCount: true,
      lengthMinutes: true,
      currentPage: true,
      dateStarted: true,
      finishBy: true,
      ownership: true,
      // Newest first here, turned around below: oldest first, page
      // breaking same-instant ties (the anchor first).
      progress: {
        orderBy: [{ date: "desc" }, { page: "desc" }],
        take: READING_LOG_SHOWN,
        select: { id: true, page: true, date: true, minutes: true },
      },
    },
  });
  return { books: books.map((b) => ({ ...b, progress: b.progress.reverse() })), total };
}
