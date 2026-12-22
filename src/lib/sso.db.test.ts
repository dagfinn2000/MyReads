import bcrypt from "bcryptjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import type { SsoConfig } from "@/lib/sso-rules";

/**
 * Single sign-on against a real database: who a sign-in becomes
 * (lib/sso.ts), linking and unlinking on the Account page
 * (lib/actions/sso.ts), and how an account with no password proves it's
 * its owner (lib/password-check.ts).
 */

let session: { user: { id: string }; provenAt?: number } | null = null;
vi.mock("@/auth", () => ({
  auth: async () => session,
  signOut: async () => undefined,
  unstable_update: async () => undefined,
}));
const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ origin: "https://books.example.org" }),
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
    has: (name: string) => jar.has(name),
    delete: (name: string) => jar.delete(name),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const { resolveSsoSignIn, issuerKey } = await import("@/lib/sso");
const { startSsoLink, unlinkSso } = await import("@/lib/actions/sso");
const { confirmOwner, SIGN_IN_AGAIN } = await import("@/lib/password-check");
const { changePassword, deleteAccount } = await import("@/lib/actions/account");
const { LINK_COOKIE, linkFlowIn, linkProofParts, linkProofUser } = await import("@/lib/sso-rules");
const { loginLimiter, registerLimiter } = await import("@/lib/rate-limit");

const ISSUER = "https://auth.example.org/application/o/myreads/";
const config: SsoConfig = { issuer: ISSUER, clientId: "c", clientSecret: "s", name: "Authentik", newAccounts: true };
const env = { ...process.env };
const PASSWORD = "correct horse battery";
const passwordHash = bcrypt.hashSync(PASSWORD, 4);

let stamp: string;
let userId: string;
let username: string;
const made: string[] = [];

beforeEach(async () => {
  process.env.AUTH_SECRET = "a-test-secret-that-is-long-enough-for-this";
  process.env.OIDC_ISSUER = ISSUER;
  process.env.OIDC_CLIENT_ID = "c";
  process.env.OIDC_CLIENT_SECRET = "s";
  process.env.OIDC_NAME = "Authentik";
  stamp = `${Date.now()}${Math.round(Math.random() * 1e6)}`;
  username = `local${stamp}`;
  const user = await prisma.user.create({ data: { username, passwordHash } });
  userId = user.id;
  made.push(userId);
  session = { user: { id: userId }, provenAt: Math.floor(Date.now() / 1000) - 3600 };
  jar.clear();
  loginLimiter.clear(`login:u:${username}`);
});

afterEach(async () => {
  process.env = { ...env };
  await prisma.user.deleteMany({ where: { id: { in: made.splice(0) } } });
});

const profile = (name: string) => ({ sub: `sub-${name}`, preferred_username: name, email: `${name}@example.org` });

