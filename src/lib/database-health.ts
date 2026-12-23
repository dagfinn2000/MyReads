import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { Session } from "next-auth";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { DATABASE_UNAVAILABLE } from "@/lib/save-failure";

/**
 * Telling "signed out" apart from "the database isn't answering".
 *
 * Every session is checked against the database (the `jwt` callback in
 * auth.ts reads the account's tokenVersion). When the database is down,
 * that read throws, Auth.js swallows the error and auth() answers null:
 * exactly what it answers for a visitor who isn't signed in. So a database
 * restart used to send every reader to the sign-in page, where signing in
 * failed too and said the password was wrong.
 *
 * Only a request that carries a session cookie and still comes back without
 * a session needs a second look: then one trivial query says whether the
 * database is there. Signed-out visitors and live sessions cost nothing
 * extra.
 */

/** Thrown when a signed-in request can't be served because the database
 *  isn't answering. Error pages and failed saves recognise its digest
 *  (lib/save-failure.ts) and say so plainly. */
export class DatabaseUnavailableError extends Error {
  readonly digest = DATABASE_UNAVAILABLE;
  constructor() {
    super("The database isn’t answering");
    this.name = "DatabaseUnavailableError";
  }
}

/** Whether the database answers a trivial query. Connecting gives up after
 *  5 seconds (lib/prisma.ts). */
export async function databaseAnswers(): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

/** Auth.js's session cookie, under any of its names (lib/session-cookie.ts), whole or in chunks. */
const SESSION_COOKIE = /^(__Secure-|__Host-)?authjs\.session-token(\.\d+)?$/;

async function hasSessionCookie(): Promise<boolean> {
  try {
    return (await cookies()).getAll().some((c) => SESSION_COOKIE.test(c.name));
  } catch {
    return false; // not in a request (a test, a job): nobody to tell
  }
}

/** Whether a request that came back without a session did so because the
 *  database isn't answering, rather than because nobody is signed in. */
export async function sessionLostToDatabase(): Promise<boolean> {
  return (await hasSessionCookie()) && !(await databaseAnswers());
}

/**
 * auth(), except that a session the database couldn't check throws
 * DatabaseUnavailableError instead of looking signed out. For pages and
 * server actions, whose error pages and save messages explain it.
 */
export async function authOrUnavailable(): Promise<Session | null> {
  const session = await auth();
  if (session?.user?.id) return session;
  if (await sessionLostToDatabase()) throw new DatabaseUnavailableError();
  return session;
}

/**
 * The answer for an API request that came without a session: 401, or 503
 * when it's the database that's missing, so the page can say "try again"
 * instead of "sign in again".
 */
export async function noSessionResponse(): Promise<NextResponse> {
  if (await sessionLostToDatabase()) {
    return NextResponse.json(
      { error: "MyReads can’t reach its database right now. Try again in a moment." },
      { status: 503, headers: { "Retry-After": "30" } },
    );
  }
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}
