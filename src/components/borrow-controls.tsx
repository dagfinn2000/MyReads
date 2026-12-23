"use client";

import { useState, useTransition } from "react";
import { HandHeart, Hand } from "lucide-react";
import { askToBorrow, cancelBorrowAsk, lendToAsker, turnDownBorrowAsk } from "@/lib/actions/borrowing";
import { letGoOfLoan } from "@/lib/actions/loans";
import { saved, saving } from "@/lib/save-failure";
import { Button } from "@/components/ui/button";

/**
 * Asking to borrow a friend's book, and answering a friend who asked
 * (lib/actions/borrowing.ts). Used on the Friends page, a friend's book
 * page and the Lending card of the asked-for book.
 */

/** "Lend it" and "Not now" for a friend's ask. While the book is out, only
 *  "Not now". */
export function AnswerBorrowAsk({
  id,
  username,
  title,
  lentOut = false,
}: {
  id: string;
  username: string;
  /** For the buttons' names where the row doesn't say which book. */
  title?: string;
  lentOut?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // The buttons' names start with what they say, so a reader who speaks to
  // their computer can say "Lend it" (WCAG 2.5.3, label in name).
  const what = title ? `: ${title}` : "";
  return (
    <span className="grid justify-items-end gap-1">
      <span className="flex gap-2">
        {!lentOut && (
          <Button
            size="sm"
            disabled={pending}
            aria-label={`Lend it to ${username}${what}`}
            onClick={() =>
              startTransition(async () => {
                const result = await saved(lendToAsker(id));
                setError(result.error ?? null);
              })
            }
          >
            <HandHeart data-slot="icon" />
            Lend it
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          aria-label={`Not now, ${username}`}
          onClick={() => startTransition(async () => void (await saving(turnDownBorrowAsk(id))))}
        >
          Not now
        </Button>
      </span>
      {error && (
        <span role="alert" className="text-sm text-destructive">
          {error}
        </span>
      )}
    </span>
  );
}

/** "Ask to borrow" on a friend's book, or the ask already made with a way
 *  to take it back. */
export function AskToBorrow({ friend, bookId, asked }: { friend: string; bookId: string; asked: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (asked) {
    return (
      <span className="flex flex-wrap items-center gap-2 text-sm" role="status">
        <span>You asked {friend} to borrow it.</span>
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          aria-label="Cancel your ask"
          onClick={() => startTransition(async () => void (await saving(cancelBorrowAsk(bookId))))}
        >
          Cancel
        </Button>
      </span>
    );
  }
  return (
    <span className="grid gap-1">
      <Button
        variant="outline"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await saved(askToBorrow(friend, bookId));
            setError(result.error ?? null);
          })
        }
      >
        <Hand data-slot="icon" />
        Ask to borrow
      </Button>
      {error && (
        <span role="alert" className="text-sm text-destructive">
          {error}
        </span>
      )}
    </span>
  );
}

/** Take back an ask, from the Friends page's list. */
export function CancelBorrowAsk({ bookId, title }: { bookId: string; title: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={pending}
      aria-label={`Stop asking for ${title}`}
      onClick={() => startTransition(async () => void (await saving(cancelBorrowAsk(bookId))))}
    >
      Cancel
    </Button>
  );
}

/** "Remove" beside a book a friend lent you: off the list, and no longer
 *  linked to your copy (lib/actions/loans.ts). */
export function LetGoOfLoan({ loanId, title, owner }: { loanId: string; title: string; owner: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={pending}
      aria-label={`Take ${title} from ${owner} off your list`}
      title="Off this list. Your copy stays, to keep or delete."
      onClick={() => startTransition(async () => void (await saving(letGoOfLoan(loanId))))}
    >
      Remove
    </Button>
  );
}
