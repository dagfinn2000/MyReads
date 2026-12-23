import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import bcrypt from "bcryptjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";

/**
 * Signing in and staying signed in (src/auth.ts), against a real database:
 * the password check, its throttle, and session revocation. A session is a
 * JWT with no row behind it, so what ends one early is the account's
 * tokenVersion moving on (a password change, "Sign out everywhere else" or
 * a deleted account must each stop old cookies, and nothing a cookie holder
 * can send may move a cookie along by itself), or Sign out listing its id
 * (lib/session-ids.ts). Every session also ends 30 days after sign-in.
 *
 * Auth.js itself is stood in for: what's under test is the config MyReads
 * hands it (its authorize and jwt callbacks), driven the way Auth.js
 * drives them. "The browser" here is one token, as the jwt callback last
 * returned it.
 */

type Token = Record<string, unknown>;
interface Provider {
  id: string;
  authorize: (credentials: unknown, request: Request) => Promise<unknown>;
}
interface Config {
  providers: Provider[];
  logger: { error: (error: Error) => void };
  events: { signOut: (message: { token: Token | null }) => Promise<void> };
  callbacks: {
    jwt: (args: {
      token: Token;
      user?: unknown;
      account?: { provider: string } | null;
      trigger?: string;
      session?: unknown;
    }) => Promise<Token | null>;
    session: (args: { session: { user?: { id?: string } }; token: Token }) => unknown;
    authorized: (args: { auth: unknown; request: { nextUrl: URL } }) => boolean;
  };
}

const state = vi.hoisted(() => ({
  config: null as unknown as Config,
  /** The signed-in browser's token; null once it's signed out. */
  token: null as Token | null,
  signOuts: [] as unknown[],
  /** Settles once the config auth.ts sets up for a request is in hand. */
  ready: null as unknown as Promise<void>,
}));

vi.mock("next-auth", () => {
  class CredentialsSignin extends Error {
    code = "credentials";
  }
  return {
    CredentialsSignin,
    // auth.ts sets up for each request (its session cookie's name,
    // lib/session-cookie.ts); a page's auth() asks with no request.
    default: (config: Config | ((req: undefined) => Promise<Config>)) => {
      state.ready = Promise.resolve(typeof config === "function" ? config(undefined) : config).then((c) => {
        state.config = c;
      });
      return {
        handlers: {},
        signIn: async () => undefined,
        auth: async () => (state.token ? { user: { id: state.token.id } } : null),
        // What Auth.js does on sign out with JWT sessions: hands the
        // cookie's token to the signOut event, then clears the cookie.
        signOut: async (opts: unknown) => {
          state.signOuts.push(opts);
          await state.config.events.signOut({ token: state.token });
          state.token = null;
        },
        // What Auth.js does with a session update: runs the jwt callback
        // with trigger "update" and keeps whatever it returns.
        unstable_update: async (data: unknown) => {
          if (!state.token) return;
          state.token = await state.config.callbacks.jwt({ token: state.token, trigger: "update", session: data });
        },
      };
    },
  };
});
vi.mock("next-auth/providers/credentials", () => ({
  default: (opts: Record<string, unknown>) => ({ id: "credentials", ...opts }),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

await import("@/auth");
await state.ready;
const { authConfig } = await import("@/auth.config");
const { loginLimiter } = await import("@/lib/rate-limit");
const { limitAddress } = await import("@/lib/ip-address");
const { forgetEndedSignOuts } = await import("@/lib/session-ids");
const { SESSION_LIMIT_SECONDS } = await import("@/lib/session-limit");
const { changePassword, deleteAccount } = await import("@/lib/actions/account");
const { signOutEverywhereElse } = await import("@/lib/actions/passkeys");
const { keepSessionProof } = await import("@/lib/session-keep");

const PASSWORD = "correct horse battery";
const passwordHash = bcrypt.hashSync(PASSWORD, 4);

let userId: string;
let username: string;
let otherId: string;
let ip: string;

const provider = (id: string) => state.config.providers.find((p) => p.id === id)!;
const jwt = (args: Parameters<Config["callbacks"]["jwt"]>[0]) => state.config.callbacks.jwt(args);

/** Signs in with a password from `ip`, as the login form does. */
function signInWith(name: string, password: string, from = ip) {
  return provider("credentials").authorize(
    { username: name, password },
    new Request("http://localhost/api/auth/callback/credentials", { headers: { "x-forwarded-for": from } }),
  );
}

/** A browser signed in as `id`: the token Auth.js mints at sign-in. */
async function sessionFor(id: string): Promise<Token> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id } });
  const token = await jwt({ token: {}, user: { id: user.id, tokenVersion: user.tokenVersion } });
  return token!;
}

