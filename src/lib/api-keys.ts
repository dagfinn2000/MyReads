import { randomBytes, scrypt } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";

/**
 * API keys: what a script or another app (Homepage, Home Assistant) sends
 * to /api/v1 to act for one account (docs/API.md). A key is "mr_" and 32
 * random bytes in base64url, sent as `Authorization: Bearer mr_…`.
 *
 * Only a hash of the key is kept (ApiKey.hash), and the key itself is
 * shown once, when it's made. A key is 256 random bits, which no hash
 * could be searched for, so the hash is a light scrypt with one salt for
 * the whole server: about 8 ms on the thread pool, where a bcrypt for
 * every request would cost a quarter of a second, and the same key always
 * gives the same hash, so a request finds its key by one indexed read.
 */

export const API_KEY_PREFIX = "mr_";

/** How many keys one account can have. */
export const MAX_API_KEYS = 20;

/** The key's start the Account page shows ("mr_Xy4q"). */
const START_LENGTH = API_KEY_PREFIX.length + 4;

const KEY_SHAPE = /^mr_[A-Za-z0-9_-]{43}$/;

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: string,
  length: number,
  options: { N: number; r: number; p: number },
) => Promise<Buffer>;

/** The stored form of a key, as hex. */
export async function hashApiKey(key: string): Promise<string> {
  const hash = await scryptAsync(key, "myreads-api-key", 32, { N: 4096, r: 8, p: 1 });
  return hash.toString("hex");
}

/** A new key, its start and its hash. Only the hash and start are kept. */
export async function makeApiKey(): Promise<{ key: string; start: string; hash: string }> {
  const key = API_KEY_PREFIX + randomBytes(32).toString("base64url");
  return { key, start: key.slice(0, START_LENGTH), hash: await hashApiKey(key) };
}

/** Whether a string could be one of our keys at all, before any lookup. */
export function looksLikeApiKey(key: string): boolean {
  return KEY_SHAPE.test(key);
}

/**
 * The key in an `Authorization: Bearer …` header, or null without one. The
 * scheme's case doesn't matter (RFC 9110); anything after the key does.
 */
export function bearerKey(headers: Headers): string | null {
  const value = headers.get("authorization");
  if (!value) return null;
  const match = /^bearer +(\S+)\s*$/i.exec(value.trim());
  return match ? match[1] : null;
}

export const apiKeyNameSchema = z
  .string()
  .trim()
  .min(1, "Give the key a name")
  .max(60, "Keep the name under 60 characters");

/**
 * When to write a key's "last used" again: at most every few minutes, so a
 * dashboard asking every ten seconds doesn't write to the database every
 * ten seconds. The Account page shows the day, so this is plenty.
 */
export const LAST_USED_EVERY_MS = 5 * 60_000;

const globalForKeys = globalThis as unknown as { apiKeyTouched?: Map<string, number> };
const touched = (globalForKeys.apiKeyTouched ??= new Map<string, number>());

/**
 * Whether this use of a key should be written as its last use: the first
 * since the server started, or the first in LAST_USED_EVERY_MS. The map
 * holds one number per key used, and a server has few keys.
 */
export function shouldTouch(keyId: string, lastUsedAt: Date | null, now = Date.now()): boolean {
  const last = Math.max(touched.get(keyId) ?? 0, lastUsedAt?.getTime() ?? 0);
  if (now - last < LAST_USED_EVERY_MS) return false;
  touched.set(keyId, now);
  return true;
}
