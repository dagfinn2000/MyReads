import { randomBytes } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { appRoleName, appRoleStatements, withLogin } from "../../scripts/app-database-role.mjs";

/**
 * The plain role the Docker image's server runs as
 * (scripts/app-database-role.mjs), against a real database: it reads and
 * changes MyReads' rows, and a request that slipped its own SQL in could
 * do nothing more. As Postgres's image's POSTGRES_USER, a superuser, it
 * could read the database machine's files and run programs there.
 */

let app: PrismaClient;
let database: string;

beforeAll(async () => {
  const [me] = await prisma.$queryRawUnsafe<{ database: string; super: boolean }[]>(
    "SELECT current_database() AS database, (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS super",
  );
  database = me.database;
  expect(me.super).toBe(true); // as in Postgres's image
  const password = randomBytes(32).toString("base64url");
  for (const sql of appRoleStatements(appRoleName(database), password, database)) await prisma.$executeRawUnsafe(sql);
  app = new PrismaClient({
    adapter: new PrismaPg({ connectionString: withLogin(process.env.DATABASE_URL!, appRoleName(database), password) }),
  });
});

afterAll(async () => {
  await app?.$disconnect();
});

describe("the server's database role", () => {
  it("is no superuser, and can't make roles or databases", async () => {
    const [role] = await app.$queryRawUnsafe<Record<string, unknown>[]>(
      "SELECT current_user AS name, rolsuper, rolcreaterole, rolcreatedb, rolbypassrls FROM pg_roles WHERE rolname = current_user",
    );
    expect(role).toEqual({
      name: appRoleName(database),
      rolsuper: false,
      rolcreaterole: false,
      rolcreatedb: false,
      rolbypassrls: false,
    });
  });

  it("reads and changes rows", async () => {
    const user = await app.user.create({ data: { username: `role-${Date.now()}-${Math.random()}`, passwordHash: "x" } });
    await app.book.create({ data: { userId: user.id, title: "T", searchText: "t" } });
    expect(await app.book.count({ where: { userId: user.id } })).toBe(1);
    await app.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${user.id}))`;
    });
    await app.user.delete({ where: { id: user.id } });
  });

  it("can't run programs, read files, change tables or say which migrations ran", async () => {
    const refused = (sql: string) => app.$executeRawUnsafe(sql).then(() => "ran", (e: Error) => e.message);
    expect(await refused("COPY (SELECT 1) TO PROGRAM 'id'")).toMatch(/permission denied|must be superuser/i);
    expect(await refused("SELECT pg_read_file('/etc/passwd')")).toMatch(/permission denied/i);
    expect(await refused('CREATE TABLE "planted" (x int)')).toMatch(/permission denied/i);
    expect(await refused('ALTER TABLE "User" ADD COLUMN "planted" int')).toMatch(/must be owner|permission denied/i);
    expect(await refused('DROP TABLE "Book"')).toMatch(/must be owner|permission denied/i);
    expect(await refused(`DELETE FROM "_prisma_migrations"`)).toMatch(/permission denied/i);
    expect(await refused("CREATE ROLE planted SUPERUSER")).toMatch(/permission denied/i);
  });
});
