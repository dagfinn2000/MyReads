"use client";

import { useRef, type FormEvent, type ReactNode } from "react";
import { signOutHere } from "@/lib/actions/account";
import { currentEndpoint } from "@/lib/push-subscription";

/**
 * The top bar's Sign out. Reading reminders name the book being read, so
 * they stop coming to a browser once the reader signs out of it: the form
 * says which push address is this browser's, looked up as it's sent. It
 * still signs out before the page has loaded its scripts, without that.
 */
export function SignOutForm({ children }: { children: ReactNode }) {
  const endpoint = useRef<HTMLInputElement>(null);
  const step = useRef<"idle" | "looking" | "sending">("idle");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    if (step.current === "sending") {
      // The second time round, with the address filled in. A sign-out that
      // fails looks again on the next try.
      step.current = "idle";
      return;
    }
    e.preventDefault();
    // A double click is one sign-out.
    if (step.current === "looking") return;
    step.current = "looking";
    const form = e.currentTarget;
    const found = await currentEndpoint();
    if (endpoint.current) endpoint.current.value = found ?? "";
    // Once this submit is over: with nothing to look up (no service worker
    // over plain http) it can still be going, and a form being submitted
    // ignores being asked to submit.
    setTimeout(() => {
      step.current = "sending";
      form.requestSubmit();
    });
  }

  return (
    <form action={signOutHere} onSubmit={onSubmit}>
      <input ref={endpoint} type="hidden" name="pushEndpoint" defaultValue="" />
      {children}
    </form>
  );
}
