"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { Check, Copy, Users } from "lucide-react";
import { setSharing } from "@/lib/actions/friends";
import { saving } from "@/lib/save-failure";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { friendHref } from "@/components/friend-header";

/** The page's origin never changes while it's open. */
function noChange() {
  return () => {};
}

/**
 * "Share" on the reader's own Year in review, once they have friends: the
 * "My year in review" switch from Friends › What friends can see, and the
 * address of this year as friends open it, to copy and send. Every year
 * goes with the one switch, as on the Friends page.
 */
export function YearShareButton({
  year,
  username,
  shared: initial,
}: {
  year: number;
  username: string;
  shared: boolean;
}) {
  const [shared, setShared] = useState(initial);
  const [copied, setCopied] = useState(false);
  const [, startTransition] = useTransition();
  const origin = useSyncExternalStore(noChange, () => window.location.origin, () => "");
  const link = `${origin}${friendHref.year(username, year)}`;

  function flip(on: boolean) {
    setShared(on);
    startTransition(async () => {
      if (!(await saving(setSharing("year", on)))) setShared(!on);
    });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard (plain http): the address is on show to copy by hand.
    }
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="sm" aria-label={`Share ${year} with friends`}>
          <Users data-slot="icon" />
          <span className="max-sm:sr-only">Share</span>
          {shared && <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="grid w-80 gap-3 text-sm">
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            checked={shared}
            onChange={(e) => flip(e.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-primary"
          />
          <span className="grid gap-0.5">
            <span className="font-medium">Friends can see my year in review</span>
            <span className="text-xs text-muted-foreground">
              Every year’s, from your page in their Friends: the books, numbers, top tags and moods, calendar and
              story. Never your notes, quotes or goals.
            </span>
          </span>
        </label>
        {shared && (
          <div className="grid gap-1.5">
            <p className="text-xs text-muted-foreground">Send a friend straight to {year}:</p>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-md border px-2 py-1 text-xs select-all">{link}</code>
              <Button type="button" size="sm" variant="outline" onClick={copy}>
                {copied ? <Check data-slot="icon" /> : <Copy data-slot="icon" />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>
        )}
        <Link href="/friends#sharing" className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
          Everything friends can see
        </Link>
      </PopoverContent>
    </Popover>
  );
}
