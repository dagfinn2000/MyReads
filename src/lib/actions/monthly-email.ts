"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { actionIp } from "@/lib/action-ip";
import { requireUserId } from "@/lib/actions/helpers";
import { mailEnabled, MailError, sendMail } from "@/lib/mail";
import { isMonthKey, lastMonth, monthlyEmailConfirmed } from "@/lib/monthly-email";
import { monthlyConfirmEmail, monthlyConfirmToken, readMonthlyConfirmToken } from "@/lib/monthly-email-confirm";
import { composeMonthlyEmail } from "@/lib/monthly-email-run";
import { expectedSite } from "@/lib/passkeys";
import { linkSite } from "@/lib/password-reset";
import { parsePreferences, serverTimeZone } from "@/lib/preferences";
import { prisma } from "@/lib/prisma";
import { RateLimiter } from "@/lib/rate-limit";
import { securityLog } from "@/lib/security-log";

/**
 * Preferences › Monthly email's Send now: last month's email (or another
 * month's) to the reader's address straight away, to see what it looks
 * like in their own mail app. It doesn't count as the month's email.
 */

/** A few a quarter of an hour: enough to try a fix, not enough to make the
 *  server a way to fill someone's inbox. */
const sendLimiter = new RateLimiter(5, 15 * 60_000);

export async function sendMonthlyEmailNow(
  rawMonth?: unknown,
): Promise<{ sentTo: string } | { error: string }> {
  const userId = await requireUserId();
  if (!mailEnabled()) return { error: "Email isn’t set up on this server." };
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, username: true, preferences: true },
  });
  if (!user) return { error: "Couldn’t find your account." };
  const prefs = parsePreferences(user.preferences);
  if (!prefs.emailAddress) return { error: "Add your email address first." };
  if (!monthlyEmailConfirmed(prefs)) return { error: NOT_CONFIRMED };

  const now = new Date();
  const zone = prefs.timeZone || serverTimeZone();
  const latest = lastMonth(now, zone);
  const month = isMonthKey(rawMonth) && rawMonth <= latest ? rawMonth : latest;

  if (sendLimiter.blocked(userId)) {
    return { error: "That’s a few in a short while. Try again in a quarter of an hour." };
  }
  sendLimiter.hit(userId);

  // Where the reader has MyReads open now is where the email's links go,
  // when AUTH_URL doesn't say.
  const site = expectedSite(await headers())?.origin;
  if (site && site !== prefs.emailSite) {
    prefs.emailSite = site;
    await prisma.$executeRaw`
      UPDATE "User"
      SET "preferences" = COALESCE("preferences", '{}'::jsonb) || ${JSON.stringify({ emailSite: site })}::jsonb
      WHERE "id" = ${userId}`;
  }

  try {
    const email = await composeMonthlyEmail(user, prefs, month);
    await sendMail(email.message);
    return { sentTo: prefs.emailAddress };
  } catch (err) {
    if (err instanceof MailError) return { error: err.message };
    console.error("[myreads] monthly email (sent by hand) failed:", err);
    return { error: "Couldn’t put the email together. Try again in a moment." };
  }
}

const NOT_CONFIRMED = "Confirm your address first, with the link it was sent.";

/** Three links an hour: room for a typo, not for filling an inbox. */
const confirmLimiter = new RateLimiter(3, 60 * 60_000);

/**
 * Sends the reader's address a link that confirms it's theirs: the
 * monthly email goes nowhere until it's opened.
 */
export async function sendMonthlyEmailConfirmLink(): Promise<{ sentTo: string } | { error: string }> {
  const userId = await requireUserId();
  if (!mailEnabled()) return { error: "Email isn’t set up on this server." };
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, username: true, preferences: true },
  });
  if (!user) return { error: "Couldn’t find your account." };
  const prefs = parsePreferences(user.preferences);
  if (!prefs.emailAddress) return { error: "Add your email address first." };
  if (monthlyEmailConfirmed(prefs)) return { sentTo: prefs.emailAddress };
  const site = linkSite(expectedSite(await headers())?.origin ?? null);
  if (!site) return { error: "MyReads can’t tell its own address. Set AUTH_URL on the server." };

  if (confirmLimiter.blocked(userId)) return { error: "That’s enough links for now. Try again in an hour." };
  confirmLimiter.hit(userId);
  const token = monthlyConfirmToken({ userId, address: prefs.emailAddress });
  const link = `${site}/confirm-monthly-email?token=${encodeURIComponent(token)}`;
  try {
    await sendMail({
      to: prefs.emailAddress,
      ...monthlyConfirmEmail(user.username, link),
      headers: { "Auto-Submitted": "auto-generated" },
    });
  } catch (err) {
    if (err instanceof MailError) return { error: err.message };
    console.error("[myreads] monthly email confirm link failed:", err);
    return { error: "Couldn’t send the link. Try again in a moment." };
  }
  return { sentTo: prefs.emailAddress };
}

/** The link was opened and said yes to: the address is confirmed, if it's
 *  still the one given. */
export async function confirmMonthlyEmail(token: unknown): Promise<{ error?: string }> {
  const claim = readMonthlyConfirmToken(token);
  const gone = { error: "This link has run out, or the address has changed since. Ask for a new one in Preferences." };
  if (!claim) return gone;
  const count = await prisma.$executeRaw`
    UPDATE "User"
    SET "preferences" = "preferences" || jsonb_build_object('emailConfirmed', "preferences"->>'emailAddress')
    WHERE "id" = ${claim.userId}
      AND jsonb_typeof("preferences") = 'object'
      AND lower("preferences"->>'emailAddress') = lower(${claim.address})`;
  if (count === 0) return gone;
  securityLog("monthly-email-confirmed", { userId: claim.userId, ip: await actionIp() });
  revalidatePath("/account");
  return {};
}
