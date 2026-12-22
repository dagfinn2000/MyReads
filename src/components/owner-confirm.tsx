"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SignInAgain } from "@/components/sign-in-again";

/**
 * "Remove it?" for a way into the account (a passkey, the reset address,
 * a sign-on link, an API key): with the account's password, as adding one
 * asks for, so a borrowed session can't cut the owner off. For an account
 * single sign-on made, which has no password, a sign-in in the last ten
 * minutes stands in (`noPassword`, lib/password-check.ts).
 */
export function OwnerConfirm({
  question,
  action,
  busy,
  noPassword,
  what,
  back,
  onConfirm,
  onCancel,
}: {
  question: string;
  /** The button's words ("Remove"). */
  action: string;
  busy: boolean;
  noPassword: { name: string; fresh: boolean } | null;
  /** For SignInAgain: "remove a passkey", and where to come back to. */
  what: string;
  back?: string;
  onConfirm: (password: string) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [password, setPassword] = useState("");
  if (noPassword && !noPassword.fresh) {
    return (
      <div className="grid w-full gap-2">
        <SignInAgain name={noPassword.name} what={what} back={back} />
        <div>
          <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </div>
    );
  }
  return (
    <form
      className="flex w-full flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onConfirm(password);
      }}
    >
      <span className="w-full text-sm text-muted-foreground">{question}</span>
      {!noPassword && (
        <span className="grid min-w-0 flex-1 basis-48 gap-1">
          <label htmlFor={id} className="text-xs text-muted-foreground">
            Your password
          </label>
          <Input
            id={id}
            type="password"
            autoComplete="current-password"
            required
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-8"
          />
        </span>
      )}
      <Button type="submit" size="sm" variant="destructive" disabled={busy || (!noPassword && !password)}>
        {action}
      </Button>
      <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onCancel}>
        Cancel
      </Button>
    </form>
  );
}
