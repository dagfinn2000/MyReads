import bcrypt from "bcryptjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import type { MailMessage } from "@/lib/mail";

/**
 * Forgotten passwords by email against a real database: giving and
 * confirming an address on the Account page, asking for a link, and
 * choosing the new password from it (lib/actions/password-reset.ts).
 */

let session: { user: { id: string }; signedInAt?: number } | null = null;
vi.mock("@/auth", () => ({ auth: async () => session }));
let requestHeaders = new Headers({ host: "books.example.org", "x-forwarded-proto": "https" });
vi.mock("next/headers", () => ({ headers: async () => requestHeaders }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const sent: MailMessage[] = [];
let failSend = false;
vi.mock("@/lib/mail", async (original) => ({
  ...(await original<typeof import("@/lib/mail")>()),
  sendMail: async (message: MailMessage) => {
    if (failSend) throw new Error("connect ECONNREFUSED 127.0.0.1:587");
    sent.push(message);
  },
}));

const actions = await import("@/lib/actions/password-reset");
const { resetLinkAccount, confirmLinkClaim } = await import("@/lib/password-reset-links");
const { resetAskLimiter, resetMailLimiter, loginLimiter } = await import("@/lib/rate-limit");

const PASSWORD = "correct horse battery";
const NEW_PASSWORD = "a brand new reading lamp";
const passwordHash = bcrypt.hashSync(PASSWORD, 4);
const env = { ...process.env };
const made: string[] = [];
let userId: string;
let username: string;

beforeEach(async () => {
  process.env.AUTH_SECRET = "a-test-secret-that-is-long-enough-for-this";
  process.env.SMTP_HOST = "mail.example.org";
  process.env.SMTP_FROM = "books@example.org";
  delete process.env.AUTH_URL;
  delete process.env.NEXTAUTH_URL;
  requestHeaders = new Headers({ host: "books.example.org", "x-forwarded-proto": "https" });
  sent.length = 0;
  failSend = false;
  resetAskLimiter.clear("reset-ask:unknown");
  const stamp = `${Date.now()}${Math.round(Math.random() * 1e6)}`;
  username = `reset${stamp}`;
  const user = await prisma.user.create({ data: { username, passwordHash } });
  userId = user.id;
  made.push(userId);
  session = { user: { id: userId } };
});

afterEach(async () => {
  for (const id of made) resetMailLimiter.clear(`reset-mail:${id}`);
  await prisma.user.deleteMany({ where: { id: { in: made.splice(0) } } });
  process.env = { ...env };
});

/** The link in the last email sent. */
function lastLink(): URL {
  const match = /https?:\/\/\S+/.exec(sent[sent.length - 1]?.text ?? "");
  if (!match) throw new Error("no link sent");
  return new URL(match[0]);
}

async function confirmedAddress(address = "Dagny@Example.org") {
  expect(await actions.startRecoveryEmail(address, PASSWORD)).toEqual({});
  const token = lastLink().searchParams.get("token")!;
  expect(await actions.confirmRecoveryEmail(token)).toEqual({});
  sent.length = 0;
}

/** "Forgot your password?" sends after answering: let it go out. */
async function ask(who: string) {
  const res = await actions.askPasswordReset(who);
  await new Promise((r) => setTimeout(r, 20));
  return res;
}

describe("giving an address for resets", () => {
  it("asks for the password, then sends a link that confirms it", async () => {
    expect((await actions.startRecoveryEmail("dagny@example.org", "wrong")).error).toBe(
      "Current password is incorrect",
    );
    expect((await actions.startRecoveryEmail("not an address", PASSWORD)).error).toBe("That isn’t an email address.");
    expect(sent).toHaveLength(0);

    expect(await actions.startRecoveryEmail("Dagny@Example.org", PASSWORD)).toEqual({});
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("dagny@example.org");
    const link = lastLink();
    expect(link.origin + link.pathname).toBe("https://books.example.org/confirm-email");
    // Nothing changes until the link is used.
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).recoveryEmail).toBeNull();

    const token = link.searchParams.get("token")!;
    expect(await confirmLinkClaim(token)).toEqual({ username, address: "dagny@example.org" });
    expect(await actions.confirmRecoveryEmail(token)).toEqual({});
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user).toMatchObject({ recoveryEmail: "dagny@example.org", recoverySite: "https://books.example.org" });
  });

  it("says what went wrong when the mail server doesn't take it", async () => {
    failSend = true;
    const res = await actions.startRecoveryEmail("dagny@example.org", PASSWORD);
    expect(res.error).toMatch(/mail server/i);
  });

  it("is off on a server that can't send email", async () => {
    delete process.env.SMTP_HOST;
    expect((await actions.startRecoveryEmail("dagny@example.org", PASSWORD)).error).toBe(
      "This server can’t send email.",
    );
  });

  it("a password change before the link is used ends it", async () => {
    await actions.startRecoveryEmail("dagny@example.org", PASSWORD);
    const token = lastLink().searchParams.get("token")!;
    await prisma.user.update({ where: { id: userId }, data: { tokenVersion: { increment: 1 } } });
    expect(await confirmLinkClaim(token)).toBeNull();
    expect((await actions.confirmRecoveryEmail(token)).error).toMatch(/run out/);
  });

  it("can be removed, with the password", async () => {
    await confirmedAddress();
    expect(await actions.removeRecoveryEmail("")).toEqual({ error: "Enter your password first." });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).recoveryEmail).not.toBeNull();
    expect(await actions.removeRecoveryEmail(PASSWORD)).toEqual({});
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.recoveryEmail).toBeNull();
    await ask(username);
    expect(sent).toHaveLength(0);
  });

  it("confirms from a link once: neither again, nor after the address is removed", async () => {
    await actions.startRecoveryEmail("dagny@example.org", PASSWORD);
    const token = lastLink().searchParams.get("token")!;
    expect(await actions.confirmRecoveryEmail(token)).toEqual({});
    expect((await actions.confirmRecoveryEmail(token)).error).toMatch(/already used/);

    // Someone reading an inbox the reader gave up on finds the old email.
    await actions.removeRecoveryEmail(PASSWORD);
    expect(await confirmLinkClaim(token)).toBeNull();
    expect((await actions.confirmRecoveryEmail(token)).error).toMatch(/already used/);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).recoveryEmail).toBeNull();

    // Asking again gives a link that works.
    await actions.startRecoveryEmail("dagny@example.org", PASSWORD);
    expect(await actions.confirmRecoveryEmail(lastLink().searchParams.get("token")!)).toEqual({});
  });

  it("confirms once when the link is used twice at the same moment", async () => {
    await actions.startRecoveryEmail("dagny@example.org", PASSWORD);
    const token = lastLink().searchParams.get("token")!;
    const answers = await Promise.all([actions.confirmRecoveryEmail(token), actions.confirmRecoveryEmail(token)]);
    expect(answers.filter((a) => !a.error)).toHaveLength(1);
  });
});

