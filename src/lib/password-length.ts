/** The shortest new password allowed (lib/password-rules.ts has why). On
 *  its own so the forms can say it without bringing the list of common
 *  passwords to the browser. */
export const PASSWORD_MIN_LENGTH = 15;

/** bcrypt reads only a password's first 72 bytes and ignores the rest. */
export const PASSWORD_MAX_BYTES = 72;

/** A password's length as bcrypt counts it: UTF-8 bytes, so "æ", "ø" and
 *  "å" take two and most emoji four. */
export function passwordBytes(password: string): number {
  return new TextEncoder().encode(password).length;
}
