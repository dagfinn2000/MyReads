import { unstable_rethrow } from "next/navigation";
import { isConnectionError, isStalePage } from "@/lib/outbox";

/**
 * What a save that didn't go through says, and the helpers that keep such a
 * failure from taking the page with it.
 *
 * A server action that throws (the connection dropped, the server failed,
 * the database isn't answering) rejects its promise. Inside a transition
 * that rejection goes to the error boundary, which swaps the whole page for
 * an error screen: whatever was typed beside the button is lost, and the
 * screen talks about the page instead of the save. These turn the failure
 * into words said where the reader is, and leave the page as it was.
 *
 * An action that redirects also rejects (Next.js hands the redirect to the
 * router that way), so each helper lets Next's own errors through first.
 *
 * Client-safe: nothing here reaches the server.
 */

/**
 * The digest a server error carries when the database didn't answer
 * (lib/database-health.ts). Next.js keeps a digest an error already has, so
 * this reaches error pages and failed actions as it is, where any other
 * server error's message is hidden in production.
 */
export const DATABASE_UNAVAILABLE = "MYREADS_DATABASE_UNAVAILABLE";

/** Whether `err` is the server saying its database isn't answering. */
export function isDatabaseUnavailable(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { digest?: unknown }).digest === DATABASE_UNAVAILABLE;
}

/** What to tell the reader about a save that failed with `err`. It stays
 *  on the page, so it says what happened, not how things are now. */
export function saveFailedText(err: unknown): string {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return "You’re offline, so that wasn’t saved. Try again once you’re back online.";
  }
  if (isDatabaseUnavailable(err)) {
    return "MyReads couldn’t reach its database, so that wasn’t saved. Try again in a moment.";
  }
  if (isStalePage(err)) {
    return "MyReads was updated since this page opened, so that wasn’t saved. Reload the page and try again.";
  }
  if (isConnectionError(err)) {
    return "MyReads couldn’t be reached, so that wasn’t saved. Try again in a moment.";
  }
  return "Something went wrong on the server, so that wasn’t saved. Try again in a moment.";
}

/**
 * Wraps a `useActionState` action so a failed save comes back as the
 * form's error instead of throwing. Forms sent with submitKeepingInput keep
 * what was typed, so the reader only has to press the button again.
 */
export function keepOnFailure<S extends { error?: string }, P>(
  action: (state: S, payload: P) => Promise<S>,
): (state: S, payload: P) => Promise<S> {
  return async (state, payload) => {
    try {
      return await action(state, payload);
    } catch (err) {
      unstable_rethrow(err);
      return { error: saveFailedText(err) } as S;
    }
  };
}

/**
 * For an action whose answer carries its own `error`, shown beside the
 * control: a failure comes back the same way, with the reason.
 */
export async function saved<T extends { error?: string }>(save: Promise<T>): Promise<T> {
  try {
    return await save;
  } catch (err) {
    unstable_rethrow(err);
    return { error: saveFailedText(err) } as T;
  }
}

/**
 * For a save that answers nothing, said beside its control: resolves to
 * null when it went through, or to what to say when it didn't.
 */
export async function saveError(save: Promise<unknown>): Promise<string | null> {
  try {
    await save;
    return null;
  } catch (err) {
    unstable_rethrow(err);
    return saveFailedText(err);
  }
}

// --- The save-failed notice (components/save-failed-notice.tsx) -----------

type Listener = () => void;

export interface SaveFailure {
  text: string;
  at: number;
  /** The server or its database didn't answer, which passes: the notice
   *  changes once they do (lib/use-server-back.ts). */
  passes: boolean;
}

/** Whether `err` came of a server, or a database, that may answer again soon. */
function mayPass(err: unknown): boolean {
  return isDatabaseUnavailable(err) || (isConnectionError(err) && !isStalePage(err));
}

/** What the notice says once MyReads answers again. */
export const SAVE_AGAIN = "MyReads can be reached again, but your last change wasn’t saved. Make it once more.";

let current: SaveFailure | null = null;
const listeners = new Set<Listener>();

/** Says, in the notice at the foot of the page, that a save failed. */
export function reportSaveFailure(err: unknown): void {
  current = { text: saveFailedText(err), at: Date.now(), passes: mayPass(err) };
  for (const l of listeners) l();
}

export function dismissSaveFailure(): void {
  current = null;
  for (const l of listeners) l();
}

export function subscribeSaveFailure(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function currentSaveFailure(): SaveFailure | null {
  return current;
}

/**
 * For a save with nowhere of its own to say it failed (a button, a chip, a
 * switch): resolves to whether it went through, after telling the reader in
 * the notice when it didn't. It never rejects, so a transition around it
 * doesn't end on the error screen.
 */
export async function saving(save: Promise<unknown>): Promise<boolean> {
  try {
    await save;
    return true;
  } catch (err) {
    unstable_rethrow(err);
    reportSaveFailure(err);
    return false;
  }
}
