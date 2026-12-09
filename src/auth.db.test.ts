import bcrypt from "bcryptjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";

/**
 * Signing in and staying signed in (src/auth.ts), against a real database:
 * the password check, its throttle, and session revocation. A session is a
 * JWT with no row behind it, so the only thing that ends one early is the
 * account's tokenVersion moving on: a password change, "Sign out
 * everywhere else" or a deleted account must each stop old cookies, and
 * nothing a cookie holder can send may move a cookie along by itself.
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
  callbacks: {
    jwt: (args: { token: Token; user?: unknown; trigger?: string; session?: unknown }) => Promise<Token | null>;
    session: (args: { session: { user?: { id?: string } }; token: Token }) => unknown;
    authorized: (args: { auth: unknown; request: { nextUrl: URL } }) => boolean;
  };
}

const state = vi.hoisted(() => ({
  config: null as unknown as Config,
  /** The signed-in browser's token; null once it's signed out. */
  token: null as Token | null,
  signOuts: [] as unknown[],
}));

vi.mock("next-auth", () => {
  class CredentialsSignin extends Error {
    code = "credentials";
  }
  return {
    CredentialsSignin,
    default: (config: Config) => {
      state.config = config;
      return {
        handlers: {},
        signIn: async () => undefined,
        auth: async () => (state.token ? { user: { id: state.token.id } } : null),
        signOut: async (opts: unknown) => {
          state.signOuts.push(opts);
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
const { loginLimiter } = await import("@/lib/rate-limit");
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

  it("stops an address after ten wrong guesses across any names", async () => {
    for (let i = 0; i < 10; i++) expect(await signInWith(`${username}-${i}`, PASSWORD)).toBeNull();
    await expect(signInWith(username, PASSWORD)).rejects.toMatchObject({ code: "rate-limited" });
    // Nor can that address get round it with a passkey.
    await expect(
      provider("passkey").authorize({ response: "{}" }, new Request("http://localhost", { headers: { "x-forwarded-for": ip } })),
    ).rejects.toMatchObject({ code: "rate-limited" });
  });

  it("forgets earlier mistakes once the right password is given", async () => {
    for (let i = 0; i < 9; i++) await signInWith(username, `guess ${i}`, `192.0.2.${i}`);
    expect(await signInWith(username, PASSWORD)).toMatchObject({ id: userId });
    for (let i = 0; i < 9; i++) await signInWith(username, `again ${i}`, `192.0.2.${i}`);
    expect(await signInWith(username, PASSWORD)).toMatchObject({ id: userId });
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

  it("keeps a cookie made before token versions existed working", async () => {
    expect(await stillSignedIn({ id: userId })).toBe(true);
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
    expect(result.error).toMatch(/at least/i);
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
