import crypto from "node:crypto";
import { requireAuthSecret } from "@/lib/auth-secret";
import { isEmailAddress } from "@/lib/email-address";

/**
 * Forgotten passwords by email (docs/SELF-HOSTING.md): a reader gives an
 * address for password resets on the Account page and confirms it from
 * their inbox; later "Forgot your password?" on the sign-in page sends a
 * link there to choose a new one. Only on a server that can send email
 * (lib/mail.ts).
 *
 * Both links carry a signed token (HMAC with AUTH_SECRET) rather than a
 * row in the database:
 *
 *  - A reset link names the account and when it runs out, and is signed
 *    over the account's password hash and session version too. Setting a
 *    new password changes the hash, so a link works once; signing out
 *    everywhere, or another reset, ends it as well.
 *  - A confirm link carries the address, the site it was asked from and
 *    when, and is signed over the account's session version, so a password
 *    change in between ends it. It works once: confirming an address, or
 *    removing the one there is, is the account's User.recoveryChangedAt,
 *    and a link sent before then does nothing.
 *
 * Changing or removing the address ends reset links already sent too
 * (they are signed over recoveryChangedAt): whoever reads an inbox the
 * reader has given up on can't use a link that's waiting there.
 *
 * Links always point at AUTH_URL, or at the site the reader confirmed
 * their address from: never at whatever address a request for a reset
 * named, which anyone can choose (a Host header).
 */

/** How long a reset link works. */
export const RESET_LINK_MINUTES = 60;
/** How long a confirm link works. */
export const CONFIRM_LINK_HOURS = 24;

const ID = /^[A-Za-z0-9_-]{1,64}$/;

