"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Mail, MailPlus } from "lucide-react";
import { removeRecoveryEmail, startRecoveryEmail } from "@/lib/actions/password-reset";
import { saved } from "@/lib/save-failure";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SignInAgain } from "@/components/sign-in-again";
import { OwnerConfirm } from "@/components/owner-confirm";

type Note = { text: string; error?: boolean } | null;

/**
 * Account › Signing in › Password reset by email: the address "Forgot your
 * password?" sends a link to (lib/actions/password-reset.ts). Giving one
 * asks for the password, then a link sent there confirms it.
 */
export function RecoveryEmailSettings({
  address,
  suggested,
  noPassword = null,
}: {
  /** The confirmed address, or null. */
  address: string | null;
  /** The monthly email's address, to start the box with. */
  suggested: string;
  noPassword?: { name: string; fresh: boolean } | null;
}) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [to, setTo] = useState(suggested);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const [removing, setRemoving] = useState(false);

  async function send() {
    setBusy(true);
    setNote(null);
    const res = await saved(startRecoveryEmail(to, password));
    setBusy(false);
    if (res.error) return setNote({ text: res.error, error: true });
    setAsking(false);
    setPassword("");
    setNote({ text: `We sent a link to ${to.trim()}. Open it to finish: it works for a day.` });
  }

  async function remove(password: string) {
    setBusy(true);
    const res = await saved(removeRecoveryEmail(password));
    setBusy(false);
    if (res.error) return setNote({ text: res.error, error: true });
    setRemoving(false);
    setNote({ text: "Removed. “Forgot your password?” won’t email you any more." });
    router.refresh();
  }

  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">
        If you forget your password, “Forgot your password?” on the sign-in page can email you a link to choose a new
        one.
      </p>
      {address && !asking && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-3 py-2">
          <Mail aria-hidden className="size-4 shrink-0 text-primary" />
          <span className="min-w-0 flex-1 basis-56 text-sm">
            <span className="font-medium break-words">{address}</span>
            <span className="block text-xs text-muted-foreground">Reset links go here</span>
          </span>
          <span className="flex gap-1">
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setAsking(true)}>
              Change
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setRemoving(true);
                setNote(null);
              }}
            >
              Remove
            </Button>
          </span>
          {removing && (
            <OwnerConfirm
              question="Remove it? “Forgot your password?” won’t be able to email you."
              action="Remove"
              busy={busy}
              noPassword={noPassword}
              what="remove the address for password resets"
              onConfirm={(password) => void remove(password)}
              onCancel={() => {
                setRemoving(false);
                setNote(null);
              }}
            />
          )}
        </div>
      )}

      {asking && noPassword && !noPassword.fresh ? (
        <SignInAgain name={noPassword.name} what="give an address for password resets" back="/account#signing-in" />
      ) : asking ? (
        <form
          className="grid max-w-sm gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <div className="grid gap-2">
            <Label htmlFor="recovery-email">Email address</Label>
            <Input
              id="recovery-email"
              type="email"
              autoComplete="email"
              required
              autoFocus
              maxLength={254}
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
          {!noPassword && (
            <div className="grid gap-2">
              <Label htmlFor="recovery-password">Your password</Label>
              <Input
                id="recovery-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="outline" disabled={busy || !to.trim() || (!noPassword && !password)}>
              <MailPlus data-slot="icon" />
              {busy ? "Sending…" : "Send a link to confirm it"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setAsking(false);
                setPassword("");
                setNote(null);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        !address && (
          <div>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setNote(null);
                setAsking(true);
              }}
            >
              <MailPlus data-slot="icon" />
              Add an email address
            </Button>
          </div>
        )
      )}

      {note && (
        <p aria-live="polite" className={note.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
          {note.text}
        </p>
      )}
    </div>
  );
}
