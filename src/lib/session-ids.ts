import { prisma } from "@/lib/prisma";
import type { ServerJob } from "@/lib/server-jobs";
import { sessionEndsAt, sessionId } from "@/lib/session-limit";

/**
 * Sign out on the server (audit T-02). A session is a JWT cookie with no
 * row behind it, so clearing the cookie in one browser left any copy of
 * it working for up to 30 days: one in another browser profile, a proxy's
 * log or malware's hands. Each sign-in's cookie has an id of its own
 * (lib/session-limit.ts); Sign out lists it in SignedOutSession, and the
 * jwt callback in auth.ts refuses a cookie whose id is listed.
 *
 * A row is only kept until the session would have ended by itself, 30 days
 * after its sign-in; the hourly sweep deletes the rest.
 */

/** Lists the session in `token` as signed out. Never throws: a sign-out
 *  must always reach the browser, and a cookie with no id or whose account
 *  is gone (Delete account signs out after the row is deleted) has nothing
 *  left to end. */
export async function recordSignOut(token: Record<string, unknown> | null | undefined): Promise<void> {
  if (!token) return;
  const sid = sessionId(token);
  const userId = typeof token.id === "string" ? token.id : null;
  const signedInAt = typeof token.signedInAt === "number" ? token.signedInAt : null;
  if (!sid || !userId || signedInAt === null) return;
  try {
    await prisma.signedOutSession.upsert({
      where: { id: sid },
      create: { id: sid, userId, expiresAt: new Date(sessionEndsAt(signedInAt)) },
      update: {},
    });
  } catch {
    // The account was deleted a moment ago (its sessions went with it), or
    // the database is down, when the cookie is still cleared.
  }
}

/** Whether the session with this id was signed out of. */
export async function isSignedOut(sid: string): Promise<boolean> {
  const row = await prisma.signedOutSession.findUnique({ where: { id: sid }, select: { id: true } });
  return row !== null;
}

/** Deletes the rows of sessions that have ended by themselves since;
 *  returns how many went. */
export async function forgetEndedSignOuts(now: Date): Promise<number> {
  const { count } = await prisma.signedOutSession.deleteMany({ where: { expiresAt: { lte: now } } });
  return count;
}

/** Once an hour, forgets signed-out sessions that have ended anyway. */
export function signedOutSessionsJob(): ServerJob {
  return {
    name: "signed-out sessions",
    everyMinutes: 60,
    async run(now) {
      await forgetEndedSignOuts(now);
    },
  };
}
