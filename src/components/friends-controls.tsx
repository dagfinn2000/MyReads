"use client";

import { useActionState, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Link2, UserPlus, X } from "lucide-react";
import {
  acceptFriendRequest,
  acceptInvite,
  cancelInvite,
  createInvite,
  removeFriend,
  removeFriendship,
  sendFriendRequest,
  setSharing,
} from "@/lib/actions/friends";
import type { ActionState } from "@/lib/actions/helpers";
import { invitePath } from "@/lib/friends-rules";
import type { Sharing, SharingKey } from "@/lib/sharing";
import { keepOnFailure, saved, saving } from "@/lib/save-failure";
import { submitKeepingInput } from "@/lib/submit-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * The working parts of the Friends pages (app/(app)/friends): asking
 * someone, answering, invite links and the sharing switches. The pages
 * themselves are server components that read who is who.
 */

const sendKeepingPage = keepOnFailure(sendFriendRequest);

/** "Add a friend": a username and Ask. */
export function AddFriendForm() {
  const form = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState(
    async (prev: ActionState, data: FormData) => {
      const result = await sendKeepingPage(prev, data);
      if (result.success) form.current?.reset();
      return result;
    },
    {},
  );
  return (
    <form
      ref={form}
      action={formAction}
      onSubmit={submitKeepingInput(formAction)}
      className="grid gap-2"
    >
      <Label htmlFor="friend-username">Their username on this server</Label>
      <div className="flex gap-2">
        <Input
          id="friend-username"
          name="username"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          required
          maxLength={33}
          className="max-w-64"
        />
        <Button type="submit" disabled={pending}>
          <UserPlus data-slot="icon" />
          {pending ? "Asking…" : "Ask"}
        </Button>
      </div>
      {state.error ? (
        <p role="alert" className="text-sm text-destructive">{state.error}</p>
      ) : (
        state.success && (
          <p role="status" className="text-sm text-muted-foreground">
            Sent. You’ll be friends once they say yes.
          </p>
        )
      )}
    </form>
  );
}

/** Yes and No on a request someone sent. */
export function AnswerRequest({ id, username }: { id: string; username: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <span className="flex gap-2">
      <Button
        size="sm"
        disabled={pending}
        aria-label={`Be friends with ${username}`}
        onClick={() => startTransition(async () => void (await saving(acceptFriendRequest(id))))}
      >
        <Check data-slot="icon" />
        Be friends
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={pending}
        aria-label={`Say no to ${username}`}
        onClick={() => startTransition(async () => void (await saving(removeFriendship(id))))}
      >
        No thanks
      </Button>
    </span>
  );
}

/** Take back a request this reader sent. */
export function CancelRequest({ id, username }: { id: string; username: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={pending}
      aria-label={`Cancel the request to ${username}`}
      onClick={() => startTransition(async () => void (await saving(removeFriendship(id))))}
    >
      Cancel
    </Button>
  );
}

/** "Remove friend" on a friend's page, asking once first. */
export function RemoveFriendButton({ friendId, username }: { friendId: string; username: string }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [pending, startTransition] = useTransition();
  if (!asking) {
    return (
      <Button variant="ghost" size="sm" onClick={() => setAsking(true)}>
        Remove friend…
      </Button>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-2 text-sm">
      <span>Stop being friends with {username}?</span>
      <Button
        size="sm"
        variant="destructive"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            if (await saving(removeFriend(friendId))) router.push("/friends");
          })
        }
      >
        Remove
      </Button>
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => setAsking(false)}>
        Keep
      </Button>
    </span>
  );
}

/** Someone already signed in opened an invite link: be friends with
 *  whoever sent it, or not. */