/** A later request from that browser: the token still good, or null. */
const stillSignedIn = async (token: Token) => (await jwt({ token: { ...token } })) !== null;

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
};

// Session proofs are signed with AUTH_SECRET; CI's database job sets none.
const savedSecret = process.env.AUTH_SECRET;

beforeEach(async () => {
  delete process.env.TRUSTED_PROXY_HOPS;
  process.env.AUTH_SECRET = "auth-db-test-secret";
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const [a, b] = await Promise.all([
    prisma.user.create({ data: { username: `auth-${stamp}`, passwordHash } }),
    prisma.user.create({ data: { username: `auth-other-${stamp}`, passwordHash } }),
  ]);
  userId = a.id;
  username = a.username;
  otherId = b.id;
  // Each test signs in from its own address, so the per-address throttle
  // of one test never reaches another.
  ip = `203.0.113.${Math.floor(Math.random() * 250)}-${stamp}`;
  state.token = null;
  state.signOuts = [];
});

afterEach(async () => {
  if (savedSecret === undefined) delete process.env.AUTH_SECRET;
  else process.env.AUTH_SECRET = savedSecret;
  loginLimiter.clear(`login:u:${username}`);
  await prisma.user.deleteMany({ where: { id: { in: [userId, otherId] } } });
});

describe("signing in with a password", () => {
  it("lets the account in with its password, whatever case or spaces the name is typed with", async () => {
    expect(await signInWith(username, PASSWORD)).toEqual({ id: userId, name: username, tokenVersion: 0 });
    expect(await signInWith(`  ${username.toUpperCase()} `, PASSWORD)).toMatchObject({ id: userId });
  });

  it("gives the same answer for a wrong password and an unknown name", async () => {
    expect(await signInWith(username, "not the password")).toBeNull();
    expect(await signInWith(`nobody-${Date.now()}`, PASSWORD)).toBeNull();
    expect(await signInWith("", PASSWORD)).toBeNull();
    expect(await signInWith(username, "")).toBeNull();
    expect(await provider("credentials").authorize(null, new Request("http://localhost"))).toBeNull();
  });

  it("stops trying a name after ten wrong passwords, even from new addresses and with the right one", async () => {
    for (let i = 0; i < 10; i++) {
      expect(await signInWith(username, `guess ${i}`, `198.51.100.${i}`)).toBeNull();
    }
    await expect(signInWith(username, PASSWORD, "198.51.100.77")).rejects.toMatchObject({ code: "rate-limited" });
    // The other account isn't held up by it.
    const other = await prisma.user.findUniqueOrThrow({ where: { id: otherId } });
    expect(await signInWith(other.username, PASSWORD, "198.51.100.78")).toMatchObject({ id: otherId });
  });

  it("counts ten of a burst of wrong passwords sent at once, and turns the rest away unchecked", async () => {
    const tries = await Promise.allSettled(
      Array.from({ length: 20 }, (_, i) => signInWith(username, `guess ${i}`, `198.51.100.${100 + i}`)),
    );
    const checked = tries.filter((t) => t.status === "fulfilled");
    expect(checked).toHaveLength(10);
    expect(checked.every((t) => t.value === null)).toBe(true);
    expect(
      tries.filter((t) => t.status === "rejected").every((t) => (t.reason as { code?: string }).code === "rate-limited"),
    ).toBe(true);
    expect(loginLimiter.usage(`login:u:${username}`).count).toBe(10);
  });

  it("takes back the try when the password is right", async () => {
    expect(await signInWith(username, "a typo")).toBeNull();
    expect(await signInWith(username, PASSWORD)).toMatchObject({ id: userId });
    expect(loginLimiter.usage(`login:u:${username}`).count).toBe(0);
    expect(loginLimiter.usage(`login:ip:${limitAddress(ip)}`).count).toBe(0);
  });

  it("stops an address after ten wrong guesses across any names", async () => {
    for (let i = 0; i < 10; i++) expect(await signInWith(`${username}-${i}`, PASSWORD)).toBeNull();
    await expect(signInWith(username, PASSWORD)).rejects.toMatchObject({ code: "rate-limited" });
    // Nor can that address get round it with a passkey.
    await expect(
      provider("passkey").authorize({ response: "{}" }, new Request("http://localhost", { headers: { "x-forwarded-for": ip } })),
    ).rejects.toMatchObject({ code: "rate-limited" });
  });

  it("counts the addresses of one IPv6 network as one", async () => {
    const network = `2001:db8:${Math.floor(Math.random() * 65536).toString(16)}:${Math.floor(Math.random() * 65536).toString(16)}`;
    for (let i = 0; i < 10; i++) expect(await signInWith(`${username}-${i}`, PASSWORD, `${network}::${i + 1}`)).toBeNull();
    await expect(signInWith(username, PASSWORD, `${network}:1:2:3:4`)).rejects.toMatchObject({ code: "rate-limited" });
  });

  it("keeps counting guesses at other names when the address signs in to its own account", async () => {
    // Two typos of their own, forgiven; eight guesses at others, not.
    for (let i = 0; i < 8; i++) expect(await signInWith(`${username}-${i}`, PASSWORD)).toBeNull();
    expect(await signInWith(username, "a typo")).toBeNull();
    expect(await signInWith(username, PASSWORD)).toMatchObject({ id: userId });
    expect(await signInWith(username, "a typo")).toBeNull();
    expect(await signInWith(username, PASSWORD)).toMatchObject({ id: userId });
    for (let i = 8; i < 10; i++) expect(await signInWith(`${username}-${i}`, PASSWORD)).toBeNull();
    await expect(signInWith(username, PASSWORD)).rejects.toMatchObject({ code: "rate-limited" });
  });

  it("forgets earlier mistakes once the right password is given", async () => {
    for (let i = 0; i < 9; i++) await signInWith(username, `guess ${i}`, `192.0.2.${i}`);
    expect(await signInWith(username, PASSWORD)).toMatchObject({ id: userId });
    for (let i = 0; i < 9; i++) await signInWith(username, `again ${i}`, `192.0.2.${i}`);
    expect(await signInWith(username, PASSWORD)).toMatchObject({ id: userId });
  });

  it("turns sign-ins away as busy, without checking them, while too many passwords wait their turn", async () => {
    const work = await import("@/lib/password-work");
    // Hold the turns the server has with checks that won't finish yet.
    let release!: () => void;
    const held = new Promise<boolean>((resolve) => (release = () => resolve(false)));
    const waiting = Array.from({ length: work.RUNNING_MAX + work.WAITING_MAX }, () => work.passwordWork(() => held));
    await expect(signInWith(username, PASSWORD)).rejects.toMatchObject({ code: "busy" });
    // Not a wrong password: nothing counted against the name or address.
    expect(loginLimiter.usage(`login:u:${username}`).count).toBe(0);
    release();
    await Promise.all(waiting);
    expect(await signInWith(username, PASSWORD)).toMatchObject({ id: userId });
  });

  it("turns away a name or password longer than any account's without checking it", async () => {
    expect(await signInWith("x".repeat(65), PASSWORD)).toBeNull();
    expect(await signInWith(username, "x".repeat(1001))).toBeNull();
    expect(loginLimiter.usage(`login:u:${"x".repeat(65)}`).count).toBe(0);
  });

  it("counts a failed passkey against the address", async () => {
    const passkey = (response: unknown) =>
      provider("passkey").authorize({ response }, new Request("http://localhost", { headers: { "x-forwarded-for": ip } }));
    for (let i = 0; i < 10; i++) expect(await passkey("not a passkey answer")).toBeNull();
    await expect(signInWith(username, PASSWORD)).rejects.toMatchObject({ code: "rate-limited" });
  });
});

