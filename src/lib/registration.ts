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