function sign(payload: string): string {
  return crypto.createHmac("sha256", requireAuthSecret()).update(payload).digest("base64url");
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export interface ResetUser {
  id: string;
  passwordHash: string;
  tokenVersion: number;
  /** When the address for resets last changed, or null for never. */
  recoveryChangedAt: Date | null;
}

function resetPayload(user: ResetUser, expires: number): string {
  const changed = user.recoveryChangedAt?.getTime() ?? "";
  return `password-reset:${user.id}:${expires}:${user.passwordHash}:${user.tokenVersion}:${changed}`;
}

/** A reset link's token for the account as it is now. */
export function resetToken(user: ResetUser, now = Date.now()): string {
  const expires = Math.floor(now / 1000) + RESET_LINK_MINUTES * 60;
  return `${user.id}.${expires}.${sign(resetPayload(user, expires))}`;
}

/** Whose account a token names, read without trusting it yet; null for
 *  anything not shaped like one. */
export function resetTokenUser(token: unknown): string | null {
  if (typeof token !== "string" || token.length > 200) return null;
  const [id, expires, sig, extra] = token.split(".");
  if (extra !== undefined || !id || !ID.test(id) || !/^\d{1,12}$/.test(expires ?? "") || !sig) return null;
  return id;
}

/** Whether `token` is a reset link for this account as it is now, and
 *  hasn't run out. */
export function resetTokenOk(user: ResetUser, token: unknown, now = Date.now()): boolean {
  if (resetTokenUser(token) !== user.id) return false;
  const [, expiresText, sig] = (token as string).split(".");
  const expires = Number(expiresText);
  if (expires * 1000 <= now) return false;
  return same(sig, sign(resetPayload(user, expires)));
}

export interface ConfirmClaim {
  userId: string;
  address: string;
  /** Where the reader had MyReads open ("https://books.example.org"). */
  site: string;
}

/** A confirm link's token: the claim, when it runs out, and a signature
 *  over both and the account's session version. */
export function confirmToken(claim: ConfirmClaim, tokenVersion: number, now = Date.now()): string {
  const expires = Math.floor(now / 1000) + CONFIRM_LINK_HOURS * 3600;
  const body = Buffer.from(
    JSON.stringify({ u: claim.userId, a: claim.address, s: claim.site, e: expires, i: now }),
  ).toString("base64url");
  return `${body}.${sign(`recovery-email:${body}:${tokenVersion}`)}`;
}

/** The claim in a confirm token, read without trusting it yet; null for
 *  anything not shaped like one or run out. Check it with confirmTokenOk. */
export function readConfirmToken(token: unknown, now = Date.now()): ConfirmClaim | null {
  if (typeof token !== "string" || token.length > 2000) return null;
  const [body, sig, extra] = token.split(".");
  if (extra !== undefined || !body || !sig) return null;
  try {
    const raw = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Record<string, unknown>;
    const { u, a, s, e } = raw;
    if (typeof u !== "string" || !ID.test(u)) return null;
    if (typeof a !== "string" || !isEmailAddress(a)) return null;
    if (typeof s !== "string" || !/^https?:\/\/[^/\s]+$/.test(s)) return null;
    if (typeof e !== "number" || e * 1000 <= now) return null;
    return { userId: u, address: a, site: s };
  } catch {
    return null;
  }
}

/** Whether a confirm token was made here, for this account as it is now,
 *  and after its address last changed (confirmed or removed): a link works
 *  once, and one from before the reader removed an address, never. */
export function confirmTokenOk(
  token: string,
  user: { tokenVersion: number; recoveryChangedAt: Date | null },
): boolean {
  const [body, sig] = token.split(".");
  if (!same(sig ?? "", sign(`recovery-email:${body}:${user.tokenVersion}`))) return false;
  return !user.recoveryChangedAt || issuedAt(body) > user.recoveryChangedAt.getTime();
}

/** When a confirm token's link was asked for. One from before links said so
 *  counts from its end. Read only after the signature checks out. */
function issuedAt(body: string): number {
  const { i, e } = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as { i?: unknown; e?: unknown };
  if (typeof i === "number") return i;
  return typeof e === "number" ? (e - CONFIRM_LINK_HOURS * 3600) * 1000 : 0;
}

/** Where links point: AUTH_URL when it's set, else the site the reader
 *  confirmed their address from. */
export function linkSite(stored: string | null): string | null {
  const configured = process.env.AUTH_URL || process.env.NEXTAUTH_URL;
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // fall through
    }
  }
  return stored || null;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** A short email with one link, as text and as plain HTML. */
export function linkEmail(subject: string, lines: string[], link: { text: string; href: string }, after: string[]) {
  const text = [...lines, "", link.href, "", ...after].join("\n");
  const para = (s: string) => `<p style="margin:0 0 16px">${escapeHtml(s)}</p>`;
  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.5;color:#222;max-width:32rem;margin:0 auto;padding:24px">
${lines.map(para).join("\n")}
<p style="margin:24px 0"><a href="${escapeHtml(link.href)}" style="background:#2f5d50;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;display:inline-block">${escapeHtml(link.text)}</a></p>
${after.map((s) => `<p style="margin:0 0 16px;color:#666;font-size:14px">${escapeHtml(s)}</p>`).join("\n")}
</body></html>`;
  return { subject, text, html };
}

/** The email with a reset link. */
export function resetEmail(username: string, link: string) {
  return linkEmail(
    "Choose a new MyReads password",
    [`Someone, hopefully you, asked to reset the password of ${username} on MyReads.`, "Choose a new one here:"],
    { text: "Choose a new password", href: link },
    [
      "The link works once, for an hour.",
      "If it wasn't you, you can ignore this email: your password stays as it is.",
    ],
  );
}

/** The email that confirms an address for resets. */
export function confirmEmail(username: string, link: string) {
  return linkEmail(
    "Confirm your email for MyReads",
    [`Open this link to use this address for password resets of ${username} on MyReads:`],
    { text: "Use this address", href: link },
    [`The link works for ${CONFIRM_LINK_HOURS} hours.`, "If you didn't ask for this, you can ignore this email."],
  );
}