describe("staying signed in", () => {
  it("puts the account and its token version in the cookie, and reads it back on later requests", async () => {
    const token = await sessionFor(userId);
    expect(token).toMatchObject({ id: userId, tokenVersion: 0 });
    expect(await stillSignedIn(token)).toBe(true);
    const session = state.config.callbacks.session({ session: { user: {} }, token }) as { user: { id: string } };
    expect(session.user.id).toBe(userId);
  });

  it("gives each sign-in an id and a sign-in time of its own", async () => {
    const [a, b] = [await sessionFor(userId), await sessionFor(userId)];
    expect(a.sid).toEqual(expect.any(String));
    expect(a.sid).not.toBe(b.sid);
    expect(Math.abs((a.signedInAt as number) - Date.now() / 1000)).toBeLessThan(5);
  });

  it("counts a password or passkey as proven now, and a single sign-on as fresh as the provider's own sign-in", async () => {
    const now = Math.floor(Date.now() / 1000);
    const byPassword = await jwt({ token: {}, user: { id: userId, tokenVersion: 0 }, account: { provider: "credentials" } });
    expect(byPassword?.provenAt).toBe(byPassword?.signedInAt);

    // A provider still signed in from yesterday signed in again without
    // asking anything: that's not a fresh sign-in.
    const staleSso = await jwt({
      token: {},
      user: { id: userId, tokenVersion: 0, provenAt: now - 86_400 },
      account: { provider: "oidc" },
    });
    expect(staleSso?.provenAt).toBe(now - 86_400);
    // One that doesn't say when isn't fresh either.
    const unsaid = await jwt({ token: {}, user: { id: userId, tokenVersion: 0, provenAt: null }, account: { provider: "oidc" } });
    expect(unsaid?.provenAt).toBeUndefined();

    const session = state.config.callbacks.session({ session: { user: {} }, token: staleSso! }) as { provenAt?: number };
    expect(session.provenAt).toBe(now - 86_400);
  });

  it("sends a cookie from before sessions had ids to sign in once more", async () => {
    // It could neither be signed out of nor told apart from a copy.
    expect(await stillSignedIn({ id: userId })).toBe(false);
    expect(await stillSignedIn({ id: userId, tokenVersion: 0 })).toBe(false);
    const token = await sessionFor(userId);
    expect(await stillSignedIn({ ...token, sid: undefined })).toBe(false);
    expect(await stillSignedIn({ ...token, signedInAt: undefined })).toBe(false);
  });

  it("ends a session 30 days after sign-in, however often it was renewed", async () => {
    const token = await sessionFor(userId);
    const daysAgo = (days: number) => ({ ...token, signedInAt: Math.floor(Date.now() / 1000) - days * 86_400 });
    expect(await stillSignedIn(daysAgo(29))).toBe(true);
    expect(await stillSignedIn(daysAgo(31))).toBe(false);
    expect(await stillSignedIn({ ...token, signedInAt: (token.signedInAt as number) - SESSION_LIMIT_SECONDS })).toBe(false);
    // Nor one that claims to have signed in tomorrow.
    expect(await stillSignedIn(daysAgo(-1))).toBe(false);
    // The proxy turns it away too, without the database.
    const lean = authConfig.callbacks.jwt as unknown as (args: { token: Token }) => Token | null;
    expect(lean({ token: daysAgo(29) })).not.toBeNull();
    expect(lean({ token: daysAgo(31) })).toBeNull();
    expect(lean({ token: { id: userId } })).toBeNull();
  });

  it("ends a session whose account was deleted, or that names no account", async () => {
    const token = await sessionFor(userId);
    await prisma.user.delete({ where: { id: userId } });
    expect(await stillSignedIn(token)).toBe(false);
    expect(await stillSignedIn({})).toBe(false);
    expect(await stillSignedIn({ id: 42 })).toBe(false);
  });

  it("ends every older session once the account's version moves on", async () => {
    const token = await sessionFor(userId);
    await prisma.user.update({ where: { id: userId }, data: { tokenVersion: { increment: 1 } } });
    expect(await stillSignedIn(token)).toBe(false);
    expect(await stillSignedIn(await sessionFor(userId))).toBe(true);
  });

  it("won't let a cookie move itself onto the new version", async () => {
    const token = await sessionFor(userId);
    await prisma.user.update({ where: { id: userId }, data: { tokenVersion: 1 } });
    const update = (session: unknown) => jwt({ token: { ...token }, trigger: "update", session });

    // A cookie holder can ask Auth.js for an update with anything in it.
    expect(await update({ tokenVersion: 1 })).toBeNull();
    expect(await update({ keepSession: "1" })).toBeNull();
    expect(await update({ keepSession: `${userId}.1.${Date.now() + 60_000}.forged` })).toBeNull();
    // A real proof, but for another account, or one that has run out.
    expect(await update({ keepSession: keepSessionProof(otherId, 1) })).toBeNull();
    expect(await update({ keepSession: keepSessionProof(userId, 1, Date.now() - 61_000) })).toBeNull();
    // Only the server's own proof for this account moves it.
    expect(await update({ keepSession: keepSessionProof(userId, 1) })).toMatchObject({ id: userId, tokenVersion: 1 });
  });
});

