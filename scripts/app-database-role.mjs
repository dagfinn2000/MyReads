#!/usr/bin/env node
/**
 * The database role the server runs as, set up on every start by the
 * container entrypoint, after the migrations.
 *
 * Postgres's own image makes POSTGRES_USER a superuser, and the server used
 * to run as it: a hole that let a request run its own SQL would then have
 * let it read the database machine's files and run programs there. So the
 * server runs as a plain role instead, `<database>_app`, that may only read
 * and change the rows of MyReads' tables. The migrations, the housekeeping
 * scripts and the `myreads` command still connect as POSTGRES_USER.
 *
 * `--url` prints only the address the migrations use (database-url.mjs).
 *
 * The role's password is made from the one the migrations connect with,
 * so there is nothing more to configure or keep, and every container of
 * one server agrees on it (a `docker compose run` beside the running
 * server mustn't lock it out). Knowing it tells nothing about that one.
 * It's set again on every start, so it follows a change of POSTGRES_PASSWORD.
 * Prints the address the server should use: the
 * plain role's, or the one it was given when the user it connects as is no
 * superuser already (a database run elsewhere), when DATABASE_APP_ROLE is
 * off, or when the role can't be set up (with a warning, rather than a
 * server that won't start).
 */
import { createHmac, randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { databaseUrl } from "./database-url.mjs";

/** The plain role's name for a database: `<database>_app`, as Postgres
 *  allows a name (63 bytes). */
export function appRoleName(database) {
  return `${database}_app`.slice(0, 63);
}

/** The statements that make `role` a plain login role able to read and
 *  change MyReads' rows and nothing more. `password` is base64url, so it
 *  needs no quoting beyond its own quotes. */
export function appRoleStatements(role, password, database) {
  if (!/^[A-Za-z0-9_-]+$/.test(password)) throw new Error("unexpected password characters");
  const ident = (name) => `"${name.replaceAll('"', '""')}"`;
  const r = ident(role);
  const literal = role.replaceAll("'", "''");
  return [
    `DO $$ BEGIN
       IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${literal}') THEN
         CREATE ROLE ${r};
       END IF;
     END $$`,
    `ALTER ROLE ${r} WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT PASSWORD '${password}'`,
    `GRANT CONNECT ON DATABASE ${ident(database)} TO ${r}`,
    `GRANT USAGE ON SCHEMA public TO ${r}`,
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${r}`,
    `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${r}`,
    // Which migrations have run is the migrations' to write, not the server's.
    `REVOKE INSERT, UPDATE, DELETE ON "_prisma_migrations" FROM ${r}`,
  ];
}

/** The plain role's password, made from the password of the address the
 *  migrations use (or AUTH_SECRET, for a database that takes none). */
export function appRolePassword(url, role, authSecret = process.env.AUTH_SECRET) {
  const key = decodeURIComponent(new URL(url).password) || authSecret;
  if (!key) return randomBytes(32).toString("base64url");
  return createHmac("sha256", key).update(`myreads database role ${role}`).digest("base64url");
}

/** `url` with another user name and password. */
export function withLogin(url, user, password) {
  const out = new URL(url);
  out.username = encodeURIComponent(user);
  out.password = encodeURIComponent(password);
  return out.toString();
}

async function main() {
  const url = databaseUrl();
  if (!url) {
    console.error("[myreads] no DATABASE_URL, and no POSTGRES_PASSWORD to make one from");
    process.exit(1);
  }
  // Only the address (scripts/database-url.mjs), for the entrypoint.
  if (process.argv.includes("--url")) {
    process.stdout.write(url);
    return;
  }
  const say = (line) => console.error(`[myreads] ${line}`);
  if (/^(off|false|0|no)$/i.test(process.env.DATABASE_APP_ROLE ?? "")) {
    say("DATABASE_APP_ROLE is off: the server connects as the database user it was given");
    process.stdout.write(url);
    return;
  }

  const { PrismaPg } = await import("@prisma/adapter-pg");
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, connectionTimeoutMillis: 5_000 }) });
  try {
    const [me] = await db.$queryRawUnsafe(
      "SELECT current_database() AS database, (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS super",
    );
    if (!me.super) {
      say("the database user isn't a superuser: the server connects as it");
      process.stdout.write(url);
      return;
    }
    const role = appRoleName(me.database);
    const password = appRolePassword(url, role);
    await db.$transaction(appRoleStatements(role, password, me.database).map((sql) => db.$executeRawUnsafe(sql)));
    say(`the server connects as ${role}, a plain role that can only read and change MyReads' rows`);
    process.stdout.write(withLogin(url, role, password));
  } catch (err) {
    say(`warning: couldn't set up the plain database role (${err.message}); the server connects as the database user it was given`);
    process.stdout.write(url);
  } finally {
    await db.$disconnect();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
