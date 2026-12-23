import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { registerLimiter } from "@/lib/rate-limit";
import { POST } from "@/app/api/register/route";
import { setupCode } from "@/lib/registration";

/**
 * POST /api/register makes an account: names are stored in lower case so
 * "Ann" and "ann" are one account, the password is only ever kept as a
 * bcrypt hash, a taken name is a 409 (also when two sign-ups race), and one
 * address can't make accounts, or probe for taken names, without limit.
 * Who may sign up without an invite is lib/registration.ts's call: by
 * default only the server's first account. Most tests here open it
 * (REGISTRATION=open), since the test database always has accounts.
 */

let ip: string;
let stamp: string;
const made: string[] = [];

function register(body: unknown, from = ip) {
  return POST(
    new Request("http://localhost/api/register", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": from },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

/** A fresh name for this test, that the cleanup knows to remove. */
const name = (n = "") => {
  const s = `reg${n}-${stamp}`;
  made.push(s.toLowerCase());
  return s;
};

beforeEach(() => {
  delete process.env.DISABLE_REGISTRATION;
  process.env.REGISTRATION = "open";
  // The setup code is made from AUTH_SECRET; CI has no .env.
  process.env.AUTH_SECRET = "a-test-secret-that-is-long-enough-for-this";
  stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  ip = `198.51.100.${stamp}`;
});

afterEach(async () => {
  delete process.env.DISABLE_REGISTRATION;
  delete process.env.REGISTRATION;
  vi.restoreAllMocks();
  registerLimiter.clear(`register:${ip}`);
  await prisma.user.deleteMany({ where: { username: { in: made.splice(0) } } });
});

describe("POST /api/register", () => {
  it("makes an account under the lower-case name, keeping only a hash of the password", async () => {
    const typed = name().toUpperCase();
    const res = await register({ username: `  ${typed} `, password: "a long enough password" });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true });

    const user = await prisma.user.findUniqueOrThrow({ where: { username: typed.toLowerCase() } });
    expect(user.passwordHash).not.toContain("a long enough password");
    expect(await bcrypt.compare("a long enough password", user.passwordHash)).toBe(true);
    expect(user.tokenVersion).toBe(0);
  });

  it("answers 409 for a name that's taken, in any case", async () => {
    const n = name();
    expect((await register({ username: n, password: "a long enough password" })).status).toBe(201);
    const again = await register({ username: n.toUpperCase(), password: "another long password" });
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ error: "That username is already taken" });
    expect(await prisma.user.count({ where: { username: n.toLowerCase() } })).toBe(1);
  });

  it("answers 409, not a crash, when two sign-ups for one name race", async () => {
    const n = name();
    const results = await Promise.all(
      Array.from({ length: 4 }, () => register({ username: n, password: "a long enough password" })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
    expect(await prisma.user.count({ where: { username: n.toLowerCase() } })).toBe(1);
  });

  it("explains what's wrong with a name or password, and makes nothing", async () => {
    const cases: [unknown, RegExp][] = [
      [{ username: "ab", password: "a long enough password" }, /at least 3/],
      [{ username: "x".repeat(33), password: "a long enough password" }, /at most 32/],
      [{ username: "has space", password: "a long enough password" }, /only contain/],
      [{ username: "../admin", password: "a long enough password" }, /only contain/],
      [{ username: name("p"), password: "short" }, /at least/],
      [{ username: name("q") }, /./],
      ["not json", /./],
      [null, /./],
    ];
    for (const [body, message] of cases) {
      const res = await register(body);
      expect(res.status).toBe(400);
      expect((await res.json()).error).toMatch(message);
    }
    expect(await prisma.user.count({ where: { username: { in: made } } })).toBe(0);
  });

  it("reads only a small JSON body, so nobody can fill the server's memory with one", async () => {
    const huge = await POST(
      new Request("http://localhost/api/register", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": ip },
        body: JSON.stringify({ username: name("big"), password: "a long enough password", pad: "x".repeat(20_000) }),
      }),
    );
    expect(huge.status).toBe(413);
    // A form on another site can post text/plain that reads as JSON.
    const form = await POST(
      new Request("http://localhost/api/register", {
        method: "POST",
        headers: { "content-type": "text/plain", "x-forwarded-for": ip },
        body: JSON.stringify({ username: name("form"), password: "a long enough password" }),
      }),
    );
    expect(form.status).toBe(415);
    expect(await prisma.user.count({ where: { username: { in: made } } })).toBe(0);
  });

  it("says it's busy, and makes nothing, when too many passwords are being hashed at once", async () => {
    const work = await import("@/lib/password-work");
    vi.spyOn(work, "hashPassword").mockRejectedValue(new work.PasswordWorkBusy());
    const res = await register({ username: name("busy"), password: "a long enough password" });
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("5");
    expect(await prisma.user.count({ where: { username: { in: made } } })).toBe(0);
  });

  it("is closed with DISABLE_REGISTRATION=true, whatever REGISTRATION says", async () => {
    process.env.DISABLE_REGISTRATION = "true";
    const n = name();
    const res = await register({ username: n, password: "a long enough password" });
    expect(res.status).toBe(403);
    expect(await prisma.user.count({ where: { username: n.toLowerCase() } })).toBe(0);
  });

  it("is closed with REGISTRATION=closed", async () => {
    process.env.REGISTRATION = "closed";
    const n = name();
    expect((await register({ username: n, password: "a long enough password" })).status).toBe(403);
    expect(await prisma.user.count({ where: { username: n.toLowerCase() } })).toBe(0);
  });

  it("by default takes only the server's first account", async () => {
    delete process.env.REGISTRATION;
    await prisma.user.create({ data: { username: name("first").toLowerCase(), passwordHash: "x" } });
    const n = name();
    const res = await register({ username: n, password: "a long enough password" });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: "Registration is closed on this server. Ask someone who uses it for an invite link.",
    });
    expect(await prisma.user.count({ where: { username: n.toLowerCase() } })).toBe(0);
  });

  it("won't make a second first account when another sign-up got there a moment before", async () => {
    // The look before the form found no account; by the time this sign-up
    // holds the lock, one exists.
    delete process.env.REGISTRATION;
    await prisma.user.create({ data: { username: name("first").toLowerCase(), passwordHash: "x" } });
    vi.spyOn(prisma.user, "findFirst").mockResolvedValueOnce(null);
    const n = name();
    expect((await register({ username: n, password: "a long enough password" })).status).toBe(403);
    expect(await prisma.user.count({ where: { username: n.toLowerCase() } })).toBe(0);
  });

  it("asks a new server's first sign-up for the setup code from the log, and counts wrong ones", async () => {
    // A server with no accounts: both looks before the form find none.
    delete process.env.REGISTRATION;
    vi.spyOn(prisma.user, "findFirst").mockResolvedValue(null);
    const n = name();
    for (const given of [undefined, "", "0000-0000-0000-0000", `${setupCode()!}0`, 42]) {
      const res = await register({ username: n, password: "a long enough password", setupCode: given });
      expect(res.status, String(given)).toBe(403);
      expect((await res.json()).error).toMatch(/setup code isn’t right.*docker compose logs app/);
    }
    expect(await prisma.user.count({ where: { username: n.toLowerCase() } })).toBe(0);
    // Capitals and spaces for dashes don't matter.
    const typed = setupCode()!.toUpperCase().replace(/-/g, " ");
    const res = await register({ username: n, password: "a long enough password", setupCode: typed });
    expect(res.status).toBe(201);
    expect(await prisma.user.count({ where: { username: n.toLowerCase() } })).toBe(1);
    // Each wrong code spent one of the address's ten tries.
    for (let i = 0; i < 4; i++) await register({ username: n, password: "a long enough password" });
    expect((await register({ username: n, password: "a long enough password" })).status).toBe(429);
  });

  it("asks for no setup code once there is an account, nor with REGISTRATION=open", async () => {
    expect((await register({ username: name("o"), password: "a long enough password" })).status).toBe(201);
  });

  it("lets one address try ten names an hour, taken or not, but not malformed requests", async () => {
    // Malformed requests make nothing, so they cost nothing.
    for (let i = 0; i < 12; i++) expect((await register({ username: "x" })).status).toBe(400);

    const taken = name("t");
    expect((await register({ username: taken, password: "a long enough password" })).status).toBe(201);
    // Probing for taken names spends the budget too.
    for (let i = 0; i < 9; i++) {
      expect((await register({ username: taken, password: "a long enough password" })).status).toBe(409);
    }
    const blocked = await register({ username: name("u"), password: "a long enough password" });
    expect(blocked.status).toBe(429);
    // Another address is still welcome.
    const elsewhere = await register({ username: name("v"), password: "a long enough password" }, `${ip}-b`);
    expect(elsewhere.status).toBe(201);
    registerLimiter.clear(`register:${ip}-b`);
  });
});

