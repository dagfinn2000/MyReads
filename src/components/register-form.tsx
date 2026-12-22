"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { shakeNo } from "@/lib/motion";
import { PASSWORD_MIN_LENGTH } from "@/lib/password-length";
import { signInHref } from "@/lib/return-path";
import { Button } from "@/components/ui/button";
import { SsoButton } from "@/components/sso-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

/** Moves like the sign-in card: "Sign-in page motion" in globals.css.
 *
 *  With an invite (a member's invite link, lib/friends.ts) it says who sent
 *  it and sends it along, so the account is made even while registration
 *  is closed. Closed with no invite, it says so instead of offering a form
 *  that can only fail. */
export function RegisterForm({
  invite = null,
  inviteGone = false,
  closed = false,
  first = null,
  askSetupCode = false,
  sso = null,
}: {
  /** Single sign-on, when it makes accounts here (lib/sso-rules.ts). */
  sso?: { name: string } | null;
  invite?: { token: string; inviter: string } | null;
  /** The address had an invite that no longer works. */
  inviteGone?: boolean;
  /** The server takes no new accounts without an invite
   *  (lib/registration.ts). */
  closed?: boolean;
  /** This is the server's first account: "then-invites" when sign-up
   *  closes after it (REGISTRATION=first), "plain" otherwise. */
  first?: "then-invites" | "plain" | null;
  /** The first account needs the setup code from the server's log
   *  (lib/registration.ts). */
  askSetupCode?: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const card = useRef<HTMLDivElement>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);

    const form = new FormData(e.currentTarget);
    const username = String(form.get("username") ?? "");
    const password = String(form.get("password") ?? "");
    const confirm = String(form.get("confirm") ?? "");
    const setupCode = String(form.get("setupCode") ?? "");

    if (password !== confirm) {
      setError("Passwords do not match");
      setBusy(false);
      shakeNo(card.current);
      return;
    }

    let res: Response;
    try {
      res = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          invite
            ? { username, password, invite: invite.token }
            : askSetupCode
              ? { username, password, setupCode }
              : { username, password },
        ),
      });
    } catch {
      // Nothing answered: the account wasn't made, and that's no fault of
      // what was typed, so no shake.
      setError(
        navigator.onLine
          ? "MyReads can’t be reached right now. Check your connection and try again."
          : "You’re offline. Connect and try again.",
      );
      setBusy(false);
      return;
    }

    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as { error?: unknown } | null;
      if (typeof data?.error === "string") {
        setError(data.error);
        shakeNo(card.current);
      } else {
        // A failure that isn't about the name or password (the server, or
        // its database, in trouble), so it says nothing about either.
        const database = await fetch("/api/health", { cache: "no-store" })
          .then((h) => h.status === 503)
          .catch(() => false);
        setError(
          database
            ? "MyReads can’t reach its database right now, so the account wasn’t made. Try again in a moment."
            : "Something went wrong on the server, so the account wasn’t made. Try again in a moment.",
        );
      }
      setBusy(false);
      return;
    }

    // Account created — sign straight in. If that fails, the sign-in page
    // takes it from there: the account exists either way.
    const signedIn = await signIn("credentials", { username, password, redirect: false }).catch(() => null);
    // Invited: Friends, where the one who sent the link already is.
    router.push(signedIn && !signedIn.error ? (invite ? "/friends" : "/") : "/login");
    router.refresh();
  }

  const goneNote = inviteGone && (
    <p role="status" className="auth-row text-sm text-muted-foreground">
      That invite link has been used, cancelled or has expired. Ask whoever
      sent it for a new one.
    </p>
  );

  if (closed && !invite) {
    return (
      <Card ref={card} className="auth-card w-full max-w-sm">
        <CardHeader className="auth-row">
          <CardTitle aria-level={1}>Create account</CardTitle>
          <CardDescription>Registration is closed on this server</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {goneNote}
          <p className="auth-row text-sm" style={{ "--i": 1 } as React.CSSProperties}>
            New accounts need an invite link from someone who already uses
            this MyReads. They can make one on their Friends page.
          </p>
          {sso && (
            <SsoButton
              name={sso.name}
              label="Sign up with"
              redirectTo="/"
              onError={setError}
              className="auth-row"
              style={{ "--i": 2 } as React.CSSProperties}
            />
          )}
          {error && <p role="alert" className="auth-error text-sm text-destructive">{error}</p>}
          <p
            className="auth-row text-center text-sm text-muted-foreground"
            style={{ "--i": 2 } as React.CSSProperties}
          >
            Already registered?{" "}
            <Link href="/login" className="underline underline-offset-4 hover:text-foreground">
              Sign in
            </Link>
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card ref={card} className="auth-card w-full max-w-sm">
      <CardHeader className="auth-row">
        <CardTitle aria-level={1}>Create account</CardTitle>
        <CardDescription>
          {invite
            ? `${invite.inviter} invited you. You’ll be friends as soon as your account is made.`
            : first === "then-invites"
              ? "This server is new: make its first account. Everyone after you joins with an invite link from your Friends page."
              : first
                ? "This server is new: make its first account."
                : "Set up your library"}
        </CardDescription>
      </CardHeader>
      <CardContent className={inviteGone ? "grid gap-4" : undefined}>
        {goneNote}
        <form onSubmit={handleSubmit} className="grid gap-4" aria-busy={busy}>
          {askSetupCode && (
            <div className="auth-row grid gap-2" style={{ "--i": 1 } as React.CSSProperties}>
              <Label htmlFor="setup-code">Setup code</Label>
              <Input
                id="setup-code"
                name="setupCode"
                autoComplete="off"
                spellCheck={false}
                required
                autoFocus
                maxLength={40}
                aria-describedby="setup-code-hint"
              />
              <p id="setup-code-hint" className="text-xs text-muted-foreground">
                MyReads printed it in its log when it started. Run{" "}
                <code className="font-mono">docker compose logs app | grep &quot;setup code&quot;</code>{" "}
                where it runs to see it again.
              </p>
            </div>
          )}
          <div className="auth-row grid gap-2" style={{ "--i": 1 } as React.CSSProperties}>
            <Label htmlFor="username">Username</Label>
            <Input
              id="username"
              name="username"
              autoComplete="username"
              required
              autoFocus={!askSetupCode}
              // Same limits as registerSchema, so a short name is caught
              // before the round trip.
              minLength={3}
              maxLength={32}
            />
          </div>
          <div className="auth-row grid gap-2" style={{ "--i": 2 } as React.CSSProperties}>
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={PASSWORD_MIN_LENGTH}
              maxLength={72}
              aria-describedby="password-hint"
            />
            <p id="password-hint" className="text-xs text-muted-foreground">
              At least {PASSWORD_MIN_LENGTH} characters. A few words you&apos;ll remember make a good one.
            </p>
          </div>
          <div className="auth-row grid gap-2" style={{ "--i": 3 } as React.CSSProperties}>
            <Label htmlFor="confirm">Confirm password</Label>
            <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required minLength={PASSWORD_MIN_LENGTH} />
          </div>
          {error && <p role="alert" className="auth-error text-sm text-destructive">{error}</p>}
          <Button
            type="submit"
            disabled={busy}
            className="auth-row"
            style={{ "--i": 4 } as React.CSSProperties}
          >
            {busy ? "Creating…" : "Create account"}
          </Button>
          {sso && (
            <SsoButton
              name={sso.name}
              label="Sign up with"
              redirectTo="/"
              disabled={busy}
              onError={setError}
              className="auth-row"
              style={{ "--i": 4 } as React.CSSProperties}
            />
          )}
          {/* A new server has nobody to sign in as yet. */}
          {!first && (
            <p
              className="auth-row text-center text-sm text-muted-foreground"
              style={{ "--i": 5 } as React.CSSProperties}
            >
              Already registered?{" "}
              {/* With an invite, signing in comes back to it on the Friends
                  page, where it can still be accepted. */}
              <Link
                href={invite ? signInHref(`/friends?invite=${encodeURIComponent(invite.token)}`) : "/login"}
                className="underline underline-offset-4 hover:text-foreground"
              >
                Sign in
              </Link>
            </p>
          )}
        </form>
      </CardContent>
    </Card>
  );
}
