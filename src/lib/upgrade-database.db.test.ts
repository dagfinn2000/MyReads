import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createPrisma, prisma } from "@/lib/prisma";
import {
  BASELINE_MIGRATIONS,
  LEGACY_MIGRATIONS,
  upgradeDatabase,
} from "../../scripts/upgrade-database.mjs";

/**
 * The step that lets a MyReads 2.5 database carry on under 3.0's baseline
 * (scripts/upgrade-database.mjs), tried on each kind of database it can
 * meet. Each test builds its database in a schema of its own, which a
 * second client sees as the whole database through its search_path.
 */

const SCHEMA = "upgrade_test";
const url = new URL(process.env.DATABASE_URL!);
url.searchParams.set("options", `-c search_path=${SCHEMA}`);
const db = createPrisma(url.toString());
const migrationsDir = pathToFileURL(path.resolve(__dirname, "../../prisma/migrations") + "/");

/** Prisma's own history table, as `prisma migrate deploy` makes it. */
async function makeHistory(rows: { name: string; done?: boolean; rolledBack?: boolean }[]) {
  await db.$executeRawUnsafe(`
    CREATE TABLE _prisma_migrations (
      id VARCHAR(36) PRIMARY KEY NOT NULL,
      checksum VARCHAR(64) NOT NULL,
      finished_at TIMESTAMPTZ,
      migration_name VARCHAR(255) NOT NULL,
      logs TEXT,
      rolled_back_at TIMESTAMPTZ,
      started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      applied_steps_count INTEGER NOT NULL DEFAULT 0
    )`);
  for (const [i, row] of rows.entries()) {
    await db.$executeRawUnsafe(
      `INSERT INTO _prisma_migrations (id, checksum, migration_name, finished_at, rolled_back_at, applied_steps_count)
       VALUES ($1, 'x', $2, $3, $4, 1)`,
      `row-${i}`,
      row.name,
      row.done === false ? null : new Date(),
      row.rolledBack ? new Date() : null,
    );
  }
}

const makeTables = () => db.$executeRawUnsafe(`CREATE TABLE "User" (id TEXT PRIMARY KEY)`);

const history = () =>
  db.$queryRawUnsafe<{ migration_name: string; checksum: string; applied_steps_count: number }[]>(
    `SELECT migration_name, checksum, applied_steps_count FROM _prisma_migrations ORDER BY migration_name`,
  );

const all = () => LEGACY_MIGRATIONS.map((name) => ({ name }));

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  await prisma.$executeRawUnsafe(`CREATE SCHEMA ${SCHEMA}`);
});

afterAll(async () => {
  await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  await db.$disconnect();
});

describe("upgradeDatabase", () => {
  it("leaves a new, empty database to the baseline", async () => {
    expect(await upgradeDatabase(db, migrationsDir)).toBe("new");
    await makeHistory([]);
    expect(await upgradeDatabase(db, migrationsDir)).toBe("new");
    expect(await history()).toEqual([]);
  });

  it("records the baseline as applied on a 2.5 database, with Prisma's checksums", async () => {
    await makeHistory(all());
    await makeTables();
    expect(await upgradeDatabase(db, migrationsDir)).toBe("upgraded");

    const rows = await history();
    // The 2.x rows stay, so 2.5 can still start on it.
    expect(rows).toHaveLength(LEGACY_MIGRATIONS.length + BASELINE_MIGRATIONS.length);
    for (const name of BASELINE_MIGRATIONS) {
      const sql = readFileSync(path.resolve(__dirname, `../../prisma/migrations/${name}/migration.sql`));
      expect(rows.find((r) => r.migration_name === name)).toEqual({
        migration_name: name,
        checksum: createHash("sha256").update(sql).digest("hex"),
        applied_steps_count: 0,
      });
    }

    // Once is enough.
    expect(await upgradeDatabase(db, migrationsDir)).toBe("current");
    expect(await history()).toHaveLength(rows.length);
  });

  it("records it once when two start together", async () => {
    await makeHistory(all());
    await makeTables();
    const other = createPrisma(url.toString());
    try {
      const found = await Promise.all([upgradeDatabase(db, migrationsDir), upgradeDatabase(other, migrationsDir)]);
      expect(found).toContain("upgraded");
    } finally {
      await other.$disconnect();
    }
    const baseline = (await history()).filter((r) => r.migration_name === BASELINE_MIGRATIONS[0]);
    expect(baseline).toHaveLength(1);
  });

  it("refuses a database from before 2.5, naming the first update it lacks", async () => {
    await makeHistory(all().slice(0, -2));
    await makeTables();
    await expect(upgradeDatabase(db, migrationsDir)).rejects.toThrow(
      /older than 2\.5\.0 \(2 of its 38 updates haven't run, starting with 20261123140000_passkeys\).*start MyReads 2\.5\.0 on it once/,
    );
    expect(await history()).toHaveLength(LEGACY_MIGRATIONS.length - 2);
  });

  it("counts an update that failed or was rolled back as not run", async () => {
    await makeHistory([
      ...all().slice(0, -1),
      { name: LEGACY_MIGRATIONS.at(-1)!, done: false },
    ]);
    await makeTables();
    await expect(upgradeDatabase(db, migrationsDir)).rejects.toThrow(/1 of its 38/);

    await prisma.$executeRawUnsafe(`DROP SCHEMA ${SCHEMA} CASCADE; `);
    await prisma.$executeRawUnsafe(`CREATE SCHEMA ${SCHEMA}`);
    await makeHistory([...all().slice(0, -1), { name: LEGACY_MIGRATIONS.at(-1)!, rolledBack: true }]);
    await makeTables();
    await expect(upgradeDatabase(db, migrationsDir)).rejects.toThrow(/1 of its 38/);
  });

  it("accepts an update that failed once and then ran", async () => {
    await makeHistory([...all(), { name: LEGACY_MIGRATIONS[12], rolledBack: true }]);
    await makeTables();
    expect(await upgradeDatabase(db, migrationsDir)).toBe("upgraded");
  });

  it("refuses tables with no record of the migrations that made them", async () => {
    await makeTables();
    await expect(upgradeDatabase(db, migrationsDir)).rejects.toThrow(/no record/);
    await makeHistory([]);
    await expect(upgradeDatabase(db, migrationsDir)).rejects.toThrow(/no record/);
  });

  it("leaves a baseline that went wrong part way to prisma migrate deploy", async () => {
    await makeHistory([{ name: BASELINE_MIGRATIONS[0], done: false }]);
    await makeTables();
    expect(await upgradeDatabase(db, migrationsDir)).toBe("current");
  });
});
