import { describe, expect, it } from "vitest";
import { COMMON_PASSWORDS } from "@/lib/common-passwords";
import { PASSWORD_MIN_LENGTH, passwordProblem } from "@/lib/password-rules";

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
});
