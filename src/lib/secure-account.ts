import type { Prisma } from "@prisma/client";
import { parsePreferences } from "@/lib/preferences";

/**
 * What a password change or reset takes away besides every session: the
 * things a session alone could set up that keep working without one. A
 * borrowed phone or a shared computer is enough to add each of them, and
 * the point of a new password is that whoever had the old way in has none
 * left. The security test of 2026-12-22 (M1) found all of these still
 * working after a password change and a new AUTH_SECRET:
 *
 *  - reminders to a browser: they name the book being read;
 *  - the calendar link, which lists the books and their days;
 *  - API keys, which read the whole library;
 *  - open invites, which make an account that's a friend from the start;
 *  - the monthly email, which goes to whatever address was typed.
 *
 * Passkeys only go when the reader asks: adding one needs the password,
 * so a borrowed session alone can't, but someone who knew the old one
 * could have. Friends and what they can see stay, for the reader to look
 * over (the sign-in page says so after the change).
 *
 * scripts/myreads.mjs does the same for `myreads reset-password`, which
 * can't load this file; secure-account.db.test.ts checks the two agree.
 */

export interface Secured {
  pushDevices: number;
  calendarLink: boolean;
  apiKeys: number;
  invites: number;
  monthlyEmail: boolean;
  passkeys: number;
}

/** Takes it all away for `userId`, in the transaction that sets the new
 *  password, and says what went. */
export async function secureAccount(
  tx: Prisma.TransactionClient,
  userId: string,
  { passkeys = false }: { passkeys?: boolean } = {},
): Promise<Secured> {
  // One at a time: a transaction has the one connection.
  const push = await tx.pushDevice.deleteMany({ where: { userId } });
  const calendar = await tx.calendarFeed.deleteMany({ where: { userId } });
  const keys = await tx.apiKey.deleteMany({ where: { userId } });
  const invites = await tx.invite.deleteMany({ where: { userId } });
  const passkeyRows = passkeys ? await tx.passkey.deleteMany({ where: { userId } }) : { count: 0 };
  const user = await tx.user.findUnique({ where: { id: userId }, select: { preferences: true } });
  const prefs = parsePreferences(user?.preferences);
  const monthlyEmail = prefs.monthlyEmail || prefs.emailAddress !== "";
  if (monthlyEmail) {
    await tx.$executeRaw`
      UPDATE "User"
      SET "preferences" = CASE WHEN jsonb_typeof("preferences") = 'object' THEN "preferences" ELSE '{}'::jsonb END
        || '{"monthlyEmail": false, "emailAddress": "", "emailConfirmed": ""}'::jsonb
      WHERE "id" = ${userId}`;
  }
  return {
    pushDevices: push.count,
    calendarLink: calendar.count > 0,
    apiKeys: keys.count,
    invites: invites.count,
    monthlyEmail,
    passkeys: passkeyRows.count,
  };
}

/** What went, in a few words for the security log ("2 push devices,
 *  calendar link, 1 API key"), or "nothing else". */
export function securedText(s: Secured): string {
  const parts = [
    s.pushDevices && `${s.pushDevices} push ${s.pushDevices === 1 ? "device" : "devices"}`,
    s.calendarLink && "calendar link",
    s.apiKeys && `${s.apiKeys} API ${s.apiKeys === 1 ? "key" : "keys"}`,
    s.invites && `${s.invites} ${s.invites === 1 ? "invite" : "invites"}`,
    s.monthlyEmail && "monthly email",
    s.passkeys && `${s.passkeys} ${s.passkeys === 1 ? "passkey" : "passkeys"}`,
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : "nothing else";
}
