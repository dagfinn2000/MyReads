"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { Link2, Unlink } from "lucide-react";
import { formatDate } from "@/lib/display";
import type { Preferences } from "@/lib/preferences";
import { startSsoLink, unlinkSso } from "@/lib/actions/sso";
import { saved } from "@/lib/save-failure";
import { Button } from "@/components/ui/button";
import { OwnerConfirm } from "@/components/owner-confirm";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * Account › Signing in › Single sign-on: whether this account signs in
 * with the server's identity provider, and linking or unlinking it
 * (lib/actions/sso.ts). Linking asks for the password first, then goes to
 * the provider and back.
 */
export function SsoSettings({
  name,
  identity,
  hasPassword,
  notice,
  prefs,
}: {
  /** The provider, as OIDC_NAME calls it. */
  name: string;
  identity: { label: string | null; createdAt: string; lastUsedAt: string | null } | null;
  hasPassword: boolean;
  /** Why a link just failed, or that it worked, from the page's address. */
  notice: { text: string; error: boolean } | null;
  prefs: Preferences;
}) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(notice);
  const [unlinking, setUnlinking] = useState(false);

  async function link() {
    setBusy(true);
    setNote(null);
    const res = await startSsoLink(password).catch(() => ({
      error: "MyReads can’t be reached right now. Check your connection and try again.",
    }));
    if ("error" in res) {
      setNote({ text: res.error, error: true });
      setBusy(false);
      return;
    }
    // Leaves the page for the provider, which sends the reader back here.
    await signIn("oidc", { redirectTo: "/account?linked=1#single-sign-on" });
  }

  async function unlink(password: string) {
    setBusy(true);
    setNote(null);
    const res = await saved(unlinkSso(password));
    setBusy(false);
    if (res.error) setNote({ text: res.error, error: true });
    else {
      setUnlinking(false);
      setNote({ text: `Unlinked. You can remove MyReads from your ${name} account too.`, error: false });
      router.refresh();
    }
  }

  return (
    <div className="grid gap-3">
      {identity ? (
        <>
          <p className="text-sm text-muted-foreground">
            Linked to {name}
            {identity.label ? ` as ${identity.label}` : ""}. Linked {formatDate(new Date(identity.createdAt), prefs)}
            {identity.lastUsedAt ? `, last used ${formatDate(new Date(identity.lastUsedAt), prefs)}` : ""}.
          </p>
          {hasPassword && unlinking ? (
            <OwnerConfirm
              question={`Unlink ${name}? You’ll sign in with your password or a passkey.`}
              action="Unlink"
              busy={busy}
              noPassword={null}
              what={`unlink ${name}`}
              onConfirm={(password) => void unlink(password)}
              onCancel={() => {
                setUnlinking(false);
                setNote(null);
              }}
            />
          ) : hasPassword ? (
            <div>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setUnlinking(true);
                  setNote(null);
                }}
              >
                <Unlink data-slot="icon" />
                Unlink {name}
              </Button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              This account signs in only with {name}. To unlink it, set a password first.
            </p>
          )}
        </>
      ) : asking ? (
        <form
          className="grid max-w-sm gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void link();
          }}
        >
          <div className="grid gap-2">
            <Label htmlFor="sso-password">Your password</Label>
            <Input
              id="sso-password"
              type="password"
              autoComplete="current-password"
              required
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="outline" disabled={busy || !password}>
              <Link2 data-slot="icon" />
              {busy ? "Opening…" : `Link ${name}`}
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
        <>
          <p className="text-sm text-muted-foreground">
            Sign in with your {name} account, as you do in the server&apos;s other apps.
          </p>
          <div>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setAsking(true);
                setNote(null);
              }}
            >
              <Link2 data-slot="icon" />
              Link {name}…
            </Button>
          </div>
        </>
      )}
      <p
        role={note?.error ? "alert" : "status"}
        className={`text-sm empty:sr-only ${note?.error ? "text-destructive" : "text-muted-foreground"}`}
      >
        {note?.text}
      </p>
    </div>
  );
}
