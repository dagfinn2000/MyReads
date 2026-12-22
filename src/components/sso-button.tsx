"use client";

import { useState } from "react";
import { getProviders, signIn } from "next-auth/react";
import { LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SIGN_IN_AGAIN_PARAMS } from "@/lib/sso-again";

/**
 * "Sign in with Authentik" (or whatever OIDC_NAME says): off to the
 * server's identity provider and back (lib/sso-rules.ts). Asks for the list
 * of ways to sign in first, as the sign-in form does, so a server out of
 * reach is said in words here instead of on Auth.js's bare error page.
 */
export function SsoButton({
  name,
  redirectTo,
  label = "Sign in with",
  className,
  style,
  onError,
  disabled,
  again = false,
}: {
  name: string;
  /** Where to land once signed in: a path on this server. */
  redirectTo: string;
  label?: string;
  className?: string;
  style?: React.CSSProperties;
  onError?: (text: string) => void;
  disabled?: boolean;
  /** "Sign in again": the provider must ask, whatever session it has
   *  (lib/sso-again.ts). */
  again?: boolean;
}) {
  const [busy, setBusy] = useState(false);

  async function go() {
    setBusy(true);
    const providers = await getProviders().catch(() => null);
    if (!providers?.oidc) {
      setBusy(false);
      onError?.(
        navigator.onLine
          ? "MyReads can’t be reached right now. Check your connection and try again."
          : "You’re offline. Connect and try again.",
      );
      return;
    }
    // Leaves the page for the provider's own sign-in.
    await signIn("oidc", { redirectTo }, again ? SIGN_IN_AGAIN_PARAMS : undefined);
  }

  return (
    <Button
      type="button"
      variant="outline"
      disabled={busy || disabled}
      onClick={go}
      className={className}
      style={style}
    >
      <LogIn data-slot="icon" />
      {busy ? "Opening…" : `${label} ${name}`}
    </Button>
  );
}
