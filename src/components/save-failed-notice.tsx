"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { CloudAlert } from "lucide-react";
import {
  SAVE_AGAIN,
  currentSaveFailure,
  dismissSaveFailure,
  subscribeSaveFailure,
} from "@/lib/save-failure";
import { useServerBack } from "@/lib/use-server-back";
import { Button } from "@/components/ui/button";

/**
 * Says that a save didn't go through, for the buttons, chips and switches
 * that have nowhere of their own to say it (`saving()` in
 * lib/save-failure.ts). It sits at the foot of the page, over nothing the
 * reader was doing, and stays until closed or until they move to another
 * page, so a failure is never missed nor left behind. Read out as it shows.
 * One that says MyReads can't be reached stops saying so once it can.
 */
export function SaveFailedNotice() {
  const failure = useSyncExternalStore(subscribeSaveFailure, currentSaveFailure, () => null);
  const server = useServerBack(failure?.passes ? failure : null);
  const answers = server === "back" || server === "answers";
  const pathname = usePathname();
  const shownOn = useRef(pathname);

  useEffect(() => {
    if (failure) shownOn.current = pathname;
  }, [failure, pathname]);
  useEffect(() => {
    if (pathname !== shownOn.current) dismissSaveFailure();
  }, [pathname]);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex justify-center px-4">
      {failure && (
        <div
          key={failure.at}
          role="alert"
          className="save-failed page-in pointer-events-auto flex max-w-lg items-center gap-3 rounded-lg border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-lg"
        >
          <CloudAlert className="size-4 shrink-0 text-destructive" aria-hidden />
          <span className="flex-1">{answers ? SAVE_AGAIN : failure.text}</span>
          <Button type="button" size="sm" variant="ghost" onClick={dismissSaveFailure}>
            Close
          </Button>
        </div>
      )}
    </div>
  );
}
