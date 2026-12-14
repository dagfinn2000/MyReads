"use client";

import { useActionState, useId, useState, useTransition } from "react";
import Link from "next/link";
import type { Loan } from "@prisma/client";
import type { BookOwnership } from "@/lib/enums";
import { CalendarClock, HandHeart, Trash2, Undo2 } from "lucide-react";
import { deleteLoan, lendBook, returnLoan, setLoanDue } from "@/lib/actions/loans";
import type { ActionState } from "@/lib/actions/helpers";
import { formatDate, toDateInputValue } from "@/lib/display";
import { usePreferences } from "@/components/preferences-provider";
import {
  LENDING_NOTE,
  defaultDueKey,
  dueText,
  lendingMode,
  loanDue,
  outFor,
  showsLendingCard,
} from "@/lib/loans";
import { cn } from "@/lib/utils";
import { submitKeepingInput } from "@/lib/submit-form";
import { saveFailedText, saved, saving } from "@/lib/save-failure";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FriendAvatar } from "@/components/friend-avatar";
import { AnswerBorrowAsk } from "@/components/borrow-controls";

/** A friend on this server the book can be lent to. */
export interface LendingFriend {
  id: string;
  username: string;
}

/** For a copy a friend lent the reader: that loan. */
export interface LentToMe {
  from: string;
  /** Still friends with them: their name opens their page. */
  friend: boolean;
  lentAt: Date;
  dueAt: Date | null;
  returnedAt: Date | null;
}

/** A friend asking to borrow this copy. */
export interface BorrowAsk {
  id: string;
  username: string;
  createdAt: Date;
}

const friendPage = (username: string) => `/friends/${encodeURIComponent(username)}`;

/**
 * Lending panel on the book detail page: who has your copy right now, a form
 * to lend it out, and the history of everyone who has borrowed it.
 *
 * The open loan (no `returnedAt`) is what makes a book "lent out", so it gets
 * the prominent treatment; returned loans collapse into a quiet list.
 *
 * Only a copy you own can be lent. A borrowed or given-away book says so
 * instead of offering "Lend out", and a wishlist book has no card at all
 * unless it has loans on record. Loans already made always show.
 *
 * A loan can have a day it's due back, filled in from Preferences > Lending
 * and changeable while the book is out. Past it, the loan turns red.
 *
 * With friends on this server, the book can be lent to one of them, which
 * puts it in their library (lib/friend-loans.ts); friends asking to borrow
 * it are listed here to answer. A copy a friend lent the reader says whose
 * it is and when it's due back.
 */
