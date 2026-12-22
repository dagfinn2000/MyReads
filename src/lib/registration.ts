import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";

/**
 * Who may make an account without an invite link (audit T-05). Open
 * registration let anyone who could reach the server sign up, and then
 * upload covers, use the catalogues and point the monthly email anywhere.
 * So by default it is open only until the first account exists: the person
 * setting the server up makes theirs, and everyone after comes in with an
 * invite link from a member's Friends page (unless DISABLE_INVITES=true).
 *
 * REGISTRATION picks the rule:
 *   first (default)  open until there is one account, then closed
 *   open             anyone can sign up
 *   closed           nobody can, except with an invite link
 * DISABLE_REGISTRATION=true, the older setting, still means closed.
 */
export type RegistrationMode = "first" | "open" | "closed";

export function registrationMode(): RegistrationMode {
  if (process.env.DISABLE_REGISTRATION?.trim().toLowerCase() === "true") return "closed";
  const mode = process.env.REGISTRATION?.trim().toLowerCase();
  return mode === "open" || mode === "closed" ? mode : "first";
}

/** Whether someone without an invite may make an account right now. */
export async function registrationOpen(): Promise<boolean> {
  const mode = registrationMode();
  if (mode !== "first") return mode === "open";
  return !(await hasAccounts());
}

/** Whether anyone has an account on this server yet. A new server sends
 *  its first visitor from sign-in to making that first account. */
export async function hasAccounts(): Promise<boolean> {
  return (await prisma.user.findFirst({ select: { id: true } })) !== null;
}

/** Held while a first account is made, so two sign-ups at the same moment
 *  on a new server can't both be the first (a transaction-scoped Postgres
 *  advisory lock; any number unique to this use will do). */
export const FIRST_ACCOUNT_LOCK = 7_301_917;

/**
 * The setup code a new server asks for before its first account, while
 * REGISTRATION is first. Without it, whoever reached a freshly started
 * server before its owner made the first account, and sign-up then closed
 * to the owner. The code is made from AUTH_SECRET, so it stays the same
 * across restarts and only someone who can read the server's settings or
 * its log has it: the server prints it there (announceSetupCode), and
 * `myreads setup-code` prints it too. Sixteen hexadecimal digits in fours.
 */
export function setupCode(secret = process.env.AUTH_SECRET): string | null {
  if (!secret) return null;
  const hex = crypto.createHmac("sha256", secret).update("myreads-first-account").digest("hex").slice(0, 16);
  return hex.match(/.{4}/g)!.join("-");
}

/** Whether `given` is the setup code, however it was typed: capitals,
 *  spaces and dashes don't matter. */
export function setupCodeMatches(given: unknown, secret = process.env.AUTH_SECRET): boolean {
  const code = setupCode(secret);
  if (!code || typeof given !== "string" || given.length > 100) return false;
  const typed = Buffer.from(given.toLowerCase().replace(/[\s-]/g, ""));
  const wanted = Buffer.from(code.replace(/-/g, ""));
  return typed.length === wanted.length && crypto.timingSafeEqual(typed, wanted);
}

/** Whether a sign-up without an invite must give the setup code now: the
 *  first account, while REGISTRATION is first. */
export async function setupCodeNeeded(): Promise<boolean> {
  return registrationMode() === "first" && !(await hasAccounts());
}

/** What a sign-up without the right setup code is told. */
export const SETUP_CODE_WRONG =
  "That setup code isn’t right. MyReads prints it in its log when it starts: run docker compose logs app | grep \"setup code\".";

const ANNOUNCE_EVERY_MS = 10 * 60_000;
const announced = globalThis as unknown as { setupCodeAnnouncedAt?: number };

/**
 * Prints the setup code in the server's log while it's needed: when the
 * server starts, and when the sign-up page is opened, at most every ten
 * minutes (a database down at start-up, or a log that has rotated, still
 * gets it there). Nothing when there's an account already, or the
 * database can't say.
 */
export async function announceSetupCode(now = Date.now()): Promise<void> {
  if (now - (announced.setupCodeAnnouncedAt ?? -Infinity) < ANNOUNCE_EVERY_MS) return;
  const code = setupCode();
  if (!code || !(await setupCodeNeeded().catch(() => false))) return;
  announced.setupCodeAnnouncedAt = now;
  console.log(
    `[myreads] No accounts yet. To make the first one, open the sign-up page and enter this setup code: ${code}`,
  );
}
