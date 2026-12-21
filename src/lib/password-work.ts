import bcrypt from "bcryptjs";

/**
 * Checking or hashing a password with bcrypt (bcryptjs, plain JavaScript)
 * takes about a quarter of a second of the server's one JavaScript thread.
 * The sign-in limits (lib/rate-limit.ts) count wrong passwords by name and
 * by address, but an address can be made up when no proxy vouches for it,
 * and many machines can share the work. Measured on 2026-12-21: forty wrong
 * passwords sent at once, each for a different made-up name from a
 * different made-up address, kept every page waiting for up to seven
 * seconds while bcrypt ran forty times over.
 *
 * So passwords take turns: one is checked at a time (RUNNING_MAX), a few
 * more wait their turn, and any beyond that are turned away at once as
 * PasswordWorkBusy, which the caller reports as "busy, try again". Whatever
 * arrives, the rest of MyReads keeps answering, and a turned-away attempt
 * costs nothing.
 */

/** Checked at once. bcryptjs runs on the one thread, so two at once finish
 *  no sooner than one after the other: one at a time costs nothing and
 *  keeps a page waiting at most one slice of bcrypt's work (it hands the
 *  thread back every 100 ms). */
export const RUNNING_MAX = 1;

/** Waiting their turn: about four seconds' work at most, which a person
 *  signing in during a flood of wrong passwords can live with. */
export const WAITING_MAX = 16;

export class PasswordWorkBusy extends Error {
  constructor() {
    super("Too many passwords are being checked at once");
    this.name = "PasswordWorkBusy";
  }
}

interface Turns {
  running: number;
  waiting: (() => void)[];
}

// On globalThis, as the rate limits are: the server's routes and actions
// can each be bundled with their own copy of this module, and the turns
// have to be the whole server's.
const globalForTurns = globalThis as unknown as { passwordTurns?: Turns };
const turns = (globalForTurns.passwordTurns ??= { running: 0, waiting: [] });

/**
 * Runs `work` (a bcrypt compare or hash) when its turn comes. Throws
 * PasswordWorkBusy, without running it, when too many are already waiting.
 */
export async function passwordWork<T>(work: () => Promise<T>): Promise<T> {
  if (turns.running < RUNNING_MAX) {
    turns.running++;
  } else {
    if (turns.waiting.length >= WAITING_MAX) throw new PasswordWorkBusy();
    // The one finishing hands its turn straight over (below), so `running`
    // stays as it is.
    await new Promise<void>((resolve) => turns.waiting.push(resolve));
  }
  try {
    return await work();
  } finally {
    const next = turns.waiting.shift();
    if (next) next();
    else turns.running--;
  }
}

/** A new password's bcrypt hash, when its turn comes (throws
 *  PasswordWorkBusy like passwordWork). */
export function hashPassword(password: string): Promise<string> {
  return passwordWork(() => bcrypt.hash(password, 12));
}

/** How busy it is, for tests. */
export function passwordWorkLoad(): { running: number; waiting: number } {
  return { running: turns.running, waiting: turns.waiting.length };
}
