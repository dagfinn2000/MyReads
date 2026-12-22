import { readBodyCapped } from "@/lib/capped-read";
import { checkUrlAllowed, guardedDispatcher, type GuardedInit } from "@/lib/net-guard";

/** Redirect hops to follow. Open Library covers redirect to archive.org,
 *  and an edition looked up by ISBN redirects to its own record, so some
 *  redirection is required; an unbounded chain is not. */
const MAX_REDIRECTS = 3;

export const USER_AGENT = "myreads/1.0 (self-hosted personal library)";

export interface GuardedFetchOptions {
  method?: "GET" | "HEAD";
  headers?: Record<string, string>;
  /** For the whole fetch: every redirect, and reading the body after. */
  timeoutMs?: number;
}

/**
 * Fetches `url` from another server, the way every fetch the server makes
 * on its own goes: redirects followed one hop at a time, each destination
 * checked against the network guard (lib/net-guard.ts), and the connection
 * made only to an address the guard allows, whatever DNS says between the
 * check and the connection. `redirect: "follow"` would let a public address
 * bounce the request to 169.254.169.254 or a host on the reader's own
 * network, so checking only the first address is not enough.
 *
 * Null when the guard refuses an address or there are too many redirects.
 * Throws when the other server can't be reached or takes longer than
 * `timeoutMs` (a TimeoutError). The body is the caller's to read or cancel.
 */
export async function guardedFetch(
  url: string | URL,
  { method = "GET", headers = {}, timeoutMs = 15_000 }: GuardedFetchOptions = {},
): Promise<Response | null> {
  // One deadline for the whole fetch: a server that redirects to itself
  // three times, or sends its body a byte a second, gets no more time.
  const signal = AbortSignal.timeout(timeoutMs);
  let target = String(url);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const allowed = await checkUrlAllowed(target);
    if (!allowed.ok) return null;

    const init: GuardedInit = {
      method,
      redirect: "manual",
      signal,
      headers: { "User-Agent": USER_AGENT, ...headers },
      dispatcher: guardedDispatcher(),
    };
    const res = await fetch(target, init);

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      await res.body?.cancel().catch(() => {});
      if (!location) return null;
      target = new URL(location, target).toString();
      continue;
    }
    return res;
  }
  return null; // too many redirects
}

/** The most a catalogue's answer may be. A search for ten books is tens of
 *  kilobytes, a work with a long description a few hundred; past this it
 *  isn't a catalogue answering. Counted after unzipping, so a small
 *  compressed answer that unpacks to gigabytes stops here too. */
export const MAX_ANSWER_BYTES = 2 * 1024 * 1024;

/**
 * A catalogue's JSON answer, fetched through guardedFetch and read with a
 * ceiling of `maxBytes`. Null when the catalogue answered with an error
 * status (a 404 for an ISBN it doesn't know). Throws when it can't be
 * reached, sends a redirect the guard refuses, answers with more than
 * `maxBytes` or with something that isn't JSON: callers treat all of
 * those as the catalogue being down.
 */
export async function fetchCatalogueJson(
  url: string | URL,
  { maxBytes = MAX_ANSWER_BYTES, ...options }: GuardedFetchOptions & { maxBytes?: number } = {},
): Promise<unknown> {
  const res = await guardedFetch(url, { timeoutMs: 10_000, ...options });
  if (!res) throw new Error("the catalogue's answer came from an address the server won't fetch");
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    return null;
  }
  const body = await readBodyCapped(res, maxBytes);
  if (!body) throw new Error("the catalogue's answer was too big");
  return JSON.parse(body.toString("utf8")) as unknown;
}

/** The first `n` items of what should be a list; [] for anything else. A
 *  catalogue's answer is only its word: one asked for ten books may send a
 *  hundred thousand, or something that isn't a list at all. */
export function firstOf<T>(list: unknown, n: number): T[] {
  return Array.isArray(list) ? (list.slice(0, n) as T[]) : [];
}