describe("resolveSsoSignIn", () => {
  it("makes an account with no password for someone new, linked to them", async () => {
    const name = `new${stamp}`;
    const out = await resolveSsoSignIn({ config, subject: `sub-${name}`, profile: profile(name) });
    expect(out).toMatchObject({ ok: true, created: true, linked: false, user: { username: name } });
    if (!out.ok) return;
    made.push(out.user.id);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: out.user.id }, include: { ssoIdentities: true } });
    expect(user.passwordHash).toBe("");
    expect(user.ssoIdentities).toMatchObject([
      { issuer: issuerKey(ISSUER), subject: `sub-${name}`, label: `${name}@example.org` },
    ]);

    // Next time, the same account, by the provider's id (not the name).
    const again = await resolveSsoSignIn({
      config,
      subject: `sub-${name}`,
      profile: { sub: `sub-${name}`, preferred_username: "renamed", email: "new@example.org" },
    });
    expect(again).toMatchObject({ ok: true, created: false, user: { id: out.user.id, username: name } });
    const identity = await prisma.ssoIdentity.findFirstOrThrow({ where: { userId: out.user.id } });
    expect(identity.label).toBe("new@example.org");
    expect(identity.lastUsedAt).not.toBeNull();
  });

  it("never signs in to an account just because the name matches", async () => {
    const out = await resolveSsoSignIn({ config, subject: `sub-other${stamp}`, profile: profile(username) });
    expect(out).toEqual({ ok: false, code: "name-taken" });
    expect(await prisma.ssoIdentity.count({ where: { userId } })).toBe(0);
  });

  it("makes no account with OIDC_NEW_ACCOUNTS off, or without a usable name", async () => {
    const name = `new${stamp}`;
    expect(
      await resolveSsoSignIn({ config: { ...config, newAccounts: false }, subject: "x", profile: profile(name) }),
    ).toEqual({ ok: false, code: "not-linked" });
    expect(await resolveSsoSignIn({ config, subject: "x", profile: { sub: "x", preferred_username: "李" } })).toEqual({
      ok: false,
      code: "no-name",
    });
    expect(await prisma.user.count({ where: { username: name } })).toBe(0);
  });

  it("makes at most ten new accounts an hour from one address", async () => {
    const ip = `198.51.100.${Math.floor(Math.random() * 250)}`;
    const outs = [];
    for (let i = 0; i < 12; i++) {
      const name = `n${i}${stamp}`;
      const out = await resolveSsoSignIn({ config, subject: `sub-${name}`, profile: profile(name), ip });
      if (out.ok) made.push(out.user.id);
      outs.push(out);
    }
    expect(outs.filter((o) => o.ok)).toHaveLength(10);
    expect(outs.slice(10)).toEqual([
      { ok: false, code: "too-many" },
      { ok: false, code: "too-many" },
    ]);
    // Someone who has an account already still signs in.
    const first = outs[0];
    expect(
      await resolveSsoSignIn({ config, subject: `sub-n0${stamp}`, profile: profile(`n0${stamp}`), ip }),
    ).toMatchObject({ ok: true, created: false, user: { id: first.ok ? first.user.id : "" } });
    registerLimiter.clear(`register:${ip}`);
  });

  it("links an identity to the account a link names, once", async () => {
    const out = await resolveSsoSignIn({ config, subject: `sub-a${stamp}`, profile: profile("a"), linkUserId: userId });
    expect(out).toMatchObject({ ok: true, linked: true, created: false, user: { id: userId } });
    // A second identity at the same provider for the same account: no.
    expect(
      await resolveSsoSignIn({ config, subject: `sub-b${stamp}`, profile: profile("b"), linkUserId: userId }),
    ).toEqual({ ok: false, code: "already-linked" });
    // Signing in with the first now finds this account, with no link.
    expect(await resolveSsoSignIn({ config, subject: `sub-a${stamp}`, profile: profile("a") })).toMatchObject({
      ok: true,
      user: { id: userId },
    });
  });

  it("won't move an identity from one account to another", async () => {
    const other = await prisma.user.create({ data: { username: `other${stamp}`, passwordHash } });
    made.push(other.id);
    await resolveSsoSignIn({ config, subject: `sub-a${stamp}`, profile: profile("a"), linkUserId: other.id });
    expect(
      await resolveSsoSignIn({ config, subject: `sub-a${stamp}`, profile: profile("a"), linkUserId: userId }),
    ).toEqual({ ok: false, code: "linked-elsewhere" });
  });

  it("treats the issuer the same with or without a trailing slash", async () => {
    await resolveSsoSignIn({ config, subject: `sub-a${stamp}`, profile: profile("a"), linkUserId: userId });
    const out = await resolveSsoSignIn({
      config: { ...config, issuer: ISSUER.replace(/\/$/, "") },
      subject: `sub-a${stamp}`,
      profile: profile("a"),
    });
    expect(out).toMatchObject({ ok: true, user: { id: userId } });
  });
});

