import bcrypt from "bcryptjs";
import { authOrUnavailable } from "@/lib/database-health";
import { passwordWork, PasswordWorkBusy } from "@/lib/password-work";
import { prisma } from "@/lib/prisma";
import { loginLimiter } from "@/lib/rate-limit";
import { securityLog } from "@/lib/security-log";
import { hasPassword, signedInRecently, ssoConfig } from "@/lib/sso-rules";

/** When too many passwords are being checked at once (lib/password-work.ts). */
export const BUSY = "MyReads is busy checking other passwords. Try again in a moment.";

/** What an account with no password is told when its sign-in is too old
 *  for a change only its owner may make. */
export const SIGN_IN_AGAIN =
  "For your safety, sign in again first: this needs a sign-in in the last ten minutes.";

/**
 * Proves the reader is the account's owner before a change a signed-in
 * session alone mustn't be enough for: their password, or for an account
 * single sign-on made, which has none, a sign-in in the last ten minutes
 * (lib/sso-rules.ts). `missing` is what to say when no password was typed.
 */
export async function confirmOwner(
  user: { id: string; username: string; passwordHash: string },
  password: unknown,
  missing: string,
): Promise<{ error: string } | { ok: true }> {
  if (!hasPassword(user)) {
    const session = await authOrUnavailable();
    return signedInRecently(session?.signedInAt) ? { ok: true } : { error: SIGN_IN_AGAIN };
  }
  if (typeof password !== "string" || !password) return { error: missing };
  // bcrypt reads at most 72 bytes; a longer string is no password of ours.
  if (password.length > 1000) return { error: "Current password is incorrect" };
  return checkPassword(user, password);
}

/** For a page with a change only the owner may make: null when the
 *  account has a password to type, or for an account single sign-on made,
 *  the provider's name and whether its sign-in is recent enough. */
export async function noPasswordState(userId: string): Promise<{ name: string; fresh: boolean } | null> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  if (!user || hasPassword(user)) return null;
  const session = await authOrUnavailable();
  return { name: ssoConfig()?.name ?? "single sign-on", fresh: signedInRecently(session?.signedInAt) };
}

/** What a removal says when no password was typed. */
export const PASSWORD_FIRST = "Enter your password first.";

/** confirmOwner for the signed-in reader, by id: for removing a way in
 *  (a passkey, the reset address, a sign-on link, an API key) as for
 *  adding one, so a borrowed session can't cut the owner off. */
export async function confirmOwnerById(
  userId: string,
  password: unknown,
  missing = PASSWORD_FIRST,
): Promise<{ error: string } | { ok: true }> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, username: true, passwordHash: true },
  });
  if (!user) return { error: "Not signed in." };
  return confirmOwner(user, password, missing);
}

/**
 * Rate-limited bcrypt check of an account's password, for the things a
 * signed-in session alone mustn't be enough for (changing the password,
 * deleting the account, adding a passkey): a session cookie proves someone
 * is signed in, not that it's the account's owner at an unlocked machine.
 * Keyed like the sign-in throttle in auth.ts, so failures here and there
 * pool together and these forms aren't a side door for guessing.
 */
export async function checkPassword(
  user: { id: string; username: string; passwordHash: string },
  password: string,
): Promise<{ error: string } | { ok: true }> {
  const key = `login:u:${user.username}`;
  if (loginLimiter.blocked(key)) {
    securityLog("password-check-failed", { userId: user.id, username: user.username, reason: "locked" });
    return { error: "Too many failed attempts — wait a few minutes and try again." };
  }
  let right: boolean;
  try {
    right = await passwordWork(() => bcrypt.compare(password, user.passwordHash));
  } catch (err) {
    if (err instanceof PasswordWorkBusy) return { error: BUSY };
    throw err;
  }
  if (!right) {
    loginLimiter.hit(key);
    securityLog("password-check-failed", { userId: user.id, username: user.username, reason: "wrong password" });
    return { error: "Current password is incorrect" };
  }
  loginLimiter.clear(key);
  return { ok: true };
}
