import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";

/**
 * API keys: what a script or another app (Homepage, Home Assistant) sends
 * to /api/v1 to act for one account (docs/API.md). A key is "mr_" and 32
 * random bytes in base64url, sent as `Authorization: Bearer mr_…`.
 *
 * Only a SHA-256 of the key is kept (ApiKey.hash). A key is 256 random
 * bits, so a fast hash is enough: nobody can guess one from its hash, and
 * a lookup by hash costs one indexed read rather than a bcrypt per request.
 * The key itself is shown once, when it's made.
 */

export const API_KEY_PREFIX = "mr_";

/** How many keys one account can have. */
export const MAX_API_KEYS = 20;

/** The key's start the Account page shows ("mr_Xy4q"). */
const START_LENGTH = API_KEY_PREFIX.length + 4;

const KEY_SHAPE = /^mr_[A-Za-z0-9_-]{43}$/;

export function hashApiKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/** A new key, its start and its hash. Only the hash and start are kept. */
export function makeApiKey(): { key: string; start: string; hash: string } {
  const key = API_KEY_PREFIX + randomBytes(32).toString("base64url");
  return { key, start: key.slice(0, START_LENGTH), hash: hashApiKey(key) };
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
