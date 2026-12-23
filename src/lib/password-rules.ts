import { COMMON_PASSWORDS } from "@/lib/common-passwords";
import { PASSWORD_MAX_BYTES, PASSWORD_MIN_LENGTH, passwordBytes } from "@/lib/password-length";

export { PASSWORD_MIN_LENGTH };

/**
 * What a new password must be, after NIST SP 800-63B-4 (section 3.1.1.2):
 * at least 15 characters when, as here, it is the only thing that proves
 * who you are (a passkey is another way in, not a second step), and not
 * one that is known to be common, leaked or easy to guess. NIST rules out
 * composition rules ("a digit and a symbol"), so there are none: a long
 * phrase of plain words is the best kind.
 *
 * Only for setting a password. Existing ones, set under the old 8-character
 * rule, keep working: sign-in never checks these.
 */

const common = new Set(COMMON_PASSWORDS);

/** Rows of keys and runs of letters and digits that make "abcdefghijklmnop"
 *  or "1234567890123456" look long without being hard to guess. */
const RUNS = [
  "abcdefghijklmnopqrstuvwxyz",
  "0123456789",
  "qwertyuiopasdfghjklzxcvbnm",
  "qwertzuiopasdfghjklyxcvbnm",
  "azertyuiopqsdfghjklmwxcvbn",
  "1qaz2wsx3edc4rfv5tgb6yhn7ujm8ik9ol0p",
];

/** Whether the whole of `text` walks along one of the runs above, forwards
 *  or backwards, wrapping round as often as it likes. */
function isRun(text: string): boolean {
  return RUNS.some((run) => {
    const loop = run.repeat(Math.ceil(text.length / run.length) + 1);
    const back = [...loop].reverse().join("");
    return loop.includes(text) || back.includes(text);
  });
}

/** Whether `text` is one shorter chunk said over and over ("readread…",
 *  "ab ab ab"), found from the longest border of its prefix function, so it
 *  takes time in step with the length. The backreference `^(.+?)\1+$` it
 *  replaces took time in step with the square of it: a long enough password
 *  held the server for minutes (security test, 2026-12-22). */
export function isRepeat(text: string): boolean {
  const n = text.length;
  if (n < 2) return false;
  const border = new Int32Array(n);
  for (let i = 1, k = 0; i < n; i++) {
    while (k > 0 && text[i] !== text[k]) k = border[k - 1];
    if (text[i] === text[k]) k++;
    border[i] = k;
  }
  const period = n - border[n - 1];
  return period < n && n % period === 0;
}

/** Fewer different characters than this and it's a pattern, not a phrase. */
const MIN_DISTINCT_CHARACTERS = 5;

/**
 * Why `password` can't be used, as a sentence for the form, or null when it
 * will do. `username` (when known) must not be in it either: it's the first
 * thing someone guessing would try.
 */
export function passwordProblem(password: string, username?: string | null): string | null {
  // First, so that nothing below ever sees a long string: the form and the
  // schemas cap it too, but this check must be safe on its own.
  if (password.length > PASSWORD_MAX_BYTES || passwordBytes(password) > PASSWORD_MAX_BYTES) {
    return "Password must be at most 72 characters (æ, ø and å count as two, emoji as four)";
  }
  if ([...password].length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters. A few words make a good one.`;
  }
  const plain = password.trim().toLowerCase();
  const squeezed = plain.replace(/[\s._-]+/g, "");
  if (common.has(plain) || common.has(squeezed)) {
    return "That password is on a list of common or leaked passwords. Pick another.";
  }
  if (new Set(squeezed).size < MIN_DISTINCT_CHARACTERS || isRepeat(squeezed) || isRun(squeezed)) {
    return "That password is a pattern that's easy to guess. Try a few words instead.";
  }
  const name = username?.trim().toLowerCase();
  if (name && name.length >= 3 && plain.includes(name)) {
    return "Your password can't contain your username.";
  }
  if (squeezed.includes("myreads")) {
    return "Your password can't contain the name MyReads.";
  }
  return null;
}
