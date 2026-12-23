#!/usr/bin/env node
/**
 * `myreads`: the server's own command, for the person running it.
 *
 *   docker compose exec app myreads users
 *   docker compose exec app myreads reset-password <username>
 *   docker compose exec app myreads setup-code
 *   docker compose exec app myreads version
 *
 * From source, `npm run myreads -- <command>` does the same.
 *
 * reset-password is the way back in when someone has forgotten their
 * password, the server's owner included, on a server with no mail set up
 * or for an account with no email for resets. It gives the account a new
 * password made here, signs it out everywhere (as changing the password on the
 * Account page does) and writes a line to the security log
 * (lib/security-log.ts).
 */
import { createHmac, randomInt } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { databaseUrl } from "./database-url.mjs";

/** Letters and digits that can't be mistaken for one another when read
 *  out or copied by hand: no 0/o, 1/l/i. */
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/**
 * A password to hand over: five groups of four, such as
 * "k7pm-xq4r-n2wd-h9ft-c3vb". 24 characters, about 99 bits of chance,
 * so it meets the rules for a new password (lib/password-rules.ts) with
 * room to spare.
 */
export function temporaryPassword(pick = randomInt) {
  const groups = [];
  for (let g = 0; g < 5; g++) {
    let group = "";
    for (let c = 0; c < 4; c++) group += ALPHABET[pick(ALPHABET.length)];
    groups.push(group);
  }
  return groups.join("-");
}

/**
 * The setup code a new server's first sign-up asks for: setupCode in
 * src/lib/registration.ts, made the same way from AUTH_SECRET. Null
 * without one.
 */
export function setupCode(secret = process.env.AUTH_SECRET) {
  if (!secret) return null;
  const hex = createHmac("sha256", secret).update("myreads-first-account").digest("hex").slice(0, 16);
  return hex.match(/.{4}/g).join("-");
}

/** How an account can sign in, in words: "password, 2 passkeys". An
 *  account single sign-on made has no password (an empty hash). */
export function signInWays({ passwordHash, passkeys, sso }) {
  const ways = [];
  if (passwordHash) ways.push("password");
  if (passkeys) ways.push(passkeys === 1 ? "passkey" : `${passkeys} passkeys`);
  if (sso) ways.push("single sign-on");
  return ways.join(", ") || "nothing";
}

/** Every account, oldest first, with what the owner may want to know to
 *  tell them apart: no titles, notes or anything else from inside. */
export async function listUsers(db) {
  const users = await db.user.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      username: true,
      createdAt: true,
      passwordHash: true,
      _count: { select: { books: true, passkeys: true, ssoIdentities: true } },
    },
  });
  return users.map((u) => ({
    username: u.username,
    joined: u.createdAt.toISOString().slice(0, 10),
    books: u._count.books,
    signIn: signInWays({ passwordHash: u.passwordHash, passkeys: u._count.passkeys, sso: u._count.ssoIdentities }),
  }));
}

/**
 * Gives `username` a new password and ends every session it has, with
 * what a session alone could have set up: push devices, the calendar link,
 * API keys, open invites and the monthly email, as the app does for any
 * password change (src/lib/secure-account.ts, which this can't load).
 * Returns the password and what went, or null when there is no such
 * account. The hash is made as the app makes it (bcrypt, cost 12).
 */
export async function resetPassword(db, username, { password = temporaryPassword(), hash } = {}) {
  const name = String(username ?? "").trim().toLowerCase();
  if (!name) return null;
  const user = await db.user.findUnique({ where: { username: name }, select: { id: true } });
  if (!user) return null;
  const bcrypt = hash ? null : (await import("bcryptjs")).default;
  const passwordHash = hash ? await hash(password) : await bcrypt.hash(password, 12);
  const removed = await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash, tokenVersion: { increment: 1 } },
    });
    const where = { userId: user.id };
    const push = await tx.pushDevice.deleteMany({ where });
    const calendar = await tx.calendarFeed.deleteMany({ where });
    const keys = await tx.apiKey.deleteMany({ where });
    const invites = await tx.invite.deleteMany({ where });
    const row = await tx.user.findUnique({ where: { id: user.id }, select: { preferences: true } });
    const prefs = row?.preferences && typeof row.preferences === "object" && !Array.isArray(row.preferences) ? row.preferences : {};
    const monthly = prefs.monthlyEmail === true || (typeof prefs.emailAddress === "string" && prefs.emailAddress !== "");
    if (monthly) {
      await tx.user.update({
        where: { id: user.id },
        data: { preferences: { ...prefs, monthlyEmail: false, emailAddress: "" } },
      });
    }
    return [
      push.count && `${push.count} push ${push.count === 1 ? "device" : "devices"}`,
      calendar.count && "calendar link",
      keys.count && `${keys.count} API ${keys.count === 1 ? "key" : "keys"}`,
      invites.count && `${invites.count} ${invites.count === 1 ? "invite" : "invites"}`,
      monthly && "monthly email",
    ].filter(Boolean);
  });
  return { id: user.id, username: name, password, removed: removed.length ? removed.join(", ") : "nothing else" };
}

