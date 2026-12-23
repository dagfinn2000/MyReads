"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { CalendarPlus, Check, Copy, Gauge, Link2, RefreshCw } from "lucide-react";
import { readNext } from "@/lib/actions/up-next";
import { makeCalendarLink, setCalendarPlan, turnOffCalendarLink } from "@/lib/actions/calendar-feed";
import { savePreferences } from "@/lib/actions/preferences";
import { webcalUrl } from "@/lib/calendar-feed-url";
import { PLAN_PACE_MAX } from "@/lib/preferences";
import { saved, saving } from "@/lib/save-failure";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SignInAgain } from "@/components/sign-in-again";

/**
 * The pace Plan ahead plans at: the reader's own of late, or one they set
 * (Preferences.planPace). Shown as a line with "Change"; the form opens in
 * its place.
 */
export function PlanPace({
  line,
  own,
  usual,
  open: startOpen = false,
}: {
  /** "At about 38 pages a day, your pace over the last 90 days." */
  line: string;
  own: boolean;
  /** The reader's pace of late, rounded, if they have one. */
  usual: number | null;
  open?: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  const [pending, start] = useTransition();
  const [value, setValue] = useState(String(usual ?? 30));
  // Planned or cancelled, focus goes back to Change pace.
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open) document.querySelector<HTMLElement>("[data-change-pace]")?.focus();
    wasOpen.current = open;
  }, [open]);

  const save = (planPace: number) =>
    start(async () => {
      if (await saving(savePreferences({ planPace }))) setOpen(false);
    });

  if (!open) {
    return (
      <p className="flex flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground">
        <span>{line}</span>
        <button
          type="button"
          className="underline-offset-2 hover:text-foreground hover:underline"
          data-change-pace
          onClick={() => setOpen(true)}
        >
          Change pace
        </button>
      </p>
    );
  }
  const pages = Number(value);
  const valid = Number.isInteger(pages) && pages >= 1 && pages <= PLAN_PACE_MAX;
  return (
    <form
      className="flex flex-wrap items-center gap-2 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) save(pages);
      }}
    >
      <Gauge className="size-4 text-muted-foreground" aria-hidden="true" />
      <label htmlFor="plan-pace">Plan at</label>
      <Input
        id="plan-pace"
        type="number"
        inputMode="numeric"
        min={1}
        max={PLAN_PACE_MAX}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="h-8 w-20 tabular-nums"
        autoFocus
      />
      <span>pages a day</span>
      <Button type="submit" size="sm" disabled={!valid || pending}>
        Plan
      </Button>
      {own && (
        <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => save(0)}>
          {usual ? "Use my own pace" : "Forget this pace"}
        </Button>
      )}
      <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => setOpen(false)}>
        Cancel
      </Button>
    </form>
  );
}

/** "Read it next": the book to the top of Up next, for one the plan
 *  finishes after its day. */
export function ReadNextButton({ bookId }: { bookId: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-7 px-2.5 text-xs"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            try {
              const result = await readNext(bookId);
              if (result.error) setError(result.error);
            } catch {
              setError("That didn’t save. Try again.");
            }
          })
        }
      >
        Read it next
      </Button>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </span>
  );
}

export interface CalendarState {
  /** "cal_Xy4q": the start of the link in use. */
  start: string;
  plan: boolean;
  /** "Made 21 Dec", "last read by a calendar app today". */
  made: string;
  used: string | null;
}

/**
 * The reading calendar (lib/calendar-feed.ts): make a private link for a
 * calendar app, shown once with Copy and "Add to calendar"; then whether
 * the plan goes in it, a new link, or none.
 */
