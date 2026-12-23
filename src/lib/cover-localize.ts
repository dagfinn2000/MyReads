import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { deleteCachedCover, downloadCover, type CoverDownload } from "@/lib/covers";

/**
 * If the book was saved with a remote cover URL, pull it into the local
 * cache and point the row at the cached copy. Best-effort: on failure the
 * remote URL stays and the UI still works.
 *
 * Runs via `after()` — the download can take seconds on a slow image host,
 * and the save response shouldn't wait for it. The page renders the remote
 * URL until the cached copy lands; every book page after that gets the
 * local file.
 *
 * Downloads take turns: AT_ONCE for the whole server, PER_READER for one
 * reader's books, the rest waiting in order. A cover address is anything a
 * reader types, so it may be a server of their own that answers a byte at
 * a time; twenty books added at once used to hold twenty connections at
 * once, each for its full 15 seconds and again for the retry. Now one
 * reader's covers hold at most PER_READER, and a host that took too long
 * isn't asked again for SLOW_FOR_MS.
 *
 * One delayed retry, for Open Library's covers only: they redirect to
 * archive.org, which extracts them from zip archives on demand, so a cold
 * request can take 10s+ or fail outright while the very next one is
 * instant. It waits outside the turns.
 *
 * Shared by the book form actions, the shelf scan, Tidy up and the
 * catalogue fill. It lives here rather than in a "use server" file, where
 * every export becomes an action anyone can call.
 */
export function localizeCoverAfterResponse(
  bookId: string,
  coverUrl: string | null,
  ownerId: string,
) {
  if (!coverUrl || !/^https?:\/\//.test(coverUrl)) return;
  after(() => localizeCover(bookId, coverUrl, ownerId));
}

/** Downloads at once, for the whole server and for one reader. */
export const AT_ONCE = 4;
export const PER_READER = 2;
/** Covers one reader may have waiting. Past it a book keeps the other
 *  site's address, which still shows (an import of thousands of books
 *  with covers waits for the first ones, not for all). */
export const WAITING_PER_READER = 500;
/** How long a host that took too long is left alone. */
export const SLOW_FOR_MS = 10 * 60_000;
/** Hosts remembered as slow at most: the names are a reader's to choose. */
const SLOW_HOSTS_KEPT = 1000;
const RETRY_AFTER_MS = 10_000;

/** Open Library's cover host, whose downloads get their one retry. */
const RETRIED_HOST = "covers.openlibrary.org";

interface Turns {
  running: number;
  runningFor: Map<string, number>;
  waiting: { ownerId: string; start: () => void }[];
  waitingFor: Map<string, number>;
  slowUntil: Map<string, number>;
}
// On globalThis, as the rate limits are: the server's routes and actions
// may each be built with their own copy of this module, and the turns are
// the whole server's.
const shared = globalThis as unknown as { coverTurns?: Turns };
const turns: Turns = (shared.coverTurns ??= {
  running: 0,
  runningFor: new Map(),
  waiting: [],
  waitingFor: new Map(),
  slowUntil: new Map(),
});
const { runningFor, waiting, waitingFor, slowUntil } = turns;

function add(counts: Map<string, number>, key: string, by: number) {
  const n = (counts.get(key) ?? 0) + by;
  if (n > 0) counts.set(key, n);
  else counts.delete(key);
}

/** Starts the first waiting downloads that have room, in order. */
function startWaiting() {
  for (let i = 0; i < waiting.length && turns.running < AT_ONCE; ) {
    const next = waiting[i];
    if ((runningFor.get(next.ownerId) ?? 0) >= PER_READER) {
      i++;
      continue;
    }
    waiting.splice(i, 1);
    add(waitingFor, next.ownerId, -1);
    turns.running++;
    add(runningFor, next.ownerId, 1);
    next.start();
  }
}

/** `work` in one of the download turns; null when too many are waiting. */
async function inTurn<T>(ownerId: string, work: () => Promise<T>): Promise<T | null> {
  if ((waitingFor.get(ownerId) ?? 0) >= WAITING_PER_READER) return null;
  await new Promise<void>((start) => {
    waiting.push({ ownerId, start });
    add(waitingFor, ownerId, 1);
    startWaiting();
  });
  try {
    return await work();
  } finally {
    turns.running--;
    add(runningFor, ownerId, -1);
    startWaiting();
  }
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function isSlow(host: string, now = Date.now()): boolean {
  const until = slowUntil.get(host);
  if (until === undefined) return false;
  if (until > now) return true;
  slowUntil.delete(host);
  return false;
}

function markSlow(host: string) {
  slowUntil.delete(host);
  if (slowUntil.size >= SLOW_HOSTS_KEPT) slowUntil.delete(slowUntil.keys().next().value!);
  slowUntil.set(host, Date.now() + SLOW_FOR_MS);
}

/** localizeCoverAfterResponse's work, run after the response. */
export async function localizeCover(bookId: string, coverUrl: string, ownerId: string): Promise<void> {
  const host = hostOf(coverUrl);
  if (!host || isSlow(host)) return;
  const download = async (): Promise<CoverDownload> => {
    // Asked again when the turn comes: the host may have been found slow
    // by a download ahead in the line (twenty books from one host, say).
    if (isSlow(host)) return { url: null, timedOut: false };
    const got = await downloadCover(coverUrl, bookId);
    // Before the turn is given up, so the next in line already knows.
    if (got.timedOut && host !== RETRIED_HOST) markSlow(host);
    return got;
  };

  let got = await inTurn(ownerId, download);
  if (got && !got.url && host === RETRIED_HOST) {
    await new Promise((r) => setTimeout(r, RETRY_AFTER_MS));
    got = await inTurn(ownerId, download);
  }
  const localUrl = got?.url;
  if (!localUrl) return;

  // Only if the book still has the cover this download was for. A save
  // in the meantime may have picked another one, and this older
  // download finishing late must not overwrite it.
  const { count } = await prisma.book.updateMany({
    where: { id: bookId, coverUrl },
    data: { coverUrl: localUrl },
  });
  if (count === 0) await deleteCachedCover(localUrl);
}

/** How many downloads are running and waiting now, for the tests. */
export function coverDownloadsNow() {
  return { running: turns.running, waiting: waiting.length, slowHosts: slowUntil.size };
}

/** Forgets the slow hosts, for the tests. */
export function forgetSlowHosts() {
  slowUntil.clear();
}
