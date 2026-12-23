import { useEffect, useState } from "react";

/**
 * Where MyReads stands since something failed to reach it:
 * - "asking": not known yet.
 * - "down": it still doesn't answer.
 * - "back": it didn't, and now it does.
 * - "answers": it answered the first time it was asked, so it was away for
 *   a moment at most, or was never the problem.
 */
export type ServerState = "asking" | "down" | "back" | "answers";

/** How long between asks, and how long one may take. */
const ASK_EVERY_MS = 5_000;
const PATIENCE_MS = 4_000;

/** Whether the server and its database answer (/api/health). */
async function serverAnswers(): Promise<boolean> {
  try {
    const res = await fetch("/api/health", { cache: "no-store", signal: AbortSignal.timeout(PATIENCE_MS) });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Asks whether MyReads answers, now and every few seconds until it does,
 * telling `onState` each time that changes. Returns a stop.
 */
export function watchServer(
  onState: (state: ServerState) => void,
  answers: () => Promise<boolean> = serverAnswers,
): () => void {
  let stopped = false;
  let down = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const ask = async () => {
    const ok = await answers();
    if (stopped) return;
    if (ok) return onState(down ? "back" : "answers");
    if (!down) onState("down");
    down = true;
    timer = setTimeout(() => void ask(), ASK_EVERY_MS);
  };
  void ask();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

/**
 * For words on screen that say MyReads can't be reached, so they don't go
 * on saying it once it can. `failure` is what failed (a new one asks
 * afresh), or null while nothing did.
 */
export function useServerBack(failure: object | null): ServerState {
  const [known, setKnown] = useState<{ failure: object; state: ServerState } | null>(null);
  useEffect(() => {
    if (!failure) return;
    return watchServer((state) => setKnown({ failure, state }));
  }, [failure]);
  return known !== null && known.failure === failure ? known.state : "asking";
}