describe("the security log", () => {
  /** The security lines written while `fn` runs, as records. */
  async function logged(fn: () => Promise<unknown>) {
    const lines: string[] = [];
    const keep = (line: unknown) => {
      if (typeof line === "string" && line.includes('"kind":"security"')) lines.push(line);
    };
    const log = vi.spyOn(console, "log").mockImplementation(keep);
    const warn = vi.spyOn(console, "warn").mockImplementation(keep);
    try {
      await fn().catch(() => undefined);
    } finally {
      log.mockRestore();
      warn.mockRestore();
    }
    return lines.map((l) => JSON.parse(l) as Record<string, string>);
  }

  it("records failed sign-ins with the name, address and time, then the lock", async () => {
    const records = await logged(async () => {
      for (let i = 0; i < 11; i++) await signInWith(username, "wrong").catch(() => null);
    });
    expect(records).toHaveLength(11);
    expect(records[0]).toMatchObject({ event: "sign-in-failed", username, ip, method: "password", reason: "wrong password" });
    expect(Date.parse(records[0].time)).toBeGreaterThan(Date.now() - 60_000);
    expect(records[10]).toMatchObject({ event: "sign-in-locked", username, ip });
    expect(JSON.stringify(records)).not.toContain("wrong\"");
  });

  it("records a sign-in, a password change and a sign-out by account", async () => {
    const records = await logged(async () => {
      await signInWith(username, PASSWORD);
      state.token = await sessionFor(userId);
      await changePassword({}, form({ currentPassword: PASSWORD, newPassword: "a brand new password" }));
    });
    expect(records.map((r) => r.event)).toEqual(["sign-in", "password-changed", "account-secured", "sign-out"]);
    expect(records[2].removed).toBe("nothing else");
    for (const r of records) expect(r.userId).toBe(userId);
    expect(JSON.stringify(records)).not.toMatch(/a brand new password|correct horse/);
  });

  it("leaves Auth.js's stack trace for a failed sign-in out, but not other errors", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    class CredentialsSignin extends Error {
      type = "CredentialsSignin";
    }
    state.config.logger.error(new CredentialsSignin("CredentialsSignin"));
    expect(error).not.toHaveBeenCalled();
    state.config.logger.error(new Error("database went away"));
    expect(error).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });
});

