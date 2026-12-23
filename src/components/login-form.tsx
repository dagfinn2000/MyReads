"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { getProviders, signIn } from "next-auth/react";
import { KeyRound } from "lucide-react";
import { shakeNo } from "@/lib/motion";
import { isConnectionError, isStalePage } from "@/lib/outbox";
import { returnPath } from "@/lib/return-path";
import { passkeySignInOptions } from "@/lib/actions/passkeys";
import { getPasskey, passkeyAutofill, passkeyErrorText, usePasskeySupport } from "@/lib/passkey-client";
import { ssoRefusalText } from "@/lib/sso-rules";
import { SsoButton } from "@/components/sso-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

type SignInAnswer = Awaited<ReturnType<typeof signIn>>;

/**
 * Asks Auth.js to sign in, saying in words what went wrong when it didn't:
 * the server out of reach, or failing (its database down, say), isn't a
 * wrong password. Answers null when it worked.
 *
 * Auth.js first fetches its list of ways to sign in, and when that fails it
 * leaves the page for its own bare error page; asking for the list first
 * keeps the reader here instead.
 */
async function trySignIn(
  provider: "credentials" | "passkey",
  fields: Record<string, unknown>,
): Promise<{ error: string; wrong: boolean } | null> {
  const unreachable = {
    error: navigator.onLine
      ? "MyReads can’t be reached right now. Check your connection and try again."
      : "You’re offline. Connect and try again.",
    wrong: false,
  };
  let res: SignInAnswer;
  try {
    if (!(await getProviders())) return unreachable;
    res = await signIn(provider, { ...fields, redirect: false });
  } catch {
    return unreachable;
  }
  if (!res?.error) return null;
  if (res.error === "CredentialsSignin") {
    if (res.code === "busy") {
      // Not a wrong password: the server had too many to check at once.
      return { error: "MyReads is busy checking other sign-ins. Try again in a moment.", wrong: false };
    }
    return res.code === "rate-limited"
      ? { error: "Too many failed attempts — wait a few minutes and try again.", wrong: true }
      : {
          error:
            provider === "passkey"
              ? "That passkey didn’t sign you in. It may have been removed from your account."
              : // "Forgot your password?" under the box is the way back in:
                // an emailed link, or the server's owner (docs/SELF-HOSTING.md).
                "Wrong username or password.",
          wrong: true,
        };
  }
  // Not an answer about the password: the server failed to check it.
  const database = await fetch("/api/health", { cache: "no-store" })
    .then((h) => h.status === 503)
    .catch(() => false);
  return {
    error: database
      ? "MyReads can’t reach its database right now, so it couldn’t check that. Try again in a moment."
      : "Something went wrong on the server, so MyReads couldn’t check that. Try again in a moment.",
    wrong: false,
  };
}

/** Changing your password invalidates every session, including this browser's
 *  — say so, otherwise being bounced here looks like a bug.
 *
 *  The card and its rows rise in as the page opens, the shelf above bobs
 *  while it signs in (aria-busy) and the card shakes at a wrong password:
 *  "Sign-in page motion" in globals.css. */
