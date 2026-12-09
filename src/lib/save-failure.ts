import { isConnectionError } from "@/lib/outbox";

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

/** The page was made by an older build, whose actions the server no longer has. */
function isStalePage(err: unknown): boolean {
  return err instanceof Error && /Server Action unavailable|Failed to find Server Action/i.test(err.message);
}

/** What to tell the reader about a save that failed with `err`. */
export function saveFailedText(err: unknown): string {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return "You’re offline, so that wasn’t saved. Try again once you’re back online.";
  }
  if (isDatabaseUnavailable(err)) {
    return "MyReads can’t reach its database right now, so that wasn’t saved. Try again in a moment.";
  }
  if (isStalePage(err)) {
    return "MyReads was updated since this page opened, so that wasn’t saved. Reload the page and try again.";
  }
  if (isConnectionError(err)) {
    return "MyReads can’t be reached right now, so that wasn’t saved. Try again in a moment.";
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
      return { error: saveFailedText(err) } as S;
    }
  };
}

/**
 * For an action whose answer carries its own `error`, shown beside the
 * control: a failure comes back the same way, with the reason.
 */
export async function saved<T extends { error?: string }>(save: Promise<T>): Promise<T | { error: string }> {
  try {
    return await save;
  } catch (err) {
    return { error: saveFailedText(err) };
  }
}

// --- The save-failed notice (components/save-failed-notice.tsx) -----------

type Listener = () => void;
let current: { text: string; at: number } | null = null;
const listeners = new Set<Listener>();

/** Says, in the notice at the foot of the page, that a save failed. */
export function reportSaveFailure(err: unknown): void {
  current = { text: saveFailedText(err), at: Date.now() };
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

export function currentSaveFailure(): { text: string; at: number } | null {
  return current;
}

/**
 * For a save with nowhere of its own to say it failed (a button, a chip, a
 * switch): resolves to its answer, or to undefined after telling the reader
 * in the notice. It never rejects, so a transition around it doesn't end
 * on the error screen.
 */
export async function saving<T>(save: Promise<T>): Promise<T | undefined> {
  try {
    return await save;
  } catch (err) {
    reportSaveFailure(err);
    return undefined;
  }
}
