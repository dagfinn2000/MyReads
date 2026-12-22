/**
 * A record of what happens to accounts (audit T-06): who signed in or
 * failed to, from where, and when, and every change to how an account is
 * protected. One JSON line per event on the server's output, where `docker
 * compose logs app` and any log collector already look, so a break-in can
 * be noticed and traced. docker-compose.yml rotates the log, keeping about
 * 100 MB.
 *
 * Never a password, a token, a cookie, an email address or a passkey's key:
 * only the fields below can be written, and each is a short plain value.
 *
 *   docker compose logs app | grep '"security"'
 */

export type SecurityEvent =
  /** Signed in (password or passkey). */
  | "sign-in"
  /** A wrong password, an unknown name or a passkey that didn't check out. */
  | "sign-in-failed"
  /** Refused without a check: the name or address had too many failures,
   *  or too many passwords were being checked at once (reason "too many at
   *  once", lib/password-work.ts). */
  | "sign-in-locked"
  | "sign-out"
  | "sign-up"
  /** Sign-up closed, too many from one address, or an invite gone. */
  | "sign-up-refused"
  /** The current password, asked for before a change, was wrong. */
  | "password-check-failed"
  | "password-changed"
  /** What a password change or reset took away with it (`removed`,
   *  lib/secure-account.ts): push devices, the calendar link, API keys,
   *  invites, the monthly email, and passkeys when asked. */
  | "account-secured"
  /** Given a new password by the server's owner (`myreads reset-password`,
   *  scripts/myreads.mjs, which writes this line itself), or chosen
   *  through a link emailed by "Forgot your password?". */
  | "password-reset"
  /** "Forgot your password?" asked for a link for this account. */
  | "password-reset-asked"
  /** An address for password resets confirmed, or removed. */
  | "recovery-email-set"
  | "recovery-email-removed"
  | "passkey-added"
  | "passkey-removed"
  /** An identity at the server's single sign-on provider linked to an
   *  account, or unlinked from it. */
  | "sso-linked"
  | "sso-unlinked"
  /** An API key made or deleted on the Account page (lib/api-keys.ts). */
  | "api-key-created"
  | "api-key-deleted"
  /** A request to /api/v1 with a key that isn't one of the server's. */
  | "api-key-refused"
  /** Reading reminders turned on in a browser, or off for one. */
  | "push-device-added"
  | "push-device-removed"
  /** Someone became a friend: a request said yes to (method "request"),
   *  or an invite link used by someone signed in (method "invite link"). */
  | "friend-added"
  /** An invite link made. */
  | "invite-created"
  /** What friends can see: a "What friends can see" switch (method names
   *  it and on or off), or a shelf's sharing (method "shelf"). */
  | "sharing-changed"
  /** Where the monthly email goes: an address given, never the address. */
  | "monthly-email-set"
  /** That address shown to be the reader's, by the link sent to it. */
  | "monthly-email-confirmed"
  /** Your own CSS saved. */
  | "own-css-changed"
  /** "Sign out everywhere else": every other session ended. */
  | "signed-out-elsewhere"
  | "account-deleted"
  | "backup-restored"
  /** A request to a guarded API address from another site's page. */
  | "cross-site-refused";

export interface SecurityDetails {
  userId?: string;
  username?: string;
  /** The client address as the rate limits see it (lib/rate-limit.ts). */
  ip?: string;
  /** How: "password", "passkey", "single sign-on", "invite", "email
   *  link"; for an API
   *  key, what it may do ("read", "read and log reading"). */
  method?: string;
  /** Why it was refused, in a word or two. */
  reason?: string;
  /** The address asked for, for refused requests. */
  path?: string;
  /** What went with it, in a few words ("2 push devices, calendar link"). */
  removed?: string;
  /** On the last line written before more like it go unwritten for a
   *  while (see QUIET_SAME): for how long, and which ones. */
  quieted?: string;
}

const FIELDS: (keyof SecurityDetails)[] = ["userId", "username", "ip", "method", "reason", "path", "removed", "quieted"];

/** Failures are warnings, so a collector can pick them out. */
const WARNINGS = new Set<SecurityEvent>([
  "sign-in-failed",
  "sign-in-locked",
  "sign-up-refused",
  "password-check-failed",
  "cross-site-refused",
  "api-key-refused",
]);

/** The line `securityLog` writes, without writing it. */
export function securityLine(event: SecurityEvent, details: SecurityDetails = {}, now = new Date()): string {
  const record: Record<string, string> = {
    time: now.toISOString(),
    level: WARNINGS.has(event) ? "warn" : "info",
    kind: "security",
    event,
  };
  for (const field of FIELDS) {
    const value = details[field];
    // Short, plain values only: a typed username can hold anything. (JSON
    // escapes a line break anyway, so none can forge a second line.)
    if (typeof value === "string" && value) record[field] = value.replace(/[\u0000-\u001f\u007f]/g, "?").slice(0, 200);
  }
  return JSON.stringify(record);
}

/**
 * How many warnings alike are written a minute: of one event, for one
 * reason, from one address (QUIET_SAME), and of one event in all
 * (QUIET_EVENT). Anyone can make warnings as fast as they can send
 * requests, 300 a second with a made-up invite link, and the log keeps
 * about 100 MB: unquieted, 40 minutes of that pushed out everything before
 * it. The last line written says it's the last (`quieted`). One address
 * going quiet doesn't use up the others' share. Everything else, sign-ins
 * and changes to accounts included, is always written.
 */
export const QUIET_SAME = 10;
export const QUIET_EVENT = 120;
const QUIET_MS = 60_000;
/** Addresses counted at once; past that, only QUIET_EVENT holds. */
const QUIET_KEYS_MAX = 10_000;

type Count = { count: number; until: number };
const globalForQuiet = globalThis as unknown as { securityLogQuiet?: Map<string, Count> };
const counted = (globalForQuiet.securityLogQuiet ??= new Map<string, Count>());

/** Counts one more under `key`: true while it's within `max` this minute. */
function within(key: string, max: number, now: number): boolean | "last" {
  let c = counted.get(key);
  if (!c || c.until <= now) {
    if (counted.size >= QUIET_KEYS_MAX) {
      for (const [k, old] of counted) if (old.until <= now) counted.delete(k);
      if (counted.size >= QUIET_KEYS_MAX) return true;
    }
    c = { count: 0, until: now + QUIET_MS };
    counted.set(key, c);
  }
  c.count++;
  return c.count < max ? true : c.count === max ? "last" : false;
}

/** Writes one event to the server's log. Never throws. */
export function securityLog(event: SecurityEvent, details: SecurityDetails = {}, now = Date.now()): void {
  try {
    if (WARNINGS.has(event)) {
      const same = within(`${event}|${details.reason ?? ""}|${details.ip ?? ""}`, QUIET_SAME, now);
      if (!same) return;
      const all = within(`${event}|`, QUIET_EVENT, now);
      if (!all) return;
      const quieted =
        all === "last" ? "1 minute, every address" : same === "last" ? "1 minute, this address" : undefined;
      console.warn(securityLine(event, quieted ? { ...details, quieted } : details, new Date(now)));
    } else {
      console.log(securityLine(event, details, new Date(now)));
    }
  } catch {
    // Logging must never stop a sign-in.
  }
}