export function LoginForm({ sso = null }: { sso?: { name: string } | null }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const justChangedPassword = searchParams.get("changed") === "1";
  // Back from single sign-on without being signed in: why, in words. An
  // `error` is Auth.js's own (the provider didn't answer, say); a
  // password's errors stay on this page and never come back that way.
  const ssoProblem = sso
    ? ssoRefusalText(searchParams.get("sso") ?? (searchParams.get("error") ? "failed" : null), sso.name)
    : null;
  // Back to the page that sent the reader here: a book someone linked, an
  // invite, the page open when the session ran out.
  const next = returnPath(searchParams.get("callbackUrl"));
  const [error, setError] = useState<string | null>(ssoProblem);
  const [busy, setBusy] = useState(false);
  const canPasskey = usePasskeySupport() === null;
  const card = useRef<HTMLDivElement>(null);
  // The passkey offered in the username box's suggestions, waiting.
  const autofill = useRef<{ stop: AbortController; done: Promise<unknown> } | null>(null);

  // The card shakes "no" at a wrong answer, not at a server in trouble.
  const failed = useCallback((text: string, shake = true) => {
    setError(text);
    setBusy(false);
    if (shake) shakeNo(card.current);
  }, []);

  /** Signs in with a passkey's answer (from either way of asking). */
  const finishPasskey = useCallback(
    async (response: string) => {
      setBusy(true);
      setError(null);
      const failure = await trySignIn("passkey", { response });
      if (failure) {
        failed(failure.error, failure.wrong);
      } else {
        router.push(next);
        router.refresh();
      }
    },
    [failed, router, next],
  );

  // Passkeys show up among the username box's suggestions where the
  // browser can do that; picking one signs in.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!(await passkeyAutofill()) || cancelled) return;
      const asked = await passkeySignInOptions().catch(() => null);
      if (!asked || "error" in asked || cancelled) return;
      const stop = new AbortController();
      const done = getPasskey(asked.options, { signal: stop.signal, autofill: true }).then(
        (response) => {
          if (response) void finishPasskey(response);
        },
        () => undefined, // stopped, or the reader went another way
      );
      autofill.current = { stop, done };
    })();
    return () => {
      cancelled = true;
      autofill.current?.stop.abort();
    };
  }, [finishPasskey]);

  async function signInWithPasskey() {
    setError(null);
    // A browser asks for one passkey at a time: stop the waiting one first.
    if (autofill.current) {
      autofill.current.stop.abort();
      await autofill.current.done;
      autofill.current = null;
    }
    setBusy(true);
    try {
      const asked = await passkeySignInOptions();
      if ("error" in asked) {
        failed(asked.error ?? "");
        return;
      }
      const response = await getPasskey(asked.options);
      if (response) await finishPasskey(response);
      else setBusy(false);
    } catch (e) {
      if (isStalePage(e)) {
        failed("MyReads was updated since this page opened. Reload the page and try again.", false);
        return;
      }
      // Asking the server for a challenge can fail on the way, too.
      if (!(e instanceof DOMException) && isConnectionError(e)) {
        failed("MyReads can’t be reached right now. Check your connection and try again.", false);
        return;
      }
      const text = passkeyErrorText(e);
      if (text) failed(text);
      else setBusy(false);
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);

    const form = new FormData(e.currentTarget);
    const failure = await trySignIn("credentials", {
      username: form.get("username"),
      password: form.get("password"),
    });

    if (failure) {
      failed(failure.error, failure.wrong);
    } else {
      router.push(next);
      router.refresh();
    }
  }

  return (
    <Card ref={card} className="auth-card w-full max-w-sm">
      <CardHeader className="auth-row">
        {/* The page's own heading: the wordmark above is only a picture. */}
        <CardTitle aria-level={1}>Sign in</CardTitle>
        <CardDescription>Personal self-hosted library and reading tracker</CardDescription>
      </CardHeader>
      <CardContent>
        {justChangedPassword && (
          <p
            className="auth-row mb-4 rounded-md border bg-muted/50 p-3 text-sm text-muted-foreground"
            style={{ "--i": 1 } as React.CSSProperties}
          >
            Password changed. Sign in again: this also signed you out everywhere
            else, and turned off reminders on every device, your calendar link,
            API keys, open invites and the monthly email. Turn back on what you
            need, and look over who can see your library on the Friends page.
          </p>
        )}
        <form onSubmit={handleSubmit} className="grid gap-4" aria-busy={busy}>
          <div className="auth-row grid gap-2" style={{ "--i": 2 } as React.CSSProperties}>
            <Label htmlFor="username">Username</Label>
            <Input id="username" name="username" autoComplete="username webauthn" required autoFocus />
          </div>
          <div className="auth-row grid gap-2" style={{ "--i": 3 } as React.CSSProperties}>
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
            <Link
              href="/forgot-password"
              className="justify-self-end text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              Forgot your password?
            </Link>
          </div>
          {error && <p role="alert" className="auth-error text-sm text-destructive">{error}</p>}
          <Button
            type="submit"
            disabled={busy}
            className="auth-row"
            style={{ "--i": 4 } as React.CSSProperties}
          >
            {busy ? "Signing in…" : "Sign in"}
          </Button>
          {canPasskey && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={signInWithPasskey}
              className="auth-row"
              style={{ "--i": 5 } as React.CSSProperties}
            >
              <KeyRound data-slot="icon" />
              Sign in with a passkey
            </Button>
          )}
          {sso && (
            <SsoButton
              name={sso.name}
              redirectTo={next}
              disabled={busy}
              onError={(text) => failed(text, false)}
              className="auth-row"
              style={{ "--i": 5 } as React.CSSProperties}
            />
          )}
          <p
            className="auth-row text-center text-sm text-muted-foreground"
            style={{ "--i": 6 } as React.CSSProperties}
          >
            No account?{" "}
            <Link href="/register" className="underline underline-offset-4 hover:text-foreground">
              Register
            </Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