describe("POST /api/register with an invite link", () => {
  let inviter: { id: string; username: string };

  beforeEach(async () => {
    inviter = await prisma.user.create({
      data: { username: name("inv").toLowerCase(), passwordHash: "x" },
      select: { id: true, username: true },
    });
  });

  afterEach(() => {
    delete process.env.DISABLE_INVITES;
  });

  async function invite(days = 7) {
    const id = crypto.randomBytes(32).toString("base64url");
    await prisma.invite.create({
      data: { id, userId: inviter.id, expiresAt: new Date(Date.now() + days * 86_400_000) },
    });
    return id;
  }

  it("makes the account while registration is closed, as the inviter's friend, once", async () => {
    process.env.DISABLE_REGISTRATION = "true";
    const token = await invite();
    const n = name("i");
    const res = await register({ username: n, password: "a long enough password", invite: token });
    expect(res.status).toBe(201);
    const user = await prisma.user.findUniqueOrThrow({ where: { username: n.toLowerCase() } });
    const pair = await prisma.friendship.findFirstOrThrow({
      where: { OR: [{ userAId: user.id }, { userBId: user.id }] },
    });
    expect(pair.acceptedAt).not.toBeNull();
    expect([pair.userAId, pair.userBId]).toContain(inviter.id);
    expect(await prisma.invite.count({ where: { id: token } })).toBe(0);

    const again = await register({ username: name("j"), password: "a long enough password", invite: token });
    expect(again.status).toBe(410);
  });

  it("refuses an expired, made-up or turned-off invite, and makes nothing", async () => {
    const expired = await invite(-1);
    const n = name("k");
    expect((await register({ username: n, password: "a long enough password", invite: expired })).status).toBe(410);
    expect((await register({ username: n, password: "a long enough password", invite: "nope" })).status).toBe(410);
    process.env.DISABLE_INVITES = "true";
    const token = await invite();
    expect((await register({ username: n, password: "a long enough password", invite: token })).status).toBe(410);
    expect(await prisma.user.count({ where: { username: n.toLowerCase() } })).toBe(0);
  });

  it("counts made-up invite links against the address, and logs only ten a minute", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const answers = [];
    for (let i = 0; i < 40; i++) {
      answers.push((await register({ username: name(`m${i}`), password: "a long enough password", invite: `made-up-${i}` })).status);
    }
    expect(answers.filter((s) => s === 410).length).toBeLessThanOrEqual(10);
    expect(answers.slice(-10).every((s) => s === 429)).toBe(true);
    const lines = warn.mock.calls.map((c) => JSON.parse(String(c[0]))).filter((l) => l.ip === ip);
    expect(lines.filter((l) => l.reason === "invite gone").length).toBeLessThanOrEqual(10);
    expect(lines.filter((l) => l.reason === "too many").length).toBeLessThanOrEqual(10);
  });

  it("leaves the link unused when the name is taken", async () => {
    const token = await invite();
    const res = await register({ username: inviter.username, password: "a long enough password", invite: token });
    expect(res.status).toBe(409);
    expect(await prisma.invite.count({ where: { id: token } })).toBe(1);
  });
});
