import { describe, expect, it } from "vitest";
import { COMMON_PASSWORDS } from "@/lib/common-passwords";
import { PASSWORD_MIN_LENGTH, isRepeat, passwordProblem } from "@/lib/password-rules";

/**
 * New passwords after NIST SP 800-63B-4: 15 characters at least, none from
 * a list of common or leaked ones, no easy patterns, and not the username,
 * but no rules about digits or symbols.
 */
describe("passwordProblem", () => {
  it("asks for 15 characters, counted as letters rather than bytes", () => {
    expect(PASSWORD_MIN_LENGTH).toBe(15);
    expect(passwordProblem("fourteen chars")).toMatch(/at least 15 characters/);
    expect(passwordProblem("fifteen chars!!")).toBeNull();
    expect(passwordProblem("blåbær på brød")).toMatch(/at least 15/); // 14 letters, 18 bytes
    expect(passwordProblem("blåbær på brødet")).toBeNull();
  });

  it("refuses common and leaked passwords, whatever their case or spacing", () => {
    expect(passwordProblem("passwordpassword")).toMatch(/common or leaked/);
    expect(passwordProblem("Correct Horse Battery Staple")).toMatch(/common or leaked/);
    expect(passwordProblem("correct-horse-battery-staple")).toMatch(/common or leaked/);
    expect(passwordProblem("  iloveyouforever ")).toMatch(/common or leaked/);
  });

  it("keeps a list that is all long enough to matter, lower-cased and unique", () => {
    expect(COMMON_PASSWORDS.length).toBeGreaterThan(300);
    for (const p of COMMON_PASSWORDS) {
      expect([...p].length, p).toBeGreaterThanOrEqual(15);
      expect(p, p).toBe(p.toLowerCase());
    }
    expect(new Set(COMMON_PASSWORDS).size).toBe(COMMON_PASSWORDS.length);
  });

  it("refuses repeats, runs along the alphabet or keyboard, and too few letters", () => {
    // Some of these are on the list too; either answer refuses them.
    for (const p of [
      "aaaaaaaaaaaaaaaa",
      "zzzzzzzzzzzzzzzzzzz",
      "abcabcabcabcabcabc",
      "readreadreadreadread",
      "abcdefghijklmnop",
      "ponmlkjihgfedcba",
      "1234567890123456",
      "9876543210987654",
      "qwertyuiopasdfgh",
      "1qaz2wsx3edc4rfv5t",
      "121212121212121",
      "ab ab ab ab ab ab ab",
    ]) {
      expect(passwordProblem(p), p).toMatch(/pattern|common/);
    }
    expect(passwordProblem("zzzzzzzzzzzzzzzzzzz")).toMatch(/pattern/);
    expect(passwordProblem("readreadreadreadread")).toMatch(/pattern/);
  });

  it("refuses the username and the app's name inside it", () => {
    expect(passwordProblem("dagny reads a great deal", "Dagny")).toMatch(/username/);
    expect(passwordProblem("my lovely myreads shelf")).toMatch(/MyReads/);
    expect(passwordProblem("my-reads is where I read")).toMatch(/MyReads/);
    // Too short a name to mean anything.
    expect(passwordProblem("a fox in the snow at dusk", "ox")).toBeNull();
  });

  it("takes a phrase of plain words, with no digits or symbols needed", () => {
    expect(passwordProblem("tea with lemon on rainy sundays")).toBeNull();
    expect(passwordProblem("fjordhestensomvarbrun")).toBeNull();
    expect(passwordProblem("📚 shelves of winter books")).toBeNull();
  });

  it("answers a long password at once, before any pattern check", () => {
    // Five or more different letters and no repeat: the shape that made the
    // old backreference pattern backtrack. 500,000 of them took 32 s.
    for (const long of ["a".repeat(499_996) + "bcde", "lantern dusk ".repeat(70_000)]) {
      const start = performance.now();
      expect(passwordProblem(long)).toMatch(/at most 72/);
      expect(performance.now() - start).toBeLessThan(100);
    }
    expect(passwordProblem("ø".repeat(37))).toMatch(/at most 72/);
    expect(passwordProblem("quiet harbour lantern dusk 77")).toBeNull();
  });
});

describe("isRepeat", () => {
  it("agrees with the backreference pattern it replaced", () => {
    const old = (s: string) => /^(.+?)\1+$/.test(s);
    let seed = 7;
    const next = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31);
    for (let i = 0; i < 5000; i++) {
      const alphabet = "abc".slice(0, 1 + (next() % 3));
      const chunk = Array.from({ length: 1 + (next() % 5) }, () => alphabet[next() % alphabet.length]).join("");
      let text = chunk.repeat(1 + (next() % 5));
      if (next() % 3 === 0) text += alphabet[next() % alphabet.length];
      expect(isRepeat(text), text).toBe(old(text));
    }
    expect(isRepeat("")).toBe(false);
    expect(isRepeat("a")).toBe(false);
    expect(isRepeat("abab")).toBe(true);
    expect(isRepeat("abaab")).toBe(false);
  });

  it("takes time in step with the length", () => {
    const start = performance.now();
    expect(isRepeat("a".repeat(999_996) + "bcde")).toBe(false);
    expect(isRepeat("abcde".repeat(200_000))).toBe(true);
    expect(performance.now() - start).toBeLessThan(200);
  });
});