export function LendingCard({
  bookId,
  ownership,
  borrowedFrom,
  loans,
  friends = [],
  asks = [],
  lentToMe = null,
}: {
  bookId: string;
  ownership: BookOwnership;
  /** Who a borrowed copy is from, if the reader said. */
  borrowedFrom?: string | null;
  /** Newest first. */
  loans: Loan[];
  friends?: LendingFriend[];
  asks?: BorrowAsk[];
  lentToMe?: LentToMe | null;
}) {
  const [showForm, setShowForm] = useState(false);
  const prefs = usePreferences();
  const [, startTransition] = useTransition();

  const [state, formAction, pending] = useActionState(
    async (prev: ActionState, formData: FormData): Promise<ActionState> => {
      const result = await saved(lendBook(bookId, prev, formData));
      if (result.success) setShowForm(false);
      return result;
    },
    {},
  );

  const open = loans.find((l) => l.returnedAt === null) ?? null;
  const openFriend = open?.borrowerId ? friends.find((f) => f.id === open.borrowerId) : undefined;
  const past = loans.filter((l) => l.returnedAt !== null);
  const due = open ? loanDue(open.dueAt, new Date(), prefs.timeZone || undefined) : null;
  const overdue = due?.kind === "overdue";

  if (!showsLendingCard(ownership, loans.length)) return null;
  const mode = lendingMode(ownership);
  const canLend = mode === "lendable";
  // If the ownership changes while the form is open, the form hides and the
  // card falls back to its note rather than going blank.
  const formOpen = canLend && showForm && !open;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle>Lending</CardTitle>
        {canLend && !open && !formOpen && (
          <Button variant="outline" size="sm" onClick={() => setShowForm(true)}>
            <HandHeart data-slot="icon" />
            Lend out
          </Button>
        )}
      </CardHeader>
      <CardContent className="grid gap-4">
        {open ? (
          <div
            className={cn(
              "flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm",
              overdue
                ? "border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/40"
                : "border-amber-300 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40",
            )}
          >
            <div className="min-w-0">
              <p className="font-medium">
                Lent to{" "}
                {openFriend ? (
                  <Link href={friendPage(openFriend.username)} className="underline-offset-2 hover:underline">
                    {openFriend.username}
                  </Link>
                ) : (
                  open.borrower
                )}
              </p>
              <p className="text-muted-foreground">
                Since {formatDate(open.lentAt, prefs)} ·{" "}
                {outFor(new Date(open.lentAt), new Date())}
              </p>
              <DueLine
                key={open.dueAt?.toString() ?? "none"}
                loanId={open.id}
                dueAt={open.dueAt}
                lentAt={open.lentAt}
                text={due ? dueText(due) : ""}
                overdue={overdue}
              />
              {open.note && (
                <p className="own-words mt-1 break-words text-muted-foreground">{open.note}</p>
              )}
              {open.borrowerBookId && (
                <p className="mt-1 text-muted-foreground">
                  It’s in {openFriend?.username ?? open.borrower}’s library as borrowed from you.
                </p>
              )}
            </div>
            <Button
              size="sm"
              onClick={() => startTransition(async () => void (await saving(returnLoan(open.id))))}
            >
              <Undo2 data-slot="icon" />
              Mark returned
            </Button>
          </div>
        ) : lentToMe && !formOpen ? (
          <FriendsLoan loan={lentToMe} />
        ) : (
          !formOpen && (
            <p className="text-sm text-muted-foreground">
              {mode === "borrowed" && borrowedFrom
                ? `Borrowed from ${borrowedFrom}. It isn’t yours to lend.`
                : LENDING_NOTE[mode]}
            </p>
          )
        )}

        {asks.length > 0 && !formOpen && (
          <BorrowAsks asks={asks} lentOut={!!open} canLend={canLend} />
        )}

        {formOpen && (
          <form
            action={formAction}
            onSubmit={submitKeepingInput(formAction)}
            className="grid gap-3"
          >
            <div className="grid gap-3 sm:grid-cols-[1fr_10rem_10rem]">
              <LendTo friends={friends} />
              <LendDates />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="loan-note">Note</Label>
              <Input
                id="loan-note"
                name="note"
                placeholder="Optional — e.g. “wants it back by Christmas”"
                maxLength={500}
              />
            </div>
            {state.error && (
              <p role="alert" className="text-sm text-destructive">{state.error}</p>
            )}
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={pending}>
                {pending ? "Saving…" : "Lend out"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowForm(false)}
              >
                Cancel
              </Button>
            </div>
          </form>
        )}

        {past.length > 0 && (
          <div className="grid gap-1">
            <p className="text-sm font-medium text-muted-foreground">
              Previously lent to
            </p>
            <ul className="grid gap-1 text-sm">
              {past.map((loan) => (
                <li
                  key={loan.id}
                  className="flex items-center justify-between gap-2 border-b py-1 last:border-0"
                >
                  <span className="min-w-0">
                    <span className="font-medium">{loan.borrower}</span>
                    <span className="text-muted-foreground">
                      {" · "}
                      {formatDate(loan.lentAt, prefs)} – {formatDate(loan.returnedAt, prefs)}
                    </span>
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    title="Delete this record"
                    onClick={() => startTransition(async () => void (await saving(deleteLoan(loan.id))))}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** Who it's lent to: a name, or with friends on this server one of them,
 *  whose library it then shows up in. */
const SOMEONE_ELSE = "someone-else";

function LendTo({ friends }: { friends: LendingFriend[] }) {
  const [to, setTo] = useState(SOMEONE_ELSE);
  const labelId = useId();
  const friend = friends.find((f) => f.id === to);
  const name = (
    <Input
      id="borrower"
      name="borrower"
      placeholder="Name"
      aria-label={friends.length > 0 ? "Their name" : undefined}
      required
      maxLength={100}
      autoFocus
    />
  );
  if (friends.length === 0) {
    return (
      <div className="grid gap-2">
        <Label htmlFor="borrower">Lent to</Label>
        {name}
      </div>
    );
  }
  return (
    <div className="grid content-start gap-2">
      <Label id={labelId}>Lent to</Label>
      <Select value={to} onValueChange={setTo}>
        <SelectTrigger className="w-full" aria-labelledby={labelId}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {friends.map((f) => (
            <SelectItem key={f.id} value={f.id}>
              {f.username}
            </SelectItem>
          ))}
          <SelectItem value={SOMEONE_ELSE}>Someone else</SelectItem>
        </SelectContent>
      </Select>
      {friend ? (
        <>
          <input type="hidden" name="friendId" value={friend.id} />
          <p className="text-xs text-muted-foreground">
            It shows up in {friend.username}’s library as borrowed from you.
          </p>
        </>
      ) : (
        name
      )}
    </div>
  );
}

/** A copy a friend lent the reader: whose it is, and when it's due back. */
function FriendsLoan({ loan }: { loan: LentToMe }) {
  const prefs = usePreferences();
  const from = loan.friend ? (
    <Link href={friendPage(loan.from)} className="underline-offset-2 hover:underline">
      {loan.from}
    </Link>
  ) : (
    loan.from
  );
  if (loan.returnedAt) {
    return (
      <p className="text-sm text-muted-foreground">
        Borrowed from {from}, and given back on {formatDate(loan.returnedAt, prefs)}.
      </p>
    );
  }
  const due = loanDue(loan.dueAt, new Date(), prefs.timeZone || undefined);
  const overdue = due.kind === "overdue";
  return (
    <div className="grid gap-0.5 rounded-lg border p-3 text-sm">
      <p className="font-medium">Lent to you by {from}</p>
      <p className="text-muted-foreground">
        Since {formatDate(loan.lentAt, prefs)} · {outFor(new Date(loan.lentAt), new Date())}
      </p>
      {loan.dueAt && (
        <p className={overdue ? "font-medium text-red-700 dark:text-red-300" : "text-muted-foreground"}>
          Due back {formatDate(loan.dueAt, prefs)} · {dueText(due)}
        </p>
      )}
    </div>
  );
}

/** Friends asking to borrow this copy, each with a way to answer. */
function BorrowAsks({ asks, lentOut, canLend }: { asks: BorrowAsk[]; lentOut: boolean; canLend: boolean }) {
  const prefs = usePreferences();
  return (
    <div className="grid gap-2">
      <p className="text-sm font-medium text-muted-foreground">
        {lentOut ? "Asking to borrow it next" : "Asking to borrow it"}
      </p>
      <ul className="grid gap-2 text-sm">
        {asks.map((ask) => (
          <li key={ask.id} className="flex flex-wrap items-center gap-2">
            <FriendAvatar username={ask.username} className="size-7 text-xs" />
            <span className="min-w-32 flex-1">
              <Link href={friendPage(ask.username)} className="font-medium underline-offset-2 hover:underline">
                {ask.username}
              </Link>
              <span className="text-muted-foreground"> · asked {formatDate(ask.createdAt, prefs)}</span>
            </span>
            <AnswerBorrowAsk id={ask.id} username={ask.username} lentOut={lentOut || !canLend} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The lend form's two dates. The due date starts "Lend books for" days after
 * the lent date (Preferences > Lending) and follows it until it's changed
 * by hand.
 */
function LendDates() {
  const prefs = usePreferences();
  const today = toDateInputValue(new Date(), prefs.timeZone);
  const [lent, setLent] = useState(today);
  const [due, setDue] = useState(() => defaultDueKey(today, prefs.loanPeriod));
  const [dueTouched, setDueTouched] = useState(false);

  return (
    <>
      <div className="grid gap-2">
        <Label htmlFor="lentAt">Date</Label>
        <Input
          id="lentAt"
          name="lentAt"
          type="date"
          value={lent}
          onChange={(e) => {
            setLent(e.target.value);
            if (!dueTouched && e.target.value) {
              setDue(defaultDueKey(e.target.value, prefs.loanPeriod));
            }
          }}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="dueAt">Due back</Label>
        <Input
          id="dueAt"
          name="dueAt"
          type="date"
          value={due}
          min={lent || undefined}
          onChange={(e) => {
            setDue(e.target.value);
            setDueTouched(true);
          }}
        />
      </div>
    </>
  );
}

/** "Due back 30 Nov · in 5 days", with a way to change or set it. */
function DueLine({
  loanId,
  dueAt,
  lentAt,
  text,
  overdue,
}: {
  loanId: string;
  dueAt: Date | null;
  lentAt: Date;
  text: string;
  overdue: boolean;
}) {
  const prefs = usePreferences();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(toDateInputValue(dueAt, prefs.timeZone));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save(next: string) {
    setError(null);
    startTransition(async () => {
      const err = await setLoanDue(loanId, next).catch(saveFailedText);
      if (err) setError(err);
      else setEditing(false);
    });
  }

  if (editing) {
    return (
      <form
        className="mt-2 flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          save(value);
        }}
      >
        <Label htmlFor={`due-${loanId}`} className="sr-only">
          Due back
        </Label>
        <Input
          id={`due-${loanId}`}
          type="date"
          value={value}
          min={toDateInputValue(lentAt, prefs.timeZone)}
          onChange={(e) => setValue(e.target.value)}
          className="h-8 w-40"
          autoFocus
        />
        <Button type="submit" size="sm" disabled={pending}>
          Save
        </Button>
        {dueAt && (
          <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => save("")}>
            No due date
          </Button>
        )}
        <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
          Cancel
        </Button>
        {error && <p role="alert" className="w-full text-destructive">{error}</p>}
      </form>
    );
  }

  return (
    <p
      className={cn(
        "flex flex-wrap items-center gap-x-2",
        overdue ? "font-medium text-red-700 dark:text-red-300" : "text-muted-foreground",
      )}
    >
      {dueAt ? (
        <>
          <span>
            Due back {formatDate(dueAt, prefs)} · {text}
          </span>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="font-normal text-muted-foreground underline underline-offset-2 hover:text-foreground"
          >
            Change
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="inline-flex items-center gap-1 underline-offset-2 hover:text-foreground hover:underline"
        >
          <CalendarClock className="size-3.5" aria-hidden />
          Set a due date
        </button>
      )}
    </p>
  );
}