export function CalendarLinkCard({
  feed,
  noPassword = null,
}: {
  feed: CalendarState | null;
  /** An account single sign-on made: a recent sign-in stands in for the
   *  password it doesn't have (lib/password-check.ts). */
  noPassword?: { name: string; fresh: boolean } | null;
}) {
  const [pending, start] = useTransition();
  // Making a link asks for the password first, as an API key does.
  const [asking, setAsking] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);
  // Shown at once; the saved value comes back with the page.
  const [plan, setPlan] = useOptimistic(feed?.plan ?? true);
  const linkBox = useRef<HTMLInputElement>(null);
  // Making a link takes away the button pressed: the new link takes the
  // focus instead, selected, ready to copy. Turned off, focus goes to
  // Make a calendar link.
  const hadFeed = useRef(feed != null);
  useEffect(() => {
    if (url) linkBox.current?.focus();
  }, [url]);
  useEffect(() => {
    if (hadFeed.current && !feed) document.querySelector<HTMLElement>("[data-calendar-make]")?.focus();
    hadFeed.current = feed != null;
  }, [feed]);
  const confirmNewLink = (yes: boolean) => {
    setConfirmNew(yes);
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(yes ? "[data-calendar-keep]" : "[data-calendar-new]")?.focus(),
    );
  };

  const send = (typed: string) =>
    start(async () => {
      setError(null);
      const res = await saved(makeCalendarLink(typed));
      if (res.error || !res.path) return setError(res.error ?? "That didn’t work. Try again.");
      setUrl(new URL(res.path, window.location.origin).href);
      setCopied(false);
      setConfirmNew(false);
      setAsking(false);
      setPassword("");
    });
  // No password to ask for: the server checks the sign-in is recent instead.
  const make = () => (noPassword?.fresh ? send("") : setAsking(true));

  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // Clipboard refused: the link is selected in its box to copy by hand.
      document.getElementById("calendar-link")?.focus();
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarPlus className="size-4 text-muted-foreground" aria-hidden="true" />
          In your calendar
        </CardTitle>
        <CardDescription>
          Your Finish by days, the days books are due back{feed && !plan ? "" : ", and this plan"}, in
          Apple Calendar, Google Calendar, Outlook or any calendar app, kept up to date.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        {url ? (
          <div className="grid gap-2">
            <label htmlFor="calendar-link" className="font-medium">
              Your calendar link
            </label>
            <Input
              ref={linkBox}
              id="calendar-link"
              readOnly
              value={url}
              onFocus={(e) => e.currentTarget.select()}
              className="font-mono text-xs"
            />
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" onClick={copy}>
                {copied ? <Check data-slot="icon" /> : <Copy data-slot="icon" />}
                {copied ? "Copied" : "Copy link"}
              </Button>
              <Button asChild variant="outline" size="sm">
                <a href={webcalUrl(url)}>
                  <CalendarPlus data-slot="icon" />
                  Add to calendar
                </a>
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              It’s shown only now, so copy it before you leave. In Google Calendar, add it under Other
              calendars › From URL. Anyone with the link can see these days and titles: keep it to yourself.
            </p>
          </div>
        ) : feed ? (
          <p className="flex items-start gap-2 text-muted-foreground">
            <Link2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span className="grid gap-0.5">
              <span>
                Your link: <span className="font-mono text-xs text-foreground">{feed.start}…</span>
              </span>
              <span>
                {feed.made}
                {feed.used ? `, ${feed.used}` : ", not read by a calendar app yet"}.
              </span>
            </span>
          </p>
        ) : null}

        {feed && (
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={plan}
              onChange={(e) => {
                const on = e.target.checked;
                start(async () => {
                  setPlan(on);
                  await saving(setCalendarPlan(on));
                });
              }}
            />
            Put this plan in it too
          </label>
        )}

        {asking && noPassword && !noPassword.fresh ? (
          <SignInAgain name={noPassword.name} what="make a calendar link" back="/reading/plan" />
        ) : asking ? (
          <form
            className="grid gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              send(password);
            }}
          >
            <Label htmlFor="calendar-password">Your password</Label>
            <Input
              id="calendar-password"
              type="password"
              autoComplete="current-password"
              required
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" disabled={pending || !password}>
                <Link2 data-slot="icon" />
                {feed ? "Make a new link" : "Make a calendar link"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={pending}
                onClick={() => {
                  setAsking(false);
                  setPassword("");
                  setError(null);
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        ) : null}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          {!asking && !feed && !url && (
            <Button type="button" size="sm" disabled={pending} data-calendar-make onClick={make}>
              <Link2 data-slot="icon" />
              Make a calendar link
            </Button>
          )}
          {feed &&
            !url &&
            !asking &&
            (confirmNew ? (
              <>
                <Button type="button" size="sm" disabled={pending} onClick={make}>
                  Make a new link
                </Button>
                <Button type="button" variant="ghost" size="sm" data-calendar-keep onClick={() => confirmNewLink(false)}>
                  Keep this one
                </Button>
                <p className="basis-full text-xs text-muted-foreground">
                  The link you have now stops working, so any calendar using it stops updating.
                </p>
              </>
            ) : (
              <>
                <Button type="button" variant="outline" size="sm" data-calendar-new onClick={() => confirmNewLink(true)}>
                  <RefreshCw data-slot="icon" />
                  New link
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      await saving(turnOffCalendarLink());
                    })
                  }
                >
                  Turn off
                </Button>
              </>
            ))}
        </div>
      </CardContent>
    </Card>
  );
}
