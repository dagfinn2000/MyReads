/**
 * The rules for friends and invite links that need no database: kept apart
 * from lib/friends.ts so the browser and unit tests can use them.
 */

/** How long an invite link works. */
export const INVITE_DAYS = 7;

/** How many unused invite links one reader can have at a time. */
export const INVITE_MAX = 10;

/** How many requests one reader can have waiting on others at a time, so
 *  no one can ask everyone on a big server at once. */
export const PENDING_REQUESTS_MAX = 20;

/** A pair of readers in the order Friendship stores them: the smaller id
 *  first, so one pair has one row whoever asked. */
export function friendPair(a: string, b: string): { userAId: string; userBId: string } {
  return a < b ? { userAId: a, userBId: b } : { userAId: b, userBId: a };
}

/** The other reader in a friendship row. */
export function otherInPair(row: { userAId: string; userBId: string }, me: string): string {
  return row.userAId === me ? row.userBId : row.userAId;
}

/** The address an invite link opens: the sign-up page with the invite. */
export function invitePath(token: string): string {
  return `/register?invite=${encodeURIComponent(token)}`;
}

/** Whether a string could be an invite token at all (base64url, the length
 *  32 bytes make), so a mangled link is turned away before any lookup. */
export function looksLikeInvite(token: unknown): token is string {
  return typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token);
}

/** "Works for 6 more days", "Works until tomorrow", "Works for 5 more
 *  hours": how long an invite has left, for the list of open invites. */
export function inviteLeft(expiresAt: Date, now: Date): string {
  const ms = expiresAt.getTime() - now.getTime();
  if (ms <= 0) return "Expired";
  const hours = Math.ceil(ms / 3_600_000);
  if (hours < 24) return hours === 1 ? "Works for another hour" : `Works for ${hours} more hours`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "Works for another day" : `Works for ${days} more days`;
}
