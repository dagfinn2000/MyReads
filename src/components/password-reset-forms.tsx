"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MailCheck } from "lucide-react";
import { askPasswordReset, confirmRecoveryEmail, resetPasswordWithLink } from "@/lib/actions/password-reset";
import { confirmMonthlyEmail } from "@/lib/actions/monthly-email";
import { PASSWORD_MIN_LENGTH } from "@/lib/password-length";
import { saved } from "@/lib/save-failure";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/**
 * The pages of a password reset by email (lib/password-reset.ts): asking
 * for a link, choosing the new password from it, and confirming the
 * address links go to. Laid out like the sign-in card, rows rising in.
 */

const row = (i: number) => ({ "--i": i }) as React.CSSProperties;

function BackToSignIn({ i }: { i: number }) {
  return (
    <p className="auth-row text-center text-sm text-muted-foreground" style={row(i)}>
      <Link href="/login" className="underline underline-offset-4 hover:text-foreground">
        Back to sign in
      </Link>
    </p>
  );
}

/** "Forgot your password?": a username or address, then the same answer
 *  whatever it was. */
export function ForgotPasswordForm({ canEmail }: { canEmail: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function ask(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await saved(askPasswordReset(new FormData(e.currentTarget).get("who")));
    setBusy(false);
    if (res.error) setError(res.error);
    else setSent(true);
  }

  return (
    <Card className="auth-card w-full max-w-sm">
      <CardHeader className="auth-row">
        <CardTitle aria-level={1}>Forgot your password?</CardTitle>
        <CardDescription>
          {canEmail
            ? "MyReads can email you a link to choose a new one."
            : "Whoever runs this server can give you a new one."}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {!canEmail ? (
          <p className="auth-row text-sm text-muted-foreground" style={row(1)}>
            This server doesn’t send email. Ask the person who runs it: one command gives your account a new
            password.
          </p>
        ) : sent ? (
          <div className="auth-row grid gap-3 text-sm" style={row(1)} role="status">
            <p className="flex items-start gap-2">
              <MailCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
              <span>If that account has an email address for password resets, a link is on its way. It works for an hour.</span>
            </p>
            <p className="text-muted-foreground">
              Nothing after a few minutes? Look in your spam folder. If the account has no address set up, whoever runs
              this server can give you a new password.
            </p>
          </div>
        ) : (
          <form onSubmit={ask} className="grid gap-4" aria-busy={busy}>
            <div className="auth-row grid gap-2" style={row(1)}>
              <Label htmlFor="who">Username or email address</Label>
              <Input id="who" name="who" autoComplete="username" required autoFocus maxLength={254} />
            </div>
            {error && <p role="alert" className="auth-error text-sm text-destructive">{error}</p>}
            <Button type="submit" disabled={busy} className="auth-row" style={row(2)}>
              {busy ? "Sending…" : "Email me a link"}
            </Button>
          </form>
        )}
        <BackToSignIn i={3} />
      </CardContent>
    </Card>
  );
}

/** Choosing the new password from an emailed link; `username` is null
 *  when the link no longer works. */
export function ResetPasswordForm({ token, username }: { token: string; username: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (form.get("password") !== form.get("confirm")) return setError("The two passwords don’t match.");
    setBusy(true);
    setError(null);
    const res = await saved(resetPasswordWithLink(token, form.get("password"), form.get("removePasskeys") === "on"));
    if (res.error) {
      setError(res.error);
      setBusy(false);
      return;
    }
    router.push("/login?changed=1");
  }

  return (
    <Card className="auth-card w-full max-w-sm">
      <CardHeader className="auth-row">
        <CardTitle aria-level={1}>Choose a new password</CardTitle>
        {username && <CardDescription>For {username}</CardDescription>}
      </CardHeader>
      <CardContent className="grid gap-4">
        {!username ? (
          <p className="auth-row text-sm text-muted-foreground" style={row(1)}>
            This link has run out or was already used.{" "}
            <Link href="/forgot-password" className="underline underline-offset-4 hover:text-foreground">
              Ask for a new one
            </Link>
            .
          </p>
        ) : (
          <form onSubmit={save} className="grid gap-4" aria-busy={busy}>
            {/* For password managers: which account this is. */}
            <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
            <div className="auth-row grid gap-2" style={row(1)}>
              <Label htmlFor="password">New password</Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="new-password"
                required
                autoFocus
                minLength={PASSWORD_MIN_LENGTH}
                aria-describedby="password-hint"
              />
              <p id="password-hint" className="text-xs text-muted-foreground">
                At least {PASSWORD_MIN_LENGTH} characters. A few words you&apos;ll remember make a good one.
              </p>
            </div>
            <div className="auth-row grid gap-2" style={row(2)}>
              <Label htmlFor="confirm">Type it again</Label>
              <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
            </div>
            <label className="auth-row flex items-start gap-2 text-sm" style={row(3)}>
              <input type="checkbox" name="removePasskeys" className="mt-0.5 size-4 shrink-0 accent-primary" />
              <span>
                Remove my passkeys too
                <span className="block text-xs text-muted-foreground">
                  If someone may have known your password, they could have added one.
                </span>
              </span>
            </label>
            {error && <p role="alert" className="auth-error text-sm text-destructive">{error}</p>}
            <Button type="submit" disabled={busy} className="auth-row" style={row(4)}>
              {busy ? "Saving…" : "Save the new password"}
            </Button>
          </form>
        )}
        <BackToSignIn i={5} />
      </CardContent>
    </Card>
  );
}

/** Confirming an address for resets from the emailed link: a button, so
 *  a mail scanner opening the link changes nothing. */
export function ConfirmEmailCard({
  token,
  claim,
}: {
  token: string;
  claim: { username: string; address: string } | null;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What was confirmed, kept: the link works once, so the page's own claim
  // is gone when the page refreshes after the save.
  const [done, setDone] = useState<typeof claim>(null);
  const shown = done ?? claim;

  async function confirm() {
    setBusy(true);
    setError(null);
    const res = await saved(confirmRecoveryEmail(token));
    setBusy(false);
    if (res.error) setError(res.error);
    else setDone(claim);
  }

  return (
    <Card className="auth-card w-full max-w-sm">
      <CardHeader className="auth-row">
        <CardTitle aria-level={1}>Email for password resets</CardTitle>
        {shown && <CardDescription>For {shown.username}</CardDescription>}
      </CardHeader>
      <CardContent className="grid gap-4">
        {!shown ? (
          <p className="auth-row text-sm text-muted-foreground" style={row(1)}>
            This link has run out or was already used. Give the address again on the Account page, under Signing in.
          </p>
        ) : done ? (
          <p className="auth-row flex items-start gap-2 text-sm" style={row(1)} role="status">
            <MailCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
            <span>
              Done. If you forget your password, “Forgot your password?” on the sign-in page sends a link to{" "}
              <strong className="font-medium break-words">{shown.address}</strong>.
            </span>
          </p>
        ) : (
          <>
            <p className="auth-row text-sm" style={row(1)}>
              Send password reset links for {shown.username} to{" "}
              <strong className="font-medium break-words">{shown.address}</strong>?
            </p>
            {error && <p role="alert" className="auth-error text-sm text-destructive">{error}</p>}
            <Button type="button" disabled={busy} onClick={confirm} className="auth-row" style={row(2)}>
              {busy ? "Confirming…" : "Yes, use this address"}
            </Button>
          </>
        )}
        <BackToSignIn i={3} />
      </CardContent>
    </Card>
  );
}

/** The monthly email's address, confirmed from the link sent to it. */
export function ConfirmMonthlyEmailCard({
  token,
  claim,
}: {
  token: string;
  claim: { username: string; address: string } | null;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<typeof claim>(null);
  const shown = done ?? claim;

  async function confirm() {
    setBusy(true);
    setError(null);
    const res = await saved(confirmMonthlyEmail(token));
    setBusy(false);
    if (res.error) setError(res.error);
    else setDone(claim);
  }

  return (
    <Card className="auth-card w-full max-w-sm">
      <CardHeader className="auth-row">
        <CardTitle aria-level={1}>Monthly email</CardTitle>
        {shown && <CardDescription>For {shown.username}</CardDescription>}
      </CardHeader>
      <CardContent className="grid gap-4">
        {!shown ? (
          <p className="auth-row text-sm text-muted-foreground" style={row(1)}>
            This link has run out, or the address has changed since. Ask for a new one in Preferences, under
            Monthly email.
          </p>
        ) : done ? (
          <p className="auth-row flex items-start gap-2 text-sm" style={row(1)} role="status">
            <MailCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
            <span>
              Done. The monthly email goes to <strong className="font-medium break-words">{shown.address}</strong>{" "}
              while it’s turned on.
            </span>
          </p>
        ) : (
          <>
            <p className="auth-row text-sm" style={row(1)}>
              Send {shown.username}’s monthly reading email to{" "}
              <strong className="font-medium break-words">{shown.address}</strong>?
            </p>
            {error && <p role="alert" className="auth-error text-sm text-destructive">{error}</p>}
            <Button type="button" disabled={busy} onClick={confirm} className="auth-row" style={row(2)}>
              {busy ? "Confirming…" : "Yes, send it here"}
            </Button>
          </>
        )}
        <BackToSignIn i={3} />
      </CardContent>
    </Card>
  );
}