describe("signing out", () => {
  it("ends the session on the server too, so a copy of its cookie stops working", async () => {
    state.token = await sessionFor(userId);
    const copy = { ...state.token };
    const otherBrowser = await sessionFor(userId);
    expect(await stillSignedIn(copy)).toBe(true);

    const { signOut } = await import("@/auth");
    await signOut({ redirectTo: "/login" });

    expect(state.token).toBeNull();
    expect(await stillSignedIn(copy)).toBe(false);
    // Signing out in one browser leaves the reader's others signed in.
    expect(await stillSignedIn(otherBrowser)).toBe(true);
    const row = await prisma.signedOutSession.findUniqueOrThrow({ where: { id: copy.sid as string } });
    expect(row.userId).toBe(userId);
    expect(row.expiresAt.getTime()).toBe(((copy.signedInAt as number) + SESSION_LIMIT_SECONDS) * 1000);
  });

  it("signs out without complaint when there's nothing to record", async () => {
    const { signOut } = await import("@/auth");
    for (const token of [null, { id: userId }, { ...(await sessionFor(userId)), id: "no-such-account" }]) {
      state.token = token;
      await expect(signOut({ redirectTo: "/login" })).resolves.toBeUndefined();
    }
  });

  it("forgets a signed-out session once it would have ended anyway", async () => {
    const ended = { ...(await sessionFor(userId)), signedInAt: Math.floor(Date.now() / 1000) - SESSION_LIMIT_SECONDS - 60 };
    const recent = await sessionFor(userId);
    const { signOut } = await import("@/auth");
    for (const token of [ended, recent]) {
      state.token = token;
      await signOut({ redirectTo: "/login" });
    }
    expect(await forgetEndedSignOuts(new Date())).toBeGreaterThanOrEqual(1);
    const left = await prisma.signedOutSession.findMany({ where: { userId }, select: { id: true } });
    expect(left.map((r) => r.id)).toEqual([recent.sid]);
    // Still refused: a listed id is the only thing that stops a copy.
    expect(await stillSignedIn(recent)).toBe(false);
  });
});

