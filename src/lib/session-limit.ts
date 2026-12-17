/**
 * What every session cookie carries besides the account (auth.ts), and the
 * rules read from it. Kept free of Node-only imports: the proxy's lean
 * config (auth.config.ts) checks the age too, without a database.
 *
 * - `sid`, an id of this sign-in's own, so Sign out can end this session
 *   on the server and not only in this browser (lib/session-ids.ts).
 * - `signedInAt`, when the reader signed in (seconds, like `iat`). Auth.js
 *   renews the cookie as it's used, so without it a session used once a
 *   month would never end. NIST SP 800-63B-4 asks that a session end 30
 *   days after sign-in at most, so it does, however often it was renewed.
 *
 * A cookie made before these existed has neither, and is sent to sign in
 * once more: it could not be signed out of, nor told apart from a copy.
 */

/** How long a session lasts from sign-in, renewals or not: 30 days, as
 *  long as Auth.js's own cookie. */
export const SESSION_LIMIT_SECONDS = 30 * 24 * 60 * 60;

export interface SessionClaims {
  sid: string;
  signedInAt: number;
}

/** The claims a new sign-in's cookie starts with. */
export function newSessionClaims(nowMs = Date.now()): SessionClaims {
  return { sid: crypto.randomUUID(), signedInAt: Math.floor(nowMs / 1000) };
}

/** When a session signed in at `signedInAt` (seconds) ends, in ms. */
export function sessionEndsAt(signedInAt: number): number {
  return (signedInAt + SESSION_LIMIT_SECONDS) * 1000;
}

/** The session's id, or null for a cookie made before sessions had one. */
export function sessionId(token: Record<string, unknown>): string | null {
  return typeof token.sid === "string" && token.sid.length > 0 && token.sid.length <= 64 ? token.sid : null;
}

/**
 * Whether the cookie can no longer be used by age alone: it has no id or
 * sign-in time (made before they existed), or it signed in 30 days ago or
 * more, or (a clock gone wrong) in the future.
 */
export function sessionOutlived(token: Record<string, unknown>, nowMs = Date.now()): boolean {
  if (!sessionId(token)) return true;
  const at = token.signedInAt;
  if (typeof at !== "number" || !Number.isFinite(at)) return true;
  // A minute's grace for clocks that disagree a little.
  if (at * 1000 > nowMs + 60_000) return true;
  return nowMs >= sessionEndsAt(at);
}
