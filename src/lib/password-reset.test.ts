import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  RESET_LINK_MINUTES,
  confirmEmail,
  confirmToken,
  confirmTokenOk,
  linkSite,
  readConfirmToken,
  resetEmail,
  resetToken,
  resetTokenOk,
  resetTokenUser,
} from "@/lib/password-reset";

const env = { ...process.env };
beforeEach(() => {
  process.env.AUTH_SECRET = "a-test-secret-that-is-long-enough-for-this";
  delete process.env.AUTH_URL;
  delete process.env.NEXTAUTH_URL;
});
afterEach(() => {
  process.env = { ...env };
});

const user = { id: "cmabc123", passwordHash: "$2b$12$somethinghashed", tokenVersion: 3, recoveryChangedAt: null };
const now = Date.UTC(2026, 11, 18, 20, 0);

describe("reset links", () => {
  it("work for an hour for the account as it was", () => {
    const token = resetToken(user, now);
    expect(resetTokenUser(token)).toBe(user.id);
    expect(resetTokenOk(user, token, now)).toBe(true);
    expect(resetTokenOk(user, token, now + (RESET_LINK_MINUTES - 1) * 60_000)).toBe(true);
    expect(resetTokenOk(user, token, now + RESET_LINK_MINUTES * 60_000 + 1000)).toBe(false);
  });

  it("stop working once the password or sessions change, so a link works once", () => {
    const token = resetToken(user, now);
    expect(resetTokenOk({ ...user, passwordHash: "$2b$12$another" }, token, now)).toBe(false);
    expect(resetTokenOk({ ...user, tokenVersion: 4 }, token, now)).toBe(false);
  });

  it("stop working once the address they went to is changed or removed", () => {
    const token = resetToken(user, now);
    expect(resetTokenOk({ ...user, recoveryChangedAt: new Date(now + 60_000) }, token, now + 120_000)).toBe(false);
  });

  it("can't be moved to another account or forged", () => {
    const token = resetToken(user, now);
    const [, expires, sig] = token.split(".");
    expect(resetTokenOk({ ...user, id: "cmother" }, `cmother.${expires}.${sig}`, now)).toBe(false);
    expect(resetTokenOk(user, `${user.id}.${Number(expires) + 9999}.${sig}`, now)).toBe(false);
    process.env.AUTH_SECRET = "another-secret-that-is-long-enough-for-it";
    expect(resetTokenOk(user, token, now)).toBe(false);
  });

  it("turns away anything not shaped like one", () => {
    for (const bad of [undefined, 42, "", "a.b", "a.b.c.d", "x".repeat(300), "id!.1.sig", "id.soon.sig"]) {
      expect(resetTokenUser(bad)).toBeNull();
    }
  });
});

describe("confirm links", () => {
  const claim = { userId: user.id, address: "dagny@example.org", site: "https://books.example.org" };
  const account = { tokenVersion: 3, recoveryChangedAt: null };

  it("carry the address and site, signed over the session version", () => {
    const token = confirmToken(claim, 3, now);
    expect(readConfirmToken(token, now)).toEqual(claim);
    expect(confirmTokenOk(token, account)).toBe(true);
    expect(confirmTokenOk(token, { ...account, tokenVersion: 4 })).toBe(false);
  });

  it("work only until the address changes: once, and never after it's removed", () => {
    const token = confirmToken(claim, 3, now);
    expect(confirmTokenOk(token, { ...account, recoveryChangedAt: new Date(now - 1) })).toBe(true);
    expect(confirmTokenOk(token, { ...account, recoveryChangedAt: new Date(now + 1) })).toBe(false);
  });

  it("from before links said when they were asked for count from their end", () => {
    const e = Math.floor(now / 1000) + 24 * 3600;
    const body = Buffer.from(JSON.stringify({ u: user.id, a: claim.address, s: claim.site, e })).toString("base64url");
    const sig = crypto
      .createHmac("sha256", process.env.AUTH_SECRET!)
      .update(`recovery-email:${body}:3`)
      .digest("base64url");
    const old = `${body}.${sig}`;
    expect(confirmTokenOk(old, { ...account, recoveryChangedAt: new Date(now - 1) })).toBe(true);
    expect(confirmTokenOk(old, { ...account, recoveryChangedAt: new Date(now + 1) })).toBe(false);
  });

  it("run out after a day", () => {
    const token = confirmToken(claim, 3, now);
    expect(readConfirmToken(token, now + 23 * 3600_000)).not.toBeNull();
    expect(readConfirmToken(token, now + 25 * 3600_000)).toBeNull();
  });

  it("can't have their address changed", () => {
    const token = confirmToken(claim, 3, now);
    const [, sig] = token.split(".");
    const body = Buffer.from(
      JSON.stringify({ u: user.id, a: "evil@example.com", s: claim.site, e: Math.floor(now / 1000) + 3600 }),
    ).toString("base64url");
    const forged = `${body}.${sig}`;
    expect(readConfirmToken(forged, now)).not.toBeNull();
    expect(confirmTokenOk(forged, account)).toBe(false);
  });

  it("refuse a claim that isn't an address or a site", () => {
    const make = (o: object) => `${Buffer.from(JSON.stringify(o)).toString("base64url")}.sig`;
    const e = Math.floor(now / 1000) + 3600;
    expect(readConfirmToken(make({ u: user.id, a: "not an address", s: claim.site, e }), now)).toBeNull();
    expect(readConfirmToken(make({ u: user.id, a: claim.address, s: "javascript:alert(1)", e }), now)).toBeNull();
    expect(readConfirmToken("%%%.sig", now)).toBeNull();
  });
});

describe("linkSite", () => {
  it("prefers AUTH_URL to the site the address was confirmed from", () => {
    expect(linkSite("https://books.example.org")).toBe("https://books.example.org");
    expect(linkSite(null)).toBeNull();
    process.env.AUTH_URL = "https://reads.example.net/api/auth";
    expect(linkSite("https://books.example.org")).toBe("https://reads.example.net");
  });
});

describe("the emails", () => {
  it("hold the link in both parts and escape what they show", () => {
    const link = "https://books.example.org/reset-password?token=a.1.b&x=<y>";
    const reset = resetEmail("dagny", link);
    expect(reset.subject).toBe("Choose a new MyReads password");
    expect(reset.text).toContain(link);
    expect(reset.html).toContain("https://books.example.org/reset-password?token=a.1.b&#38;x=&#60;y&#62;");
    expect(reset.html).not.toContain("<y>");
    const confirm = confirmEmail("dagny", link);
    expect(confirm.text).toContain("password resets of dagny");
  });
});