/** Everything a borrowed session could set up that outlives it, and a
 *  passkey (lib/secure-account.ts). */
async function plantEverything(owner: string, tag = "") {
  await prisma.pushDevice.create({ data: { userId: owner, endpoint: `https://push.example/${owner}${tag}`, p256dh: "x", auth: "x", label: "x" } });
  await prisma.calendarFeed.upsert({
    where: { userId: owner },
    create: { userId: owner, start: "cal_x", hash: `cal-${owner}${tag}` },
    update: {},
  });
  await prisma.apiKey.create({ data: { userId: owner, name: "Homepage", start: "mr_x", hash: `key-${owner}${tag}` } });
  await prisma.invite.create({ data: { id: `inv-${owner}${tag}`, userId: owner, expiresAt: new Date(Date.now() + 86_400_000) } });
  await prisma.passkey.create({
    data: { id: `pk-${owner}${tag}`, userId: owner, publicKey: Buffer.from("x"), algorithm: -7, name: "Phone" },
  });
  await prisma.user.update({
    where: { id: owner },
    data: { preferences: { monthlyEmail: true, emailAddress: "someone@example.org", timeZone: "UTC" } },
  });
}

async function planted(owner: string) {
  const [pushDevices, calendarLinks, apiKeys, invites, passkeys, user] = await Promise.all([
    prisma.pushDevice.count({ where: { userId: owner } }),
    prisma.calendarFeed.count({ where: { userId: owner } }),
    prisma.apiKey.count({ where: { userId: owner } }),
    prisma.invite.count({ where: { userId: owner } }),
    prisma.passkey.count({ where: { userId: owner } }),
    prisma.user.findUniqueOrThrow({ where: { id: owner }, select: { preferences: true } }),
  ]);
  const prefs = user.preferences as { monthlyEmail?: boolean; emailAddress?: string; timeZone?: string };
  return {
    pushDevices,
    calendarLinks,
    apiKeys,
    invites,
    passkeys,
    monthlyEmail: prefs.monthlyEmail === true || !!prefs.emailAddress,
    // The rest of the preferences stay.
    timeZone: prefs.timeZone,
  };
}

