/**
 * What one restore may cost the server. A backup is read whole, and
 * reading it takes the one thread every reader shares, so each limit here
 * is about a file written to hold the server up rather than about real
 * libraries, which fit far inside all of them. See docs/BACKUP-FORMAT.md.
 */

/** Books in one backup. A library that size is about 90 MB of
 *  `library.json`, more than LIBRARY_JSON_MAX_BYTES lets in anyway. */
export const MAX_BACKUP_BOOKS = 50_000;

/** `library.json`, unzipped, or a plain-JSON backup. A typical book is
 *  about 2 KB, so this holds some 30,000 of them. */
export const LIBRARY_JSON_MAX_BYTES = 64 * 1024 * 1024;

/**
 * Brackets, braces, commas and colons in `library.json`, counted before
 * it is read. What reading JSON costs follows how many values it holds,
 * not its size: 30 MB of `{},{},...` took 640 MB of memory and 6 s, and
 * twice that would stop a server with 512 MB. A typical book has about
 * 170 (most of them its reading log), so 64 MB of real books comes to
 * some 6 million, while 8 million empty objects cost about 260 MB.
 */
export const LIBRARY_JSON_MAX_TOKENS = 8_000_000;

/** Files in a backup zip: library.json, one cover per book and the photo
 *  behind the pages, with room to spare. */
export const ZIP_MAX_ENTRIES = MAX_BACKUP_BOOKS + 100;

/**
 * True when JSON text holds more values than LIBRARY_JSON_MAX_TOKENS,
 * counted by the characters that open or separate one. Ones inside
 * strings count too, which only ever makes the count larger.
 */
export function tooManyJsonValues(bytes: Uint8Array, max = LIBRARY_JSON_MAX_TOKENS): boolean {
  let count = 0;
  for (let i = 0; i < bytes.length; i++) {
    const c = bytes[i];
    // { [ , :
    if (c === 0x7b || c === 0x5b || c === 0x2c || c === 0x3a) {
      if (++count > max) return true;
    }
  }
  return false;
}

/**
 * At most how many files a zip holds: its central directory headers
 * ("PK\x01\x02"), counted anywhere in it. JSZip reads every one it finds,
 * whatever the zip's own count says, and keeps an object for each. A
 * cover's bytes can hold the same four bytes by chance, which only makes
 * the count larger.
 */
export function zipEntriesAtMost(bytes: Uint8Array, stopAfter = ZIP_MAX_ENTRIES + 1): number {
  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const header = Buffer.from([0x50, 0x4b, 0x01, 0x02]);
  let count = 0;
  let at = buf.indexOf(header);
  while (at !== -1 && count < stopAfter) {
    count++;
    at = buf.indexOf(header, at + 4);
  }
  return count;
}

/**
 * True when a value parsed from JSON stays within `nodes` objects, arrays
 * and values and `chars` characters of strings and keys. Walks no further
 * than the limit, so a huge value costs no more than a small one.
 */
export function withinBudget(value: unknown, nodes = 20_000, chars = 1_000_000): boolean {
  const stack: unknown[] = [value];
  let seen = 0;
  let text = 0;
  while (stack.length > 0) {
    const v = stack.pop();
    if (++seen > nodes) return false;
    if (typeof v === "string") {
      text += v.length;
    } else if (Array.isArray(v)) {
      if (seen + v.length > nodes) return false;
      for (const item of v) stack.push(item);
    } else if (v && typeof v === "object") {
      const keys = Object.keys(v);
      if (seen + keys.length > nodes) return false;
      for (const key of keys) {
        text += key.length;
        stack.push((v as Record<string, unknown>)[key]);
      }
    }
    if (text > chars) return false;
  }
  return true;
}

/** A list cut to its first `max` entries before anything walks it, for a
 *  list inside a backup (zod's `.max()` looks at every entry first). */
export const firstOf =
  (max: number) =>
  (value: unknown): unknown =>
    Array.isArray(value) && value.length > max ? value.slice(0, max) : value;

/**
 * A pause for a long loop to call on every turn: once `ms` of work has
 * passed since the last, it lets the server answer everyone else before
 * going on. Without one, checking a backup's books held every other
 * request for as long as the whole list took.
 */
export function breather(ms = 20): () => Promise<void> {
  let since = performance.now();
  return async () => {
    if (performance.now() - since < ms) return;
    await new Promise<void>((resolve) => setImmediate(resolve));
    since = performance.now();
  };
}

// One restore per account at a time, and one big one (the Restore button,
// which may bring 200 MB and covers) on the whole server. A server is one
// Node process (docs/SECURITY-MODEL.md), so a Set is all it takes. Two at
// once for one account each looked for duplicates before the other wrote,
// so both added every book; two big ones at once can need more memory than
// a small server has.
const shared = globalThis as unknown as {
  restoringAccounts?: Set<string>;
  bigRestore?: { busy: boolean };
};
const restoringAccounts = (shared.restoringAccounts ??= new Set<string>());
const bigRestore = (shared.bigRestore ??= { busy: false });

export type RestoreTurn = { release: () => void };

/**
 * A turn to restore into this account, or why there is none: `"account"`
 * while one of its own restores or imports runs, `"server"` while another
 * account's big restore does. Call `release` when done, in a `finally`.
 */
export function takeRestoreTurn(
  userId: string,
  { big }: { big: boolean },
): RestoreTurn | "account" | "server" {
  if (restoringAccounts.has(userId)) return "account";
  if (big && bigRestore.busy) return "server";
  restoringAccounts.add(userId);
  if (big) bigRestore.busy = true;
  let released = false;
  return {
    release: () => {
      if (released) return;
      released = true;
      restoringAccounts.delete(userId);
      if (big) bigRestore.busy = false;
    },
  };
}

/** What a reader is told when there's no turn. */
export function busyMessage(why: "account" | "server"): string {
  return why === "account"
    ? "A restore or import is already running for this account. Wait for it to finish, then try again."
    : "The server is restoring another backup. Try again in a minute.";
}
