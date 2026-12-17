/**
 * AUTH_SECRET encrypts every session cookie and signs the monthly email's
 * "Stop these emails" links. Anyone who knows it can make a cookie for any
 * account, so a value copied from .env.example or the docs, or one short
 * enough to guess, is the same as no password at all. The server refuses
 * to start with one (instrumentation.ts), and says how to make a real one.
 */

/** `openssl rand -base64 32` gives 44 characters; Auth.js asks for 32 or more. */
export const AUTH_SECRET_MIN_LENGTH = 32;

/** Values this project has ever printed where an operator might copy them:
 *  .env.example, the Dockerfile's build stage and CI. Compared after
 *  trimming and lower-casing. */
const KNOWN_VALUES = new Set([
  "generate-a-random-32-byte-base64-string",
  "build-time-dummy-secret",
  "ci-dummy-secret-not-used-at-build",
  "ci-secret-for-the-compose-check",
  "change-me-to-something-random",
]);

/** Words that mark a value as an example someone forgot to replace. */
const PLACEHOLDER_WORDS = /generate-a-random|change-?me|replace-?me|your-?secret|placeholder|example|dummy|not-used/i;

/** Fewer different characters than this and the value is a pattern, like
 *  "aaaa…" or "12121212…", not something random. A random 32-character
 *  base64 string has about 25. */
const MIN_DISTINCT_CHARACTERS = 10;

const HOW_TO_FIX =
  "Make a new one with `openssl rand -base64 32`, put it in .env as AUTH_SECRET, and start MyReads again. " +
  "Everyone will need to sign in once more.";

/**
 * What is wrong with `value` as AUTH_SECRET, as a sentence for the server's
 * log, or null when it will do.
 */
export function authSecretProblem(value: string | undefined): string | null {
  const secret = (value ?? "").trim();
  if (!secret) return `AUTH_SECRET is not set. ${HOW_TO_FIX}`;
  if (KNOWN_VALUES.has(secret.toLowerCase()) || PLACEHOLDER_WORDS.test(secret)) {
    return `AUTH_SECRET is still the example value, which anyone can read online and use to sign in as any reader. ${HOW_TO_FIX}`;
  }
  if (secret.length < AUTH_SECRET_MIN_LENGTH) {
    return `AUTH_SECRET is ${secret.length} characters long; it needs at least ${AUTH_SECRET_MIN_LENGTH} so it can't be guessed. ${HOW_TO_FIX}`;
  }
  if (new Set(secret).size < MIN_DISTINCT_CHARACTERS) {
    return `AUTH_SECRET is a simple pattern, not a random value, so it could be guessed. ${HOW_TO_FIX}`;
  }
  return null;
}

/**
 * The secret, for code that signs with it. Throws rather than signing with
 * an empty key, which would make every signature something anyone can work
 * out. The server never starts without one, so this only fires in a script
 * or a test that forgot to set it.
 */
export function requireAuthSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set");
  return secret;
}