const EVERYTHING = { pushDevices: 1, calendarLinks: 1, apiKeys: 1, invites: 1, passkeys: 1, monthlyEmail: true, timeZone: "UTC" };
const NOTHING = { pushDevices: 0, calendarLinks: 0, apiKeys: 0, invites: 0, passkeys: 0, monthlyEmail: false, timeZone: "UTC" };

describe("changing the password", () => {
  it("needs the current password, and changes nothing without it", async () => {
    state.token = await sessionFor(userId);
    const result = await changePassword({}, form({ currentPassword: "wrong", newPassword: "a brand new password" }));
    expect(result).toEqual({ error: "Current password is incorrect" });
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.passwordHash).toBe(passwordHash);
    expect(user.tokenVersion).toBe(0);
    expect(state.signOuts).toEqual([]);
  });

  it("refuses a new password that's too short", async () => {
    state.token = await sessionFor(userId);
    const result = await changePassword({}, form({ currentPassword: PASSWORD, newPassword: "short" }));
    expect(result.error).toMatch(/at least 15/i);
  });

  it("refuses a common new password, and one with the username in it", async () => {
    state.token = await sessionFor(userId);
    const change = (newPassword: string) => changePassword({}, form({ currentPassword: PASSWORD, newPassword }));
    expect((await change("passwordpassword")).error).toMatch(/common or leaked/);
    expect((await change(`all about ${username} and books`)).error).toMatch(/username/);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.passwordHash).toBe(passwordHash);
  });

  it("signs in with the new password only, and signs out every session, this one too", async () => {
    const elsewhere = await sessionFor(userId);
    state.token = await sessionFor(userId);
    await changePassword({}, form({ currentPassword: PASSWORD, newPassword: "a brand new password" }));

    expect(state.signOuts).toEqual([{ redirectTo: "/login?changed=1" }]);
    expect(await stillSignedIn(elsewhere)).toBe(false);
    expect(await signInWith(username, PASSWORD)).toBeNull();
    expect(await signInWith(username, "a brand new password")).toMatchObject({ id: userId, tokenVersion: 1 });
  });

  it("turns off what a session alone could have set up, and passkeys when asked", async () => {
    await plantEverything(userId);
    await plantEverything(otherId);
    state.token = await sessionFor(userId);
    await changePassword({}, form({ currentPassword: PASSWORD, newPassword: "a brand new password" }));
    expect(await planted(userId)).toEqual({ ...NOTHING, passkeys: 1 });
    // Someone else's account is left as it was.
    expect(await planted(otherId)).toEqual(EVERYTHING);

    state.token = await sessionFor(userId);
    await plantEverything(userId, "again");
    await changePassword(
      {},
      form({ currentPassword: "a brand new password", newPassword: "another new reading lamp", removePasskeys: "on" }),
    );
    expect(await planted(userId)).toEqual(NOTHING);
  });

  it("shares the sign-in throttle, so the form can't be used to guess", async () => {
    state.token = await sessionFor(userId);
    for (let i = 0; i < 10; i++) {
      await changePassword({}, form({ currentPassword: `guess ${i}`, newPassword: "a brand new password" }));
    }
    const result = await changePassword({}, form({ currentPassword: PASSWORD, newPassword: "a brand new password" }));
    expect(result.error).toMatch(/too many/i);
    await expect(signInWith(username, PASSWORD)).rejects.toMatchObject({ code: "rate-limited" });
  });

  it("does nothing for a signed-out visitor", async () => {
    await expect(
      changePassword({}, form({ currentPassword: PASSWORD, newPassword: "a brand new password" })),
    ).rejects.toThrow(/not authenticated/i);
  });
});