describe("Forgot your password?", () => {
  it("emails a link by username or by address, to the confirmed address only", async () => {
    await confirmedAddress();
    session = null;
    expect(await ask(username.toUpperCase())).toEqual({});
    expect(await ask("DAGNY@example.org")).toEqual({});
    expect(sent.map((m) => m.to)).toEqual(["dagny@example.org", "dagny@example.org"]);
    const link = lastLink();
    expect(link.origin + link.pathname).toBe("https://books.example.org/reset-password");
    expect(sent[0].subject).toBe("Choose a new MyReads password");
  });

  it("answers the same for accounts that don't exist or have no address", async () => {
    session = null;
    expect(await ask(username)).toEqual({});
    expect(await ask("nobody-at-all")).toEqual({});
    expect(await ask("nobody@example.org")).toEqual({});
    expect(sent).toHaveLength(0);
  });

  it("never takes the link's site from the request asking", async () => {
    await confirmedAddress();
    session = null;
    requestHeaders = new Headers({ host: "evil.example.com", "x-forwarded-host": "evil.example.com" });
    await ask(username);
    expect(lastLink().origin).toBe("https://books.example.org");
  });

  it("uses AUTH_URL when it's set", async () => {
    await confirmedAddress();
    process.env.AUTH_URL = "https://reads.example.net";
    await ask(username);
    expect(lastLink().origin).toBe("https://reads.example.net");
  });

  it("sends at most three emails an hour for one account", async () => {
    await confirmedAddress();
    resetMailLimiter.clear(`reset-mail:${userId}`);
    for (let i = 0; i < 5; i++) await ask(username);
    expect(sent).toHaveLength(3);
  });

  it("slows down an address that asks too often", async () => {
    for (let i = 0; i < 10; i++) await ask(`someone-${i}`);
    expect((await ask("one-more")).error).toMatch(/Too many/);
  });

  it("says so on a server that can't send email", async () => {
    delete process.env.SMTP_HOST;
    expect((await ask(username)).error).toMatch(/can’t send email/);
  });
});