export function InviteOffer({ token, inviter }: { token: string; inviter: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await saved(acceptInvite(token));
            if (result.error) setError(result.error);
            else router.replace("/friends");
          })
        }
      >
        <Check data-slot="icon" />
        Be friends with {inviter}
      </Button>
      <Button variant="ghost" disabled={pending} onClick={() => router.replace("/friends")}>
        No thanks
      </Button>
      {error && <p role="alert" className="w-full text-sm text-destructive">{error}</p>}
    </div>
  );
}

export interface OpenInvite {
  token: string;
  /** "Works for 6 more days". */
  left: string;
}

/**
 * Invite links: make one, copy it, cancel it. The link is the whole
 * address, made here from the page's own origin, as that's the address
 * the reader reaches this server by.
 */
export function InviteLinks({ invites }: { invites: OpenInvite[] }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              setError(null);
              const result = await saved(createInvite());
              if (result.error) setError(result.error);
              else if (result.token) setFresh(result.token);
            })
          }
        >
          <Link2 data-slot="icon" />
          Make an invite link
        </Button>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
      {invites.length > 0 && (
        <ul className="grid gap-2" aria-label="Unused invite links">
          {invites.map((invite) => (
            <InviteRow key={invite.token} invite={invite} fresh={invite.token === fresh} />
          ))}
        </ul>
      )}
    </div>
  );
}

/** The page's origin never changes while it's open. */
function noChange() {
  return () => {};
}

function InviteRow({ invite, fresh }: { invite: OpenInvite; fresh: boolean }) {
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();
  const field = useRef<HTMLInputElement>(null);
  // The origin is only known in the browser: the server's render shows the
  // path, and hydrating fills in the rest.
  const origin = useSyncExternalStore(noChange, () => window.location.origin, () => "");
  const link = `${origin}${invitePath(invite.token)}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard (plain http): select it for the reader to copy.
      field.current?.select();
    }
  }

  return (
    <li className="grid gap-1 rounded-lg border p-2" data-fresh={fresh ? "" : undefined}>
      <div className="flex items-center gap-2">
        <Input
          ref={field}
          readOnly
          value={link}
          aria-label="Invite link"
          className="min-w-0 flex-1 font-mono text-xs"
          onFocus={(e) => e.currentTarget.select()}
        />
        <Button size="sm" variant={fresh ? "default" : "outline"} onClick={copy}>
          {copied ? <Check data-slot="icon" /> : <Copy data-slot="icon" />}
          {copied ? "Copied" : "Copy"}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          title="Cancel this link"
          onClick={() => startTransition(async () => void (await saving(cancelInvite(invite.token))))}
        >
          <X data-slot="icon" />
          <span className="sr-only">Cancel this link</span>
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {fresh ? "New. " : ""}
        {invite.left}. Works once.
      </p>
    </li>
  );
}

const SHARING_LABELS: Record<SharingKey, { label: string; hint: string }> = {
  reading: {
    label: "What I’m reading",
    hint: "The books you’re reading now and the last few you finished, with how far along you are.",
  },
};

/** The "What friends can see" switches. */
export function SharingSettings({ initial }: { initial: Sharing }) {
  const [sharing, setLocal] = useState(initial);
  const [, startTransition] = useTransition();

  function flip(key: SharingKey, on: boolean) {
    const before = sharing;
    setLocal({ ...sharing, [key]: on });
    startTransition(async () => {
      if (!(await saving(setSharing(key, on)))) setLocal(before);
    });
  }

  return (
    <div className="grid gap-3">
      {(Object.keys(SHARING_LABELS) as SharingKey[]).map((key) => (
        <label key={key} className="flex items-start gap-2 text-sm" data-setting={SHARING_LABELS[key].label}>
          <input
            type="checkbox"
            checked={sharing[key]}
            onChange={(e) => flip(key, e.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-primary"
          />
          <span className="grid gap-0.5">
            <span>{SHARING_LABELS[key].label}</span>
            <span className="text-xs text-muted-foreground">{SHARING_LABELS[key].hint}</span>
          </span>
        </label>
      ))}
    </div>
  );
}