describe("signing out everywhere else", () => {
  it("ends the account's other sessions and keeps this one", async () => {
    const phone = await sessionFor(userId);
    const laptop = await sessionFor(userId);
    const someoneElse = await sessionFor(otherId);
    state.token = await sessionFor(userId);

    expect(await signOutEverywhereElse()).toEqual({});

    expect(state.signOuts).toEqual([]);
    expect(state.token).toMatchObject({ id: userId, tokenVersion: 1 });
    expect(await stillSignedIn(state.token!)).toBe(true);
    expect(await stillSignedIn(phone)).toBe(false);
    expect(await stillSignedIn(laptop)).toBe(false);
    expect(await stillSignedIn(someoneElse)).toBe(true);
  });

  it("stops reading reminders in the others, and keeps this browser's", async () => {
    const device = (owner: string, endpoint: string) => ({ userId: owner, endpoint, p256dh: "x", auth: "x", label: "x" });
    const at = (name: string) => `https://push.example/${userId}/${name}`;
    await prisma.pushDevice.createMany({
      data: [device(userId, at("here")), device(userId, at("lost-phone")), device(otherId, at("theirs"))],
    });
    const left = async () =>
      (await prisma.pushDevice.findMany({ where: { userId: { in: [userId, otherId] } } })).map((d) => d.endpoint).sort();
    state.token = await sessionFor(userId);
    await signOutEverywhereElse(at("here"));
    expect(await left()).toEqual([at("here"), at("theirs")]);
    // From a browser that takes none.
    await signOutEverywhereElse(null);
    expect(await left()).toEqual([at("theirs")]);
  });

  it("signs this one out too when the server has no secret to vouch for it", async () => {
    delete process.env.AUTH_SECRET;
    state.token = await sessionFor(userId);
    await signOutEverywhereElse();
    expect(state.signOuts).toEqual([{ redirectTo: "/login" }]);
    expect(state.token).toBeNull();
  });
});

describe("deleting the account", () => {
  it("needs the password, then ends every session and frees the name", async () => {
    const elsewhere = await sessionFor(userId);
    state.token = await sessionFor(userId);
    expect(await deleteAccount({}, form({ password: "wrong" }))).toEqual({ error: "Current password is incorrect" });
    expect(await deleteAccount({}, form({}))).toEqual({ error: "Enter your password to confirm" });
    expect(await prisma.user.count({ where: { id: userId } })).toBe(1);

    await deleteAccount({}, form({ password: PASSWORD }));
    expect(await prisma.user.count({ where: { id: userId } })).toBe(0);
    expect(state.signOuts).toEqual([{ redirectTo: "/login" }]);
    expect(await stillSignedIn(elsewhere)).toBe(false);
    expect(await signInWith(username, PASSWORD)).toBeNull();
  });

  it("takes the photo behind the pages with it", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "covers-"));
    vi.stubEnv("COVERS_DIR", dir);
    try {
      const photo = `upload-${crypto.randomUUID()}.jpg`;
      await fs.writeFile(path.join(dir, photo), "x");
      await prisma.user.update({
        where: { id: userId },
        data: { preferences: { background: "photo", wallpaper: { url: `/api/covers/${photo}` } } },
      });
      state.token = await sessionFor(userId);
      await deleteAccount({}, form({ password: PASSWORD }));
      expect(await fs.readdir(dir)).toEqual([]);
    } finally {
      vi.unstubAllEnvs();
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});

describe("which pages need a session", () => {
  const allowed = (path: string, signedIn: boolean) =>
    state.config.callbacks.authorized({
      auth: signedIn ? { user: { id: userId } } : null,
      request: { nextUrl: new URL(path, "http://localhost") },
    });

  it("lets anyone reach the sign-in, register and offline pages, and nothing else", () => {
    for (const path of ["/login", "/login?changed=1", "/register", "/offline"]) {
      expect(allowed(path, false)).toBe(true);
    }
    for (const path of ["/", "/books", "/reading", "/account", "/stats", "/offline/x", "/api/export"]) {
      expect(allowed(path, false)).toBe(false);
      expect(allowed(path, true)).toBe(true);
    }
  });
});
