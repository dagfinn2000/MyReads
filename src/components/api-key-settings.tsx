"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Plug, Plus, Trash2 } from "lucide-react";
import { createApiKey, deleteApiKey } from "@/lib/actions/api-keys";
import { formatDate } from "@/lib/display";
import type { Preferences } from "@/lib/preferences";
import { saved } from "@/lib/save-failure";
import { Button } from "@/components/ui/button";
import { OwnerConfirm } from "@/components/owner-confirm";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SignInAgain } from "@/components/sign-in-again";

export interface ApiKeyRow {
  id: string;
  name: string;
  /** The key's first characters ("mr_Xy4q"). */
  start: string;
  canWrite: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

const DOCS = "https://github.com/dagfinn2000/MyReads/blob/main/docs/API.md#reading-data-with-an-api-key";

type Note = { text: string; error?: boolean } | null;

/** The page's origin never changes while it's open. */
function noChange() {
  return () => {};
}

/**
 * Account › API keys: keys that let a script or another app (Homepage,
 * Home Assistant) read this account's library and stats through /api/v1,
 * and log reading when allowed (lib/actions/api-keys.ts). A new key is
 * shown once, with a line to try it.
 */
export function ApiKeySettings({
  keys,
  prefs,
  noPassword = null,
}: {
  keys: ApiKeyRow[];
  prefs: Preferences;
  /** An account single sign-on made: a recent sign-in stands in for the
   *  password it doesn't have (lib/password-check.ts). */
  noPassword?: { name: string; fresh: boolean } | null;
}) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [name, setName] = useState("");
  const [canWrite, setCanWrite] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const [made, setMade] = useState<{ key: string; name: string } | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  async function make() {
    setBusy(true);
    setNote(null);
    const res = await saved(createApiKey({ name, canWrite, password }));
    setBusy(false);
    if (res.error || !res.made) return setNote({ text: res.error ?? "That didn’t work. Try again.", error: true });
    setMade(res.made);
    setAsking(false);
    setName("");
    setCanWrite(false);
    setPassword("");
    router.refresh();
  }

  async function remove(k: ApiKeyRow, password: string) {
    setBusy(true);
    const res = await saved(deleteApiKey(k.id, password));
    setBusy(false);
    if (res.error) return setNote({ text: res.error, error: true });
    setRemoving(null);
    setNote({ text: `Deleted “${k.name}”. Anything still using it gets turned away.` });
    router.refresh();
  }

  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">
        Let a script or another app, such as Homepage or Home Assistant, read your library and stats. A key works
        until you delete it.{" "}
        <a href={DOCS} target="_blank" rel="noreferrer" className="underline underline-offset-4">
          How to use one
        </a>
      </p>

      {made && <NewKey made={made} onDone={() => setMade(null)} />}

      {keys.length > 0 && (
        <ul className="grid gap-2" aria-label="Your API keys">
          {keys.map((k) => (
            <li key={k.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-3 py-2">
              <Plug aria-hidden className="size-4 shrink-0 text-primary" />
              <span className="min-w-0 flex-1 basis-56 text-sm">
                <span className="font-medium break-words">{k.name}</span>
                <span className="block text-xs text-muted-foreground">
                  <span className="font-mono">{k.start}…</span>
                  {" · "}
                  {k.canWrite ? "reads and logs reading" : "reads only"}
                  {" · "}
                  made {formatDate(new Date(k.createdAt), prefs)}
                  {" · "}
                  {k.lastUsedAt ? `last used ${formatDate(new Date(k.lastUsedAt), prefs)}` : "not used yet"}
                </span>
              </span>
              {removing === k.id ? (
                <OwnerConfirm
                  question={`Delete “${k.name}”? Anything using it stops working.`}
                  action="Delete"
                  busy={busy}
                  noPassword={noPassword}
                  what="delete an API key"
                  back="/account#api-keys"
                  onConfirm={(password) => void remove(k, password)}
                  onCancel={() => {
                    setRemoving(null);
                    setNote(null);
                  }}
                />
              ) : (
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setRemoving(k.id)}
                  title={`Delete ${k.name}`}
                  aria-label={`Delete ${k.name}`}
                >
                  <Trash2 data-slot="icon" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      {asking && noPassword && !noPassword.fresh ? (
        <SignInAgain name={noPassword.name} what="make an API key" back="/account#api-keys" />
      ) : asking ? (
        <form
          className="grid max-w-sm gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void make();
          }}
        >
          <div className="grid gap-2">
            <Label htmlFor="api-key-name">What it’s for</Label>
            <Input
              id="api-key-name"
              required
              autoFocus
              maxLength={60}
              placeholder="Homepage"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4 shrink-0 accent-primary"
              checked={canWrite}
              onChange={(e) => setCanWrite(e.target.checked)}
            />
            <span>
              It can log reading too
              <span className="block text-xs text-muted-foreground">
                Leave this off for a dashboard: it only needs to read.
              </span>
            </span>
          </label>
          {!noPassword && (
            <div className="grid gap-2">
              <Label htmlFor="api-key-password">Your password</Label>
              <Input
                id="api-key-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="outline" disabled={busy || !name.trim() || (!noPassword && !password)}>
              <Plus data-slot="icon" />
              {busy ? "Making the key…" : "Make the key"}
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
        <div>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setNote(null);
              setMade(null);
              setAsking(true);
            }}
          >
            <Plus data-slot="icon" />
            Make an API key
          </Button>
        </div>
      )}

      {note && (
        <p aria-live="polite" className={note.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
          {note.text}
        </p>
      )}
    </div>
  );
}

/** The key just made, shown this once, with a line to try it. */
function NewKey({ made, onDone }: { made: { key: string; name: string }; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const origin = useSyncExternalStore(noChange, () => window.location.origin, () => "");

  async function copy() {
    try {
      await navigator.clipboard.writeText(made.key);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard (plain http): select it for the reader to copy.
      field.current?.select();
    }
  }

  return (
    <div className="grid gap-2 rounded-lg border border-primary/40 bg-primary/5 p-3" aria-live="polite">
      <p className="text-sm font-medium">Your key for “{made.name}”</p>
      <div className="flex items-center gap-2">
        <Input
          ref={field}
          readOnly
          value={made.key}
          aria-label="API key"
          className="min-w-0 flex-1 font-mono text-xs"
          onFocus={(e) => e.currentTarget.select()}
        />
        <Button type="button" size="sm" onClick={copy}>
          {copied ? <Check data-slot="icon" /> : <Copy data-slot="icon" />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Copy it now: MyReads keeps only a fingerprint of it, so it can’t show it again. To try it:
      </p>
      <code className="block overflow-x-auto rounded bg-muted px-2 py-1.5 font-mono text-xs whitespace-pre">
        {`curl -H "Authorization: Bearer ${made.key}" ${origin}/api/v1/stats`}
      </code>
      <div>
        <Button type="button" size="sm" variant="ghost" onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}
