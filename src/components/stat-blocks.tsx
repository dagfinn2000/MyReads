import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { MOOD_BAR, moodHref, type Mood } from "@/lib/moods";
import { cn } from "@/lib/utils";
import { Ink } from "@/components/ink-number";
import { MoodIcon } from "@/components/mood-icon";
import { Card, CardContent } from "@/components/ui/card";

/** Simple horizontal CSS bar — no chart library needed at this scale. */
export function Bar({ label, value, max }: { label: string; value: number; max: number }) {
  const pct = max > 0 ? Math.max((value / max) * 100, 2) : 0;
  return (
    <div className="grid grid-cols-[7rem_1fr_2.5rem] items-center gap-2 text-sm">
      <span className="truncate text-muted-foreground">{label}</span>
      <div className="h-2.5 rounded-full bg-muted">
        <div
          className="bar-grow h-full rounded-full bg-linear-to-r from-primary/70 to-primary"
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="text-right tabular-nums">{value}</span>
    </div>
  );
}

/** A mood's row on Stats: its icon and name, a bar in its own tint, and
 *  the count, the whole row a link to the library's books with it. */
export function MoodBar({
  mood,
  value,
  max,
  link = true,
}: {
  mood: Mood;
  value: number;
  max: number;
  /** Off where the books aren't the reader's own (a friend's year). */
  link?: boolean;
}) {
  const pct = max > 0 ? Math.max((value / max) * 100, 2) : 0;
  const row = "-mx-1 grid grid-cols-[7rem_1fr_2.5rem] items-center gap-2 rounded-md px-1 text-sm";
  const inside = (
    <>
      <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
        <MoodIcon mood={mood} />
        <span className="truncate">{mood.name}</span>
      </span>
      <div className="h-2.5 rounded-full bg-muted">
        <div className={cn("bar-grow h-full rounded-full", MOOD_BAR[mood.color])} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-right tabular-nums">{value}</span>
    </>
  );
  return link ? (
    <Link href={moodHref(mood.key)} prefetch={false} className={cn(row, "hover:bg-muted/60")}>
      {inside}
    </Link>
  ) : (
    <div className={row}>{inside}</div>
  );
}

export function StatCard({
  label,
  icon: Icon,
  note,
  change,
  children,
}: {
  label: string;
  /** A small picture of what is counted, in a tinted circle by the label. */
  icon?: LucideIcon;
  /** A small line under the number: which rule is on, what it includes. */
  note?: string;
  /** Another, set against a time before: "12 more than in 2025". */
  change?: string | null;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardContent className="pt-0">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm text-muted-foreground">{label}</p>
          {Icon && (
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
              <Icon className="size-3.5" aria-hidden="true" />
            </span>
          )}
        </div>
        <div className="mt-1 font-heading text-3xl font-semibold tracking-tight tabular-nums">
          <Ink>{children}</Ink>
        </div>
        {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
        {change && <p className="mt-1 text-xs text-muted-foreground">{change}</p>}
      </CardContent>
    </Card>
  );
}

/** A stretch of time as a stat card shows it: the numbers big, the units
 *  small, "12 h 40 min". */
export function Duration({ minutes }: { minutes: number }) {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  const unit = "text-base font-normal text-muted-foreground";
  return (
    <span>
      {h > 0 && (
        <>
          {h}
          <span className={unit}> h </span>
        </>
      )}
      {(m > 0 || h === 0) && (
        <>
          {m}
          <span className={unit}> min</span>
        </>
      )}
    </span>
  );
}
