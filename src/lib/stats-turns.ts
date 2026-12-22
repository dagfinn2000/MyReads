import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Turns for the work that reads a reader's whole library and then counts
 * it on the server's one thread: Stats, Year in review (a friend's too),
 * Now reading's year card, the stats API and the monthly email. A load of
 * a 10,000-book library takes about a second of that thread, and ten at
 * once from one reader held every other reader's pages for 17 s and took
 * every database connection there was.
 *
 * So each library is counted one load at a time, and STATS_AT_ONCE
 * libraries on the whole server; the rest wait their turn, each library
 * with at most one load in the queue, so one reader's burst waits behind
 * itself rather than in front of everyone. A page that counts what it
 * loaded holds the turn for the whole page (stats/page.tsx, YearReview),
 * since the counting is most of the cost; the load inside it then runs in
 * the turn it is already in. A server is one Node process
 * (docs/SECURITY-MODEL.md), so this is all in memory.
 */

/** Libraries counted at once on the whole server. */
export const STATS_AT_ONCE = 2;

type State = { running: number; queue: (() => void)[]; byLibrary: Map<string, Promise<void>> };
const shared = globalThis as unknown as { statsTurns?: State };
const state: State = (shared.statsTurns ??= { running: 0, queue: [], byLibrary: new Map() });

/** Set inside a turn: work there runs at once, as part of it. Waiting
 *  again, for the same library or for a slot, would wait on itself. */
const inTurn = new AsyncLocalStorage<true>();

function takeSlot(): Promise<void> {
  if (state.running < STATS_AT_ONCE) {
    state.running++;
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    state.queue.push(() => resolve());
  });
}

function giveSlot() {
  const next = state.queue.shift();
  if (next) next();
  else state.running--;
}

/**
 * Runs `work` in its turn: after every earlier load of the same library
 * (`library`, the owner's id), and while fewer than STATS_AT_ONCE others
 * run. Inside a turn already, `work` just runs. The turn ends a moment
 * after `work` does.
 */
export async function inStatsTurn<T>(library: string, work: () => Promise<T>): Promise<T> {
  if (inTurn.getStore()) return work();
  const before = state.byLibrary.get(library) ?? Promise.resolve();
  let finished!: () => void;
  const mine = new Promise<void>((resolve) => (finished = resolve));
  const chain = before.then(() => mine);
  state.byLibrary.set(library, chain);
  try {
    await before;
    await takeSlot();
    try {
      return await inTurn.run(true, work);
    } finally {
      setImmediate(giveSlot);
    }
  } finally {
    setImmediate(() => {
      finished();
      if (state.byLibrary.get(library) === chain) state.byLibrary.delete(library);
    });
  }
}

/** How many loads run and wait just now, for tests. */
export function statsTurnsNow(): { running: number; waiting: number; libraries: number } {
  return { running: state.running, waiting: state.queue.length, libraries: state.byLibrary.size };
}