describe("choosing the new password from the link", () => {
  async function linkToken(): Promise<string> {
    await confirmedAddress();
    session = null;
    await ask(username);
    return lastLink().searchParams.get("token")!;
  }

  it("no longer works from an inbox the reader has removed", async () => {
    const token = await linkToken();
    session = { user: { id: userId } };
    await actions.removeRecoveryEmail(PASSWORD);
    session = null;
    expect(await resetLinkAccount(token)).toBeNull();
    expect((await actions.resetPasswordWithLink(token, NEW_PASSWORD)).error).toMatch(/run out/);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(await bcrypt.compare(PASSWORD, user.passwordHash)).toBe(true);
  });

  it("sets it, ends every session, and the link works once", async () => {
    const token = await linkToken();
    expect(await resetLinkAccount(token)).toEqual({ username });
    loginLimiter.hit(`login:u:${username}`);

    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    expect(await actions.resetPasswordWithLink(token, NEW_PASSWORD)).toEqual({});
    const line = log.mock.calls.map((c) => String(c[0])).find((l) => l.includes('"event":"password-reset"'));
    log.mockRestore();
    expect(line).toContain('"method":"email link"');
    expect(line).not.toContain(NEW_PASSWORD);

    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(await bcrypt.compare(NEW_PASSWORD, user.passwordHash)).toBe(true);
    expect(user.tokenVersion).toBe(1);
    expect(loginLimiter.usage(`login:u:${username}`).count).toBe(0);

    expect(await resetLinkAccount(token)).toBeNull();
    expect((await actions.resetPasswordWithLink(token, "yet another long password")).error).toMatch(/run out/);
  });

  it("turns off what a session alone could have set up, and passkeys when asked", async () => {
    const plant = async (tag: string) => {
      await prisma.pushDevice.create({ data: { userId, endpoint: `https://push.example/${userId}${tag}`, p256dh: "x", auth: "x", label: "x" } });
      await prisma.apiKey.create({ data: { userId, name: "Homepage", start: "mr_x", hash: `key-${userId}${tag}` } });
      await prisma.calendarFeed.create({ data: { userId, start: "cal_x", hash: `cal-${userId}${tag}` } });
      await prisma.invite.create({ data: { id: `inv-${userId}${tag}`, userId, expiresAt: new Date(Date.now() + 86_400_000) } });
      await prisma.passkey.create({ data: { id: `pk-${userId}${tag}`, userId, publicKey: Buffer.from("x"), algorithm: -7, name: "Phone" } });
    };
    const left = async () => ({
      push: await prisma.pushDevice.count({ where: { userId } }),
      keys: await prisma.apiKey.count({ where: { userId } }),
      calendar: await prisma.calendarFeed.count({ where: { userId } }),
      invites: await prisma.invite.count({ where: { userId } }),
      passkeys: await prisma.passkey.count({ where: { userId } }),
    });
    await plant("a");
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    expect(await actions.resetPasswordWithLink(await linkToken(), NEW_PASSWORD)).toEqual({});
    const line = log.mock.calls.map((c) => String(c[0])).find((l) => l.includes('"event":"account-secured"'));
    log.mockRestore();
    expect(line).toContain('"removed":"1 push device, calendar link, 1 API key, 1 invite"');
    expect(await left()).toEqual({ push: 0, keys: 0, calendar: 0, invites: 0, passkeys: 1 });

    // The address stays, so another link can be asked for.
    await plant("b");
    await ask(username);
    const again = lastLink().searchParams.get("token")!;
    expect(await actions.resetPasswordWithLink(again, "yet another long password", true)).toEqual({});
    expect(await left()).toEqual({ push: 0, keys: 0, calendar: 0, invites: 0, passkeys: 0 });
  });

  it("keeps the password rules", async () => {
    const token = await linkToken();
    expect((await actions.resetPasswordWithLink(token, "short")).error).toMatch(/15 characters/);
    expect((await actions.resetPasswordWithLink(token, `${username} is my name ok`)).error).toBeTruthy();
    expect(await resetLinkAccount(token)).toEqual({ username });
  });

  it("refuses a made-up or broken link", async () => {
    expect(await resetLinkAccount("nonsense")).toBeNull();
    expect((await actions.resetPasswordWithLink(`${userId}.9999999999.forged`, NEW_PASSWORD)).error).toMatch(/run out/);
  });
});
