import bcrypt from "bcryptjs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { passwordProblem } from "@/lib/password-rules";
import {
  listUsers,
  main,
  resetPassword,
  signInWays,
  securityLine,
  table,
  temporaryPassword,
} from "../../scripts/myreads.mjs";

/**
 * The server's own command (scripts/myreads.mjs): listing accounts and
 * giving one a new password, against a real database.
 */

let userId: string;
let username: string;

beforeEach(async () => {
  // The setup code is made from AUTH_SECRET; CI has no .env.
  process.env.AUTH_SECRET = "a-test-secret-that-is-long-enough-for-this";
  username = `cmd-${Date.now()}-${Math.round(Math.random() * 1e6)}`;
  const user = await prisma.user.create({
    data: { username, passwordHash: bcrypt.hashSync("an old password nobody remembers", 4), tokenVersion: 3 },
  });
  userId = user.id;
  await prisma.book.create({ data: { userId, title: "Kept", authors: ["A"] } });
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { id: userId } });
});

/** Collects what `main` prints. */
function terminal() {
  const lines: string[] = [];
  const errors: string[] = [];
  return {
    out: { log: (s: string) => lines.push(s), error: (s: string) => errors.push(s) },
    text: () => lines.join("\n"),
    errors: () => errors.join("\n"),
  };
}

describe("temporaryPassword", () => {
  it("makes five groups of four that a new password's rules accept", () => {
    for (let i = 0; i < 200; i++) {
      const password = temporaryPassword();
      expect(password).toMatch(/^[a-z2-9]{4}(-[a-z2-9]{4}){4}$/);
      expect(password).not.toMatch(/[01ilo]/);
      expect(passwordProblem(password, "reader")).toBeNull();
    }
  });

  it("differs every time", () => {
    const seen = new Set(Array.from({ length: 100 }, () => temporaryPassword()));
    expect(seen.size).toBe(100);
  });
});

describe("listUsers", () => {
  it("lists each account with its join day and counts, nothing from inside", async () => {
    const users = await listUsers(prisma);
    const mine = users.find((u: { username: string }) => u.username === username);
    expect(mine).toEqual({
      username,
      joined: new Date().toISOString().slice(0, 10),
      books: 1,
      signIn: "password",
    });
  });
});

describe("resetPassword", () => {
  it("sets a password that signs in, and ends every session", async () => {
    const reset = await resetPassword(prisma, `  ${username.toUpperCase()} `);
    expect(reset).toMatchObject({ id: userId, username });
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(await bcrypt.compare(reset!.password, user.passwordHash)).toBe(true);
    expect(await bcrypt.compare("an old password nobody remembers", user.passwordHash)).toBe(false);
    // Hashed as the app hashes: bcrypt at cost 12.
    expect(user.passwordHash).toMatch(/^\$2[aby]\$12\$/);
    expect(user.tokenVersion).toBe(4);
  });

  it("turns off what a session alone could have set up, as a password change does", async () => {
    await prisma.pushDevice.create({ data: { userId, endpoint: `https://push.example/${userId}`, p256dh: "x", auth: "x", label: "x" } });
    await prisma.apiKey.createMany({
      data: [1, 2].map((n) => ({ userId, name: `Key ${n}`, start: "mr_x", hash: `cmd-key-${userId}-${n}` })),
    });
    await prisma.calendarFeed.create({ data: { userId, start: "cal_x", hash: `cmd-cal-${userId}` } });
    await prisma.invite.create({ data: { id: `cmd-inv-${userId}`, userId, expiresAt: new Date(Date.now() + 86_400_000) } });
    await prisma.passkey.create({ data: { id: `cmd-pk-${userId}`, userId, publicKey: Buffer.from("x"), algorithm: -7, name: "Phone" } });
    await prisma.user.update({
      where: { id: userId },
      data: { preferences: { monthlyEmail: true, emailAddress: "someone@example.org", timeZone: "Europe/Oslo" } },
    });

    const reset = await resetPassword(prisma, username);
    expect(reset?.removed).toBe("1 push device, calendar link, 2 API keys, 1 invite, monthly email");
    const where = { userId };
    expect(await prisma.pushDevice.count({ where })).toBe(0);
    expect(await prisma.apiKey.count({ where })).toBe(0);
    expect(await prisma.calendarFeed.count({ where })).toBe(0);
    expect(await prisma.invite.count({ where })).toBe(0);
    // As the app's own: a passkey needs the password to add, so it stays.
    expect(await prisma.passkey.count({ where })).toBe(1);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.preferences).toMatchObject({ monthlyEmail: false, emailAddress: "", timeZone: "Europe/Oslo" });

    // And nothing else left to take, the next time.
    expect((await resetPassword(prisma, username))?.removed).toBe("nothing else");
  });

  it("finds no one for an unknown or empty name and changes nothing", async () => {
    expect(await resetPassword(prisma, "nobody-by-this-name")).toBeNull();
    expect(await resetPassword(prisma, "  ")).toBeNull();
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.tokenVersion).toBe(3);
  });
});

