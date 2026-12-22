import crypto from "node:crypto";
import { requireAuthSecret } from "@/lib/auth-secret";
import { trustedProxyHops } from "@/lib/rate-limit";
import { deviceLabel } from "@/lib/reminders";
import type { Expected } from "@/lib/webauthn";

/**
 * Passkeys on the server, around lib/webauthn.ts: the one-time challenges a
 * browser signs, where this site expects passkeys from, and a name for a
 * new one.
 */

/** A passkey asked for (made or used) has this long to answer. */
export const CHALLENGE_MS = 5 * 60_000;
/** How many passkeys one account can have. */
export const MAX_PASSKEYS = 20;

type Purpose = "register" | "sign-in";
const PURPOSE_BYTE: Record<Purpose, number> = { register: 1, "sign-in": 2 };

/**
 * A challenge is 16 random bytes, when it runs out and what it's for,
 * signed with a key made from AUTH_SECRET over those and the account it's
 * for: 57 bytes, base64url, so a browser hands back exactly the same text.
 *
 * Nothing is kept while it waits. A list of waiting challenges, the way it
 * was before, had to be capped, and 2,000 sign-in starts from made-up
 * addresses pushed a reader's waiting challenge out of it, so their
 * passkey sign-in failed. Now only an answered one is kept, to make sure
 * it's answered once, and only a passkey that signed it can get it there.
 */
function challengeMac(body: Buffer, userId: string | null): Buffer {
  const key = crypto.createHmac("sha256", requireAuthSecret()).update("myreads-passkey-challenge").digest();
  return crypto.createHmac("sha256", key).update(body).update(userId ?? "").digest();
}

/** A new challenge for making a passkey (with the account) or signing in. */
export function issueChallenge(purpose: Purpose, userId: string | null = null, now = Date.now()): string {
  const body = Buffer.alloc(25);
  crypto.randomBytes(16).copy(body, 0);
  body.writeBigUInt64BE(BigInt(now + CHALLENGE_MS), 16);
  body[24] = PURPOSE_BYTE[purpose];
  return Buffer.concat([body, challengeMac(body, userId)]).toString("base64url");
}

/** Challenges answered and not yet run out, so each works once. On
 *  globalThis, as the rate limits are. */
const globalForPasskeys = globalThis as unknown as { passkeyAnswered?: Map<string, number> };
const answered = (globalForPasskeys.passkeyAnswered ??= new Map<string, number>());
/** Answered challenges kept at most: far more than a server's passkey
 *  sign-ins in five minutes. Past it a challenge is refused, not let in. */
const MAX_ANSWERED = 10_000;

/** True, once, for a challenge this server gave for this purpose (and
 *  account) that hasn't run out. */
export function takeChallenge(challenge: string, purpose: Purpose, userId: string | null = null, now = Date.now()): boolean {
  if (typeof challenge !== "string" || challenge.length !== 76) return false;
  const raw = Buffer.from(challenge, "base64url");
  // One text for one challenge: base64url has other spellings of the same
  // bytes, which would each count as unused.
  if (raw.length !== 57 || raw.toString("base64url") !== challenge) return false;
  const body = raw.subarray(0, 25);
  if (!crypto.timingSafeEqual(raw.subarray(25), challengeMac(body, userId))) return false;
  const expires = Number(body.readBigUInt64BE(16));
  if (body[24] !== PURPOSE_BYTE[purpose] || expires <= now) return false;

  for (const [key, until] of answered) {
    if (until > now) break; // kept in the order they were answered, nearly
    answered.delete(key);
  }
  if (answered.size >= MAX_ANSWERED) {
    for (const [key, until] of answered) if (until <= now) answered.delete(key);
  }
  if (answered.has(challenge) || answered.size >= MAX_ANSWERED) return false;
  answered.set(challenge, expires);
  return true;
}

/**
 * The origin pages are served from and the site's name for passkeys: from
 * AUTH_URL when it's set, otherwise from the request as the reverse proxy
 * passed it on (the same trust Auth.js gives it with AUTH_TRUST_HOST).
 * With no proxy in front (TRUSTED_PROXY_HOPS=0) the X-Forwarded headers
 * can only be the browser's own, so only Host counts: the address that
 * links in emails are made from (the reset address's confirm link, the
 * monthly email) can't be one a request made up.
 */
export function expectedSite(headers: Headers): Expected | null {
  const configured = process.env.AUTH_URL || process.env.NEXTAUTH_URL;
  let origin: string | null = null;
  if (configured) {
    try {
      origin = new URL(configured).origin;
    } catch {
      origin = null;
    }
  }
  if (!origin) {
    const proxied = trustedProxyHops() > 0;
    const forwarded = (name: string) => (proxied ? headers.get(name)?.split(",")[0]?.trim() : undefined);
    const host = forwarded("x-forwarded-host") || headers.get("host");
    const proto = forwarded("x-forwarded-proto") || "http";
    if (!host) return null;
    try {
      origin = new URL(`${proto}://${host}`).origin;
    } catch {
      return null;
    }
  }
  return { origin, rpId: new URL(origin).hostname };
}

/** Well-known passkey keepers, by the AAGUID they make passkeys with. */
const KEEPERS: Record<string, string> = {
  "fbfc3007-154e-4ecc-8c0b-6e020557d7bd": "iCloud Keychain",
  "dd4ec289-e01d-41c9-bb89-70fa845d4bf2": "iCloud Keychain",
  "ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4": "Google Password Manager",
  "adce0002-35bc-c60a-648b-0b25f1f05503": "Chrome on Mac",
  "08987058-cadc-4b81-b6e1-30de50dcbe96": "Windows Hello",
  "9ddd1817-af5a-4672-a2b9-3e3dd95000a9": "Windows Hello",
  "6028b017-b1d4-4c02-b4b3-afcdafc96bb2": "Windows Hello",
  "bada5566-a7aa-401f-bd96-45619a55120d": "1Password",
  "d548826e-79b4-db40-a3d8-11116f7e8349": "Bitwarden",
  "531126d6-e717-415c-9320-3d9aa6981239": "Dashlane",
  "50726f74-6f6e-5061-7373-50726f746f6e": "Proton Pass",
  "fdb141b2-5d84-443e-8a35-4698c205a502": "KeePassXC",
  "53414d53-554e-4700-0000-000000000000": "Samsung Pass",
};

/** A name for a new passkey: what keeps it when that's known, otherwise
 *  the browser and system it was made on. */
export function passkeyName(aaguid: string, userAgent: string | null): string {
  return KEEPERS[aaguid.toLowerCase()] ?? deviceLabel(userAgent);
}
