/**
 * Two things JavaScript text can hold that Postgres can't keep, and that
 * failed the whole save, with the error page:
 *
 *  - the NUL character (U+0000). Typing one is hard, but pasting one isn't
 *    (text copied out of some PDFs and e-book apps carries them), nor is
 *    importing a file that has one;
 *  - half an emoji: one of the two halves (surrogates) a character outside
 *    the basic plane is made of, left alone when text is cut to a length.
 *    Plain columns took it as "�", lists and JSON refused it.
 *
 * lib/prisma.ts takes both out of every value a write sends. A save in
 * hand-written SQL doesn't pass there, so the ones that write what a reader
 * typed (savePreferences, the tag rules) call `storable` themselves.
 *
 * Only what's written: a lookup by a name or id that holds one still finds
 * nothing, so "alice" and "alice\0" stay two names to the sign-in limits.
 */

/** With the `u` flag a whole pair is one character, so \p{Cs} only ever
 *  matches a half on its own. */
const UNSTORABLE = /[\0\p{Cs}]/u;
const EVERY_UNSTORABLE = /[\0\p{Cs}]/gu;

function holdsUnstorable(value: unknown): boolean {
  if (typeof value === "string") return UNSTORABLE.test(value);
  if (Array.isArray(value)) return value.some(holdsUnstorable);
  if (isPlainObject(value)) return Object.values(value).some(holdsUnstorable);
  return false;
}

/** Plain objects and arrays only: a Date, a Decimal, a Buffer or Prisma's
 *  null markers are passed on as they are. */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function strip(value: unknown): unknown {
  if (typeof value === "string") return value.replace(EVERY_UNSTORABLE, "");
  if (Array.isArray(value)) return value.map(strip);
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value)) out[key] = strip(v);
    return out;
  }
  return value;
}

/** `value` with NULs and half characters taken out of its strings, nested
 *  ones too; the same value, untouched, when it has none. */
export function storable<T>(value: T): T {
  return holdsUnstorable(value) ? (strip(value) as T) : value;
}

/** The parts of a write's arguments that are written. */
const WRITTEN = ["data", "create", "update"] as const;

/** A Prisma operation's arguments with what it writes made storable. */
export function storableWriteArgs<T>(args: T): T {
  if (!isPlainObject(args) || !WRITTEN.some((key) => key in args && holdsUnstorable(args[key]))) return args;
  const out: Record<string, unknown> = { ...args };
  for (const key of WRITTEN) if (key in out) out[key] = storable(out[key]);
  return out as T;
}
