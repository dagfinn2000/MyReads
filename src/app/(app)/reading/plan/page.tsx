import Link from "next/link";
import { ArrowLeft, CalendarRange } from "lucide-react";
import { ReadingStatus } from "@/lib/enums";
import { prisma } from "@/lib/prisma";
import { getPreferences, signedInUser } from "@/lib/current-user";
import { noPasswordState } from "@/lib/password-check";
import { dayKey, daysFrom } from "@/lib/dates";
import { formatDate, formatNumber, MONTHS_LONG } from "@/lib/display";
import { fineText } from "@/lib/fine-type";
import {
  dueLine,
  monthTicks,
  paceSource,
  paceText,
  planDay,
  stepSize,
  stepWhen,
  type PlanStep,
} from "@/lib/plan-ahead";
import { loadPlan, type PlanQueryBook } from "@/lib/plan-query";
import { BookCover } from "@/components/book-card";
import { BookLink } from "@/components/book-link";
import { FinishByNote } from "@/components/finish-by-note";
import { CalendarLinkCard, PlanPace, ReadNextButton } from "@/components/plan-controls";
import { PlanStrip } from "@/components/plan-strip";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Plan ahead · MyReads" };

/**
 * Plan ahead (lib/plan-ahead.ts): what's being read and what's up next,
 * one after another at the reader's pace, with the day each is likely
 * started and finished, and whether that gets a book in by its Finish by
 * day. A strip shows the whole plan at a glance; the reading calendar link
 * puts it, and the days books are due, in a calendar app.
 */
export default async function PlanAheadPage() {
  const { id: userId } = await signedInUser();
  const prefs = await getPreferences();
  const [loaded, feed, noPassword] = await Promise.all([
    loadPlan(userId, prefs),
    prisma.calendarFeed.findUnique({
      where: { userId },
      select: { start: true, plan: true, createdAt: true, lastUsedAt: true },
    }),
    noPasswordState(userId),
  ]);
  const { plan, usual, own, today, books } = loaded;
  const empty = books.reading.length + books.picks.length + books.suggested.length === 0;

  const onDay = (d: Date) => (dayKey(d, prefs.timeZone) === today ? "today" : formatDate(d, prefs));
  const paceLine = plan
    ? `At ${paceText(plan.pace)}, ${paceSource(own)}, one book after another.`
    : "No reading logged in the last 90 days, so there’s no pace to plan at yet.";

  return (
    <div className="grid grid-cols-1 gap-5">
      <p className="text-sm">
        <Link href="/reading" className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden />
          Now reading
        </Link>
      </p>
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Plan ahead</h1>
        <PlanPace
          line={paceLine}
          own={own}
          usual={usual ? Math.max(Math.round(usual), 1) : null}
          open={!plan && !empty}
        />
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid min-w-0 gap-6">
          {empty ? (
            <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-14 text-center">
              <CalendarRange className="size-10 text-muted-foreground/40" />
              <p className="max-w-prose text-muted-foreground">
                Nothing to plan yet. Start a book, or put some on Up next from their pages, and this
                works out when you’ll get to each.
              </p>
            </div>
          ) : plan ? (
            <>
              <Strip steps={plan.steps} pace={plan.pace} today={today} prefs={prefs} />
              <Timeline steps={plan.steps} today={today} prefs={prefs} />
            </>
          ) : (
            <Timeline
              steps={[...books.reading, ...books.picks, ...books.suggested].map((book) => undated(book, books.picks))}
              today={today}
              prefs={prefs}
              undatedList
            />
          )}
        </div>
        <aside className="grid gap-4">
          <CalendarLinkCard
            noPassword={noPassword}
            feed={
              feed && {
                start: feed.start,
                plan: feed.plan,
                made: `Made ${onDay(feed.createdAt)}`,
                used: feed.lastUsedAt ? `last read by a calendar app ${onDay(feed.lastUsedAt)}` : null,
              }
            }
          />
          <p className="px-1 text-xs leading-relaxed text-muted-foreground">
            The plan reads what you’re reading first (the one due soonest, then the one nearest its end),
            then your Up next list in its order, then the suggestions. Reading two at once takes as long
            as one after the other, so the last day comes out the same. A book with no page count is
            planned at the length you usually read.
          </p>
        </aside>
      </div>
    </div>
  );
}

type Prefs = Awaited<ReturnType<typeof getPreferences>>;

/** A step for a plan without a pace: the order, no days. */
function undated(book: PlanQueryBook, picks: PlanQueryBook[]): PlanStep<PlanQueryBook> {
  const rank = picks.indexOf(book);
  return {
    book,
    kind: book.status === ReadingStatus.READING ? "reading" : rank >= 0 ? "pick" : "suggested",
    rank: rank >= 0 ? rank + 1 : null,
    pages: 0,
    guessed: false,
    start: "",
    finish: "",
    days: 0,
    due: null,
    late: 0,
  };
}

