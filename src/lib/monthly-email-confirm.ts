import crypto from "node:crypto";
import { requireAuthSecret } from "@/lib/auth-secret";
import { isEmailAddress } from "@/lib/email-address";
import { CONFIRM_LINK_HOURS, linkEmail } from "@/lib/password-reset";
import { parsePreferences } from "@/lib/preferences";
import { prisma } from "@/lib/prisma";

/**
 * The monthly email goes only to an address its reader has shown is
 * theirs, by opening a link sent to it: any reader could otherwise have
 * the server mail whoever they liked, five a quarter of an hour with Send
 * it to me. `emailConfirmed` is the address that was confirmed, so giving
 * another one needs confirming again, and going back to it doesn't.
 * Addresses given before this asked (3.2.2) count as confirmed.
 */

export interface MonthlyConfirmClaim {
  userId: string;
  address: string;
}

const ID = /^[A-Za-z0-9_-]{1,64}$/;

function sign(body: string): string {
  return crypto.createHmac("sha256", requireAuthSecret()).update(`monthly-email-confirm:${body}`).digest("base64url");
}

/** A confirm link's token: the account, the address and when it runs out,
 *  signed. */
export function monthlyConfirmToken(claim: MonthlyConfirmClaim, now = Date.now()): string {
  const expires = Math.floor(now / 1000) + CONFIRM_LINK_HOURS * 3600;
  const body = Buffer.from(JSON.stringify({ u: claim.userId, a: claim.address, e: expires })).toString("base64url");
  return `${body}.${sign(body)}`;
}

/** The claim in a token made here that hasn't run out; null for anything
 *  else. */
export function readMonthlyConfirmToken(token: unknown, now = Date.now()): MonthlyConfirmClaim | null {
  if (typeof token !== "string" || token.length > 2000) return null;
  const [body, sig, extra] = token.split(".");
  if (extra !== undefined || !body || !sig) return null;
  const want = Buffer.from(sign(body));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
  try {
    const { u, a, e } = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Record<string, unknown>;
    if (typeof u !== "string" || !ID.test(u)) return null;
    if (typeof a !== "string" || !isEmailAddress(a)) return null;
    if (typeof e !== "number" || e * 1000 <= now) return null;
    return { userId: u, address: a };
  } catch {
    return null;
  }
}

/** The email with the link. */
export function monthlyConfirmEmail(username: string, link: string) {
  return linkEmail(
    "Confirm your email for MyReads",
    [`Open this link to get the monthly reading email of ${username} on MyReads at this address:`],
    { text: "Yes, send it here", href: link },
    [`The link works for ${CONFIRM_LINK_HOURS} hours.`, "If you didn't ask for this, you can ignore this email: nothing will be sent."],
  );
}

/** What a confirm link would confirm, while it still could: for its page
 *  to ask first, so a mail scanner opening the link changes nothing. */
export async function monthlyConfirmClaim(token: unknown): Promise<{ username: string; address: string } | null> {
  const claim = readMonthlyConfirmToken(token);
  if (!claim) return null;
  const user = await prisma.user.findUnique({ where: { id: claim.userId }, select: { username: true, preferences: true } });
  if (!user) return null;
  const prefs = parsePreferences(user.preferences);
  // Only while it's still the address given.
  if (prefs.emailAddress.toLowerCase() !== claim.address.toLowerCase()) return null;
  return { username: user.username, address: prefs.emailAddress };
}