describe("main", () => {
  it("shows help with no command, and refuses one it doesn't know", async () => {
    const help = terminal();
    expect(await main([], help.out)).toBe(0);
    expect(help.text()).toContain("myreads reset-password <username>");

    const wrong = terminal();
    expect(await main(["make-coffee"], wrong.out)).toBe(2);
    expect(wrong.errors()).toContain('"make-coffee" isn\'t a MyReads command.');
  });

  it("shows the setup code only while a new server needs it", async () => {
    const t = terminal();
    expect(await main(["setup-code"], t.out)).toBe(0);
    // The test database has accounts.
    expect(t.text()).toBe("This server has accounts already, so sign-up doesn't ask for the setup code.");

    const secret = process.env.AUTH_SECRET;
    delete process.env.AUTH_SECRET;
    try {
      const none = terminal();
      expect(await main(["setup-code"], none.out)).toBe(1);
      expect(none.errors()).toMatch(/AUTH_SECRET isn't set/);
    } finally {
      process.env.AUTH_SECRET = secret;
    }
  });

  it("says its version", async () => {
    const t = terminal();
    expect(await main(["version"], t.out)).toBe(0);
    expect(t.text()).toMatch(/^MyReads \d+\.\d+\.\d+$/);
  });

  it("lists the accounts as a table", async () => {
    const t = terminal();
    expect(await main(["users"], t.out)).toBe(0);
    expect(t.text()).toMatch(/^Username\s+Joined\s+Books\s+Signs in with/);
    expect(t.text()).toMatch(new RegExp(`\\n${username}\\s+\\d{4}-\\d\\d-\\d\\d\\s+1\\s+password`));
  });

  it("resets a password, prints it once and logs who and how, never the password", async () => {
    const t = terminal();
    expect(await main(["reset-password", username], t.out)).toBe(0);
    const password = t.text().match(/\n {4}([a-z2-9-]{24})\n/)?.[1];
    expect(password).toBeTruthy();
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(await bcrypt.compare(password!, user.passwordHash)).toBe(true);

    const logLine = t.text().split("\n")[0];
    const record = JSON.parse(logLine);
    expect(record).toMatchObject({
      kind: "security",
      event: "password-reset",
      userId,
      username,
      method: "server command",
    });
    expect(logLine).not.toContain(password!);
  });

  it("asks for a name, and says when there's no such account", async () => {
    const none = terminal();
    expect(await main(["reset-password"], none.out)).toBe(2);
    expect(none.errors()).toContain("Say whose password to reset");

    const unknown = terminal();
    expect(await main(["reset-password", "nobody-by-this-name"], unknown.out)).toBe(1);
    expect(unknown.errors()).toContain('There\'s no account called "nobody-by-this-name"');
  });
});

describe("signInWays", () => {
  it("names each way in, and an account single sign-on made has no password", () => {
    expect(signInWays({ passwordHash: "$2b$12$x", passkeys: 0, sso: 0 })).toBe("password");
    expect(signInWays({ passwordHash: "$2b$12$x", passkeys: 2, sso: 1 })).toBe("password, 2 passkeys, single sign-on");
    expect(signInWays({ passwordHash: "", passkeys: 1, sso: 1 })).toBe("passkey, single sign-on");
    expect(signInWays({ passwordHash: "", passkeys: 0, sso: 0 })).toBe("nothing");
  });

  it("gives an account single sign-on made a password it can sign in with", async () => {
    await prisma.user.update({ where: { id: userId }, data: { passwordHash: "" } });
    const reset = await resetPassword(prisma, username);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(await bcrypt.compare(reset!.password, user.passwordHash)).toBe(true);
  });
});

describe("output", () => {
  it("pads the columns of a table", () => {
    expect(
      table(
        [
          { a: "x", b: "1" },
          { a: "longer", b: "22" },
        ],
        [
          ["a", "Name"],
          ["b", "N"],
        ],
      ),
    ).toEqual(["Name    N", "x       1", "longer  22"]);
  });

  it("writes a security line the app's own format would", () => {
    const line = securityLine("password-reset", { userId: "u1", username: "a\nb" }, new Date("2026-12-18T12:00:00Z"));
    expect(JSON.parse(line)).toEqual({
      time: "2026-12-18T12:00:00.000Z",
      level: "info",
      kind: "security",
      event: "password-reset",
      userId: "u1",
      username: "a?b",
    });
  });
});