function Strip({
  steps,
  pace,
  today,
  prefs,
}: {
  steps: PlanStep<PlanQueryBook>[];
  pace: number;
  today: string;
  prefs: Prefs;
}) {
  const pages = steps.reduce((n, s) => n + Math.max(s.pages, 1), 0);
  if (!steps.length || pages <= 0) return null;
  // Where a day starts along the strip: the pages read before it.
  const at = (day: number) => (day * pace) / pages;
  const end = steps[steps.length - 1].finish;
  const ticks = monthTicks(today, end)
    .map((t) => ({ at: at(t.day), label: t.label }))
    .filter((t) => t.at > 0.04 && t.at < 0.96);
  const marks = steps.flatMap((s) => {
    const line = dueLine(s, today, prefs);
    if (!s.due || !line) return [];
    const day = daysFrom(today, s.due) + 1; // the end of its day
    if (day > pages / pace + 1) return [];
    return [{ at: at(Math.max(day, 0)), label: `${fineText(s.book.title)}: ${line.label}`, late: line.tone === "late" }];
  });
  const endText = `All read around ${planDay(end, today, prefs)}`;
  return (
    <PlanStrip
      books={steps.map((s) => ({
        id: s.book.id,
        title: s.book.title,
        coverUrl: s.book.coverUrl,
        pages: s.pages,
        reading: s.kind === "reading",
        when: stepWhen(s, today, prefs),
      }))}
      ticks={ticks}
      marks={marks}
      start="Today"
      end={endText}
      label={`Your plan: ${steps.length} ${steps.length === 1 ? "book" : "books"}, ${formatNumber(pages, prefs)} pages. ${endText}.`}
    />
  );
}

/** The heading a step goes under: "Reading now", or the month it starts. */
function groupOf(step: PlanStep, undatedList: boolean): string {
  if (step.kind === "reading") return "Reading now";
  if (undatedList) return step.kind === "pick" ? "Your Up next list" : "Suggested";
  const [y, m] = step.start.split("-").map(Number);
  return `${MONTHS_LONG[m - 1]} ${y}`;
}

function Timeline({
  steps,
  today,
  prefs,
  undatedList = false,
}: {
  steps: PlanStep<PlanQueryBook>[];
  today: string;
  prefs: Prefs;
  undatedList?: boolean;
}) {
  const groups: { title: string; steps: PlanStep<PlanQueryBook>[] }[] = [];
  for (const step of steps) {
    const title = groupOf(step, undatedList);
    const last = groups[groups.length - 1];
    if (last?.title === title) last.steps.push(step);
    else groups.push({ title, steps: [step] });
  }
  // The first book of the reader's own list still to start, which "Read it
  // next" can't move any further up.
  const firstPick = steps.find((s) => s.kind === "pick")?.book.id;

  return (
    <div className="grid gap-5">
      {groups.map((group, g) => (
        <section key={g} className="grid gap-2" aria-labelledby={`plan-group-${g}`}>
          <h2 id={`plan-group-${g}`} className="text-sm font-medium text-muted-foreground">
            {group.title}
          </h2>
          <ol className="plan-timeline grid">
            {group.steps.map((step) => {
              const due = undatedList ? null : dueLine(step, today, prefs);
              const late = due?.tone === "late";
              const canMove = late && step.book.status === ReadingStatus.WANT_TO_READ && step.book.id !== firstPick;
              return (
                <li key={step.book.id} className="relative grid grid-cols-[auto_minmax(0,1fr)] gap-3 py-2 pl-5">
                  <span
                    aria-hidden="true"
                    className="absolute top-0 bottom-0 left-[0.3rem] w-px bg-border [li:first-child>&]:top-5 [li:last-child>&]:bottom-auto [li:last-child>&]:h-5"
                  />
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute top-5 left-0 size-[0.65rem] rounded-full ring-4 ring-background",
                      step.kind === "reading" ? "bg-primary" : late ? "bg-rose-500" : "bg-muted-foreground/50",
                    )}
                  />
                  <BookLink bookId={step.book.id} className="lift-cover relative block w-12 shrink-0 self-start" tabIndex={-1} aria-hidden="true">
                    <BookCover book={step.book} className="cover-shadow aspect-[2/3] w-full" />
                    {step.rank !== null && (
                      <span className="absolute -top-1.5 -left-1.5 grid size-5 place-items-center rounded-full bg-primary text-[10px] font-semibold text-primary-foreground tabular-nums shadow-sm ring-2 ring-background/70">
                        {step.rank}
                      </span>
                    )}
                  </BookLink>
                  <div className="grid min-w-0 content-start gap-0.5">
                    <BookLink bookId={step.book.id} className="truncate font-heading font-medium hover:underline">
                      {fineText(step.book.title)}
                    </BookLink>
                    {step.book.authors.length > 0 && (
                      <p className="truncate text-xs text-muted-foreground">{step.book.authors.join(", ")}</p>
                    )}
                    {!undatedList && <p className="text-sm">{stepWhen(step, today, prefs)}</p>}
                    <p className="text-xs text-muted-foreground">
                      {undatedList
                        ? step.rank !== null
                          ? `Number ${step.rank} on your list`
                          : step.kind === "suggested"
                            ? "Suggested"
                            : "Reading now"
                        : `${stepSize(step, prefs)}${step.kind === "suggested" ? " · suggested" : ""}`}
                    </p>
                    {due && (
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <FinishByNote line={due} />
                        {canMove && <ReadNextButton bookId={step.book.id} />}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