/** The line the security log gets, in its own format (lib/security-log.ts). */
export function securityLine(event, details, now = new Date()) {
  const record = { time: now.toISOString(), level: "info", kind: "security", event };
  for (const [key, value] of Object.entries(details)) {
    if (typeof value === "string" && value) record[key] = value.replace(/[\u0000-\u001f\u007f]/g, "?").slice(0, 200);
  }
  return JSON.stringify(record);
}

/**
 * Writes `line` to the server's own log too, where `docker compose logs
 * app` reads it: this command runs beside the server, so its output only
 * reaches the terminal it was typed in. In the container the server is
 * process 1. Elsewhere, or when that can't be written, the terminal has to
 * do.
 */
function toServerLog(line) {
  try {
    appendFileSync("/proc/1/fd/1", line + "\n");
  } catch {
    // Not in the container, or not allowed: the line was printed already.
  }
}

/** Lines of a table with columns padded to fit. */
export function table(rows, columns) {
  const widths = columns.map(([key, title]) => Math.max(title.length, ...rows.map((r) => String(r[key]).length)));
  const line = (cells) =>
    cells
      .map((cell, i) => (i === cells.length - 1 ? cell : cell.padEnd(widths[i])))
      .join("  ")
      .trimEnd();
  return [line(columns.map(([, title]) => title)), ...rows.map((r) => line(columns.map(([key]) => String(r[key]))))];
}

const HELP = `The MyReads server's own command.

  myreads users                      List every account on this server.
  myreads reset-password <username>  Give an account a new password, for
                                     someone who has forgotten theirs.
  myreads setup-code                 Show the code a new server's first
                                     sign-up asks for.
  myreads version                    Say which version this is.

With Docker, put "docker compose exec app" in front, in the folder with
docker-compose.yml. From source, run "npm run myreads -- <command>".`;

function version() {
  try {
    return JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
  } catch {
    return "unknown";
  }
}

async function withDatabase(work) {
  // Imported here so the tests can load this file without a database client.
  const { PrismaPg } = await import("@prisma/adapter-pg");
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl(), connectionTimeoutMillis: 5_000 }),
  });
  try {
    return await work(db);
  } finally {
    await db.$disconnect();
  }
}

/**
 * Runs one command and answers its exit code.
 * @param {string[]} args
 * @param {{ log: (text: string) => void, error: (text: string) => void }} [out]
 */
export async function main(args, out = console) {
  const [command, ...rest] = args;
  switch (command) {
    case undefined:
    case "help":
    case "--help":
    case "-h":
      out.log(HELP);
      return 0;

    case "version":
    case "--version":
      out.log(`MyReads ${version()}`);
      return 0;

    case "users": {
      const users = await withDatabase(listUsers);
      if (users.length === 0) {
        out.log('No accounts yet. The first one needs the setup code: "myreads setup-code" shows it.');
        return 0;
      }
      const lines = table(users, [
        ["username", "Username"],
        ["joined", "Joined"],
        ["books", "Books"],
        ["signIn", "Signs in with"],
      ]);
      out.log(lines.join("\n"));
      out.log(`\n${users.length} ${users.length === 1 ? "account" : "accounts"}.`);
      return 0;
    }

    case "setup-code": {
      const code = setupCode();
      if (!code) {
        out.error("AUTH_SECRET isn't set here, so there's no setup code to show.");
        return 1;
      }
      const any = await withDatabase((db) => db.user.findFirst({ select: { id: true } }));
      out.log(
        any
          ? "This server has accounts already, so sign-up doesn't ask for the setup code."
          : `The setup code for the first account is ${code}. Enter it on the sign-up page.`,
      );
      return 0;
    }

    case "reset-password": {
      const username = rest[0];
      if (!username || rest.length > 1) {
        out.error('Say whose password to reset: myreads reset-password <username>\n"myreads users" lists them.');
        return 2;
      }
      const reset = await withDatabase((db) => resetPassword(db, username));
      if (!reset) {
        out.error(`There's no account called "${username}". "myreads users" lists them.`);
        return 1;
      }
      const lines = [
        securityLine("password-reset", { userId: reset.id, username: reset.username, method: "server command" }),
        securityLine("account-secured", { userId: reset.id, username: reset.username, removed: reset.removed }),
      ];
      for (const line of lines) {
        out.log(line);
        toServerLog(line);
      }
      out.log(`
${reset.username}'s new password:

    ${reset.password}

Give it to them, and ask them to choose their own with Change password
on the Account page. Every browser they were signed in on has been
signed out. Also turned off, in case someone else had set them up:
${reset.removed}.

After many wrong tries, signing in can stay locked for up to 15 minutes.
"docker compose restart app" ends that at once.`);
      return 0;
    }

    default:
      out.error(`"${command}" isn't a MyReads command.\n\n${HELP}`);
      return 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (err) {
    // Prisma's messages open with which call failed; the reason is last.
    const lines = (err instanceof Error ? err.message : String(err)).split("\n").map((l) => l.trim());
    const message = lines.filter(Boolean).pop() ?? "it doesn't say why";
    console.error(`MyReads couldn't do that. ${message}`);
    if (/connect|ECONNREFUSED|database/i.test(message)) {
      console.error("Is the database running? \"docker compose ps\" shows whether it is.");
    }
    process.exitCode = 1;
  }
}