describe("linking on the Account page", () => {
  it("asks for the password, then leaves a proof for this account", async () => {
    expect(await startSsoLink("")).toEqual({ error: "Enter your password first." });
    expect(await startSsoLink("wrong password here")).toEqual({ error: "Current password is incorrect" });
    expect(jar.has(LINK_COOKIE)).toBe(false);
    const started = await startSsoLink(PASSWORD);
    expect(started).toEqual({ ok: true, redirectTo: expect.stringMatching(/^\/account\?linked=[A-Za-z0-9_-]{22}#single-sign-on$/) });
    expect(linkProofUser(jar.get(LINK_COOKIE))).toBe(userId);
    // The proof is for the sign-in that comes back to that address only.
    expect(linkProofParts(jar.get(LINK_COOKIE))?.flow).toBe(linkFlowIn("redirectTo" in started ? started.redirectTo : ""));
  });

  it("isn't offered without single sign-on, or twice", async () => {
    delete process.env.OIDC_ISSUER;
    expect(await startSsoLink(PASSWORD)).toEqual({ error: "Single sign-on isn't set up on this server." });
    process.env.OIDC_ISSUER = ISSUER;
    await resolveSsoSignIn({ config, subject: `sub-a${stamp}`, profile: profile("a"), linkUserId: userId });
    expect(await startSsoLink(PASSWORD)).toEqual({ error: "This account is already linked to Authentik." });
  });

  it("unlinks an account with a password, but not one that would be locked out", async () => {
    await resolveSsoSignIn({ config, subject: `sub-a${stamp}`, profile: profile("a"), linkUserId: userId });
    // With the password, as linking asks for.
    expect(await unlinkSso("")).toEqual({ error: "Enter your password first." });
    expect(await prisma.ssoIdentity.count({ where: { userId } })).toBe(1);
    expect(await unlinkSso(PASSWORD)).toEqual({});
    expect(await prisma.ssoIdentity.count({ where: { userId } })).toBe(0);

    await resolveSsoSignIn({ config, subject: `sub-a${stamp}`, profile: profile("a"), linkUserId: userId });
    await prisma.user.update({ where: { id: userId }, data: { passwordHash: "" } });
    expect((await unlinkSso(PASSWORD)).error).toMatch(/no password yet/);
    expect(await prisma.ssoIdentity.count({ where: { userId } })).toBe(1);
  });
});

describe("an account with no password", () => {
  beforeEach(async () => {
    await prisma.user.update({ where: { id: userId }, data: { passwordHash: "" } });
  });

  it("proves it's the owner by a sign-in in the last ten minutes", async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(await confirmOwner(user, "anything", "missing")).toEqual({ error: SIGN_IN_AGAIN });
    session!.provenAt = Math.floor(Date.now() / 1000) - 60;
    expect(await confirmOwner(user, null, "missing")).toEqual({ ok: true });
  });

  it("sets a first password with no current one, only after a recent sign-in", async () => {
    const form = new FormData();
    form.set("newPassword", "quiet autumn shelves of paper");
    expect(await changePassword({}, form)).toEqual({ error: SIGN_IN_AGAIN });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).passwordHash).toBe("");

    session!.provenAt = Math.floor(Date.now() / 1000) - 60;
    await changePassword({}, form);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(await bcrypt.compare("quiet autumn shelves of paper", user.passwordHash)).toBe(true);
    expect(user.tokenVersion).toBe(1);
  });

  it("still keeps a first password to the rules", async () => {
    session!.provenAt = Math.floor(Date.now() / 1000) - 60;
    const form = new FormData();
    form.set("newPassword", "short");
    expect((await changePassword({}, form)).error).toMatch(/at least 15/);
  });

  it("deletes the account only after a recent sign-in", async () => {
    const form = new FormData();
    expect(await deleteAccount({}, form)).toEqual({ error: SIGN_IN_AGAIN });
    expect(await prisma.user.count({ where: { id: userId } })).toBe(1);
    session!.provenAt = Math.floor(Date.now() / 1000) - 60;
    await deleteAccount({}, form);
    expect(await prisma.user.count({ where: { id: userId } })).toBe(0);
  });

  it("an account with a password still has to type it, however recent the sign-in", async () => {
    await prisma.user.update({ where: { id: userId }, data: { passwordHash } });
    session!.provenAt = Math.floor(Date.now() / 1000);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(await confirmOwner(user, "", "Enter it")).toEqual({ error: "Enter it" });
    expect(await confirmOwner(user, PASSWORD, "Enter it")).toEqual({ ok: true });
  });
});
