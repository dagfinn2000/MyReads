"use client";

import { useState } from "react";
import { SsoButton } from "@/components/sso-button";

/**
 * For an account single sign-on made, which has no password to type: the
 * few changes only the owner may make (a password, a passkey, deleting
 * the account) need a sign-in in the last ten minutes instead
 * (lib/password-check.ts). This sends the reader round the provider and
 * back to the Account page.
 */
export function SignInAgain({
  name,
  what,
  back = "/account#signing-in",
}: {
  name: string;
  what: string;
  /** Where the provider sends the reader back to. */
  back?: string;
}) {
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="grid max-w-sm gap-3">
      <p className="text-sm text-muted-foreground">
        This account signs in with {name} and has no password. To {what}, sign in again first: it needs a
        sign-in in the last ten minutes.
      </p>
      <div>
        <SsoButton name={name} label="Sign in again with" redirectTo={back} onError={setError} again />
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
