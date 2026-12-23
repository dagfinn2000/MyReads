import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { CHALLENGE_MS, expectedSite, issueChallenge, takeChallenge } from "./passkeys";

/**
 * Passkey challenges are signed rather than kept (lib/passkeys.ts): each
 * works once, for what and whom it was given, until it runs out, and no
 * number of others asked for in the meantime can push it out.
 */

beforeAll(() => {
  process.env.AUTH_SECRET ??= "a test secret, long enough to be one for sure";
});

describe("passkey challenges", () => {
  it("are 57 bytes that a browser hands back as the same text", () => {
    const c = issueChallenge("sign-in");
    expect(c).toMatch(/^[A-Za-z0-9_-]{76}$/);
    expect(Buffer.from(c, "base64url").toString("base64url")).toBe(c);
    expect(issueChallenge("sign-in")).not.toBe(c);
  });

  it("work once, for the purpose and account they were given for", () => {
    const signIn = issueChallenge("sign-in");
    expect(takeChallenge(signIn, "register")).toBe(false);
    expect(takeChallenge(signIn, "sign-in", "someone")).toBe(false);
    expect(takeChallenge(signIn, "sign-in")).toBe(true);
    expect(takeChallenge(signIn, "sign-in")).toBe(false);

    const register = issueChallenge("register", "user-1");
    expect(takeChallenge(register, "register", "user-2")).toBe(false);
    expect(takeChallenge(register, "register")).toBe(false);
    expect(takeChallenge(register, "register", "user-1")).toBe(true);
  });

  it("run out after five minutes", () => {
    const now = Date.now();
    const c = issueChallenge("sign-in", null, now);
    expect(takeChallenge(c, "sign-in", null, now + CHALLENGE_MS)).toBe(false);
    const d = issueChallenge("sign-in", null, now);
    expect(takeChallenge(d, "sign-in", null, now + CHALLENGE_MS - 1)).toBe(true);
  });

  it("can't be made up, changed or spelled another way", () => {
    const c = issueChallenge("sign-in");
    const raw = Buffer.from(c, "base64url");
    // A later expiry, with the signature it had.
    const later = Buffer.from(raw);
    later.writeBigUInt64BE(later.readBigUInt64BE(16) + 3_600_000n, 16);
    expect(takeChallenge(later.toString("base64url"), "sign-in")).toBe(false);
    // Made for signing in, now saying it's for making a passkey.
    const other = Buffer.from(raw);
    other[24] = 1;
    expect(takeChallenge(other.toString("base64url"), "register")).toBe(false);
    for (const junk of ["", "x".repeat(76), c.slice(0, -1), `${c}A`, `${c}=`, crypto.randomUUID()]) {
      expect(takeChallenge(junk, "sign-in"), junk).toBe(false);
    }
    // The same bytes, with the last character's unused bits set.
    const last = c.at(-1)!;
    const sibling = `${c.slice(0, -1)}${"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"[("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_".indexOf(last) ^ 1)]}`;
    if (Buffer.from(sibling, "base64url").equals(raw)) expect(takeChallenge(sibling, "sign-in")).toBe(false);
    expect(takeChallenge(c, "sign-in")).toBe(true);
  });

  it("aren't pushed out by any number asked for in the meantime", () => {
    const readers = issueChallenge("sign-in");
    for (let i = 0; i < 5000; i++) issueChallenge("sign-in");
    expect(takeChallenge(readers, "sign-in")).toBe(true);
  });

  it("are signed with the server's secret: another server's don't work here", () => {
    const c = issueChallenge("sign-in");
    const secret = process.env.AUTH_SECRET;
    process.env.AUTH_SECRET = `${secret}, but another`;
    try {
      expect(takeChallenge(c, "sign-in")).toBe(false);
    } finally {
      process.env.AUTH_SECRET = secret;
    }
    expect(takeChallenge(c, "sign-in")).toBe(true);
  });
});

describe("expectedSite", () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });
  const h = (init: Record<string, string>) => new Headers(init);

  it("takes AUTH_URL when it's set, whatever the request says", () => {
    process.env.AUTH_URL = "https://books.example.org/";
    expect(expectedSite(h({ host: "evil.example", "x-forwarded-host": "evil.example" }))?.origin).toBe(
      "https://books.example.org",
    );
  });

  it("believes X-Forwarded-Host and -Proto only with a proxy in front", () => {
    delete process.env.AUTH_URL;
    delete process.env.NEXTAUTH_URL;
    const asked = h({ host: "books.example.org:3000", "x-forwarded-host": "evil.example", "x-forwarded-proto": "https" });
    process.env.TRUSTED_PROXY_HOPS = "1";
    expect(expectedSite(asked)).toEqual({ origin: "https://evil.example", rpId: "evil.example" });
    process.env.TRUSTED_PROXY_HOPS = "0";
    expect(expectedSite(asked)).toEqual({ origin: "http://books.example.org:3000", rpId: "books.example.org" });
  });
});
