"use client";

import { useActionState } from "react";
import { changePassword } from "@/lib/actions/account";
import type { ActionState } from "@/lib/actions/helpers";
import { submitKeepingInput } from "@/lib/submit-form";
import { saved } from "@/lib/save-failure";
import { PASSWORD_MIN_LENGTH } from "@/lib/password-length";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SignInAgain } from "@/components/sign-in-again";

/** Change-password form on the account page. The confirm field is checked
 *  here (it only guards against typos); everything real — current-password
 *  verification, new-password rules — happens in the server action.
 *
 *  `noPassword` is for an account single sign-on made: it sets a first
 *  password, with no current one to type, once the reader has signed in
 *  in the last ten minutes (`fresh`). */
export function ChangePasswordForm({ noPassword = null }: { noPassword?: { name: string; fresh: boolean } | null }) {
  const [state, formAction, pending] = useActionState(
    async (prev: ActionState, formData: FormData): Promise<ActionState> => {
      if (formData.get("newPassword") !== formData.get("confirm")) {
        return { error: "New passwords do not match" };
      }
      return saved(changePassword(prev, formData));
    },
    {},
  );

  if (noPassword && !noPassword.fresh) return <SignInAgain name={noPassword.name} what="set a password" />;

  return (
    // Sent from onSubmit so a wrong password or a typo in the confirm field
    // leaves what was typed, rather than emptying all three fields. A
    // change that works signs out and goes to the sign-in page.
    <form action={formAction} onSubmit={submitKeepingInput(formAction)} className="grid max-w-sm gap-4">
      {!noPassword && (
        <div className="grid gap-2">
          <Label htmlFor="current-password">Current password</Label>
          <Input
            id="current-password"
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            required
          />
        </div>
      )}
      <div className="grid gap-2">
        <Label htmlFor="new-password">New password</Label>
        <Input
          id="new-password"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          required
          minLength={PASSWORD_MIN_LENGTH}
          maxLength={72}
          aria-describedby="new-password-hint"
        />
        <p id="new-password-hint" className="text-xs text-muted-foreground">
          At least {PASSWORD_MIN_LENGTH} characters. A few words you&apos;ll remember make a good one.
        </p>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="confirm-password">Confirm new password</Label>
        <Input
          id="confirm-password"
          name="confirm"
          type="password"
          autoComplete="new-password"
          required
        />
      </div>
      <p className="text-xs text-muted-foreground">
        It signs you out everywhere, and turns off reminders on every device, your calendar link, API keys,
        open invites and the monthly email, in case someone else set them up.
      </p>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="removePasskeys" className="mt-0.5 size-4 shrink-0 accent-primary" />
        <span>
          Remove my passkeys too
          <span className="block text-xs text-muted-foreground">
            If someone may have known your password, they could have added one. Add yours again after.
          </span>
        </span>
      </label>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      {/* Always there (empty until then), so a screen reader hears it. */}
      <p role="status" className="text-sm text-muted-foreground empty:sr-only">
        {state.success ? "Password changed." : null}
      </p>
      <div>
        <Button type="submit" variant="outline" disabled={pending}>
          {pending ? (noPassword ? "Setting…" : "Changing…") : noPassword ? "Set password" : "Change password"}
        </Button>
      </div>
    </form>
  );
}
