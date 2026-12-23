#!/usr/bin/env node
/**
 * Gets a database ready for `prisma migrate deploy` under MyReads 3.0. Run
 * first by the container on every start and by `npm run db:migrate`.
 *
 * 3.0 replaced the 38 migrations of MyReads 2.x with a baseline
 * (prisma/migrations/0_baseline and 1_search_trigram) that makes the same
 * database in one go. A database that MyReads 2.5 brought up to date
 * already holds everything the baseline would make, so here the baseline is
 * recorded as applied, as if it had run, and `prisma migrate deploy` goes
 * straight on to the migrations after it. The 2.x rows stay in Prisma's
 * history table: Prisma passes over them, and 2.5 can still start on the
 * database if someone goes back to it.
 *
 *   new, empty database          nothing to do: the baseline makes the tables
 *   baseline already recorded    nothing to do
 *   2.5 database                 the baseline is recorded as applied
 *   database from before 2.5     stops: start 2.5 on it once first
 *   tables but no history        stops: not made by MyReads' migrations
 *
 * Exits 1, saying why, when it stops; the container then doesn't start.
 */
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { databaseUrl } from "./database-url.mjs";

/** Every migration MyReads 2.x had, in order. 2.5.0 has all of them. */
export const LEGACY_MIGRATIONS = [
  "20260712000000_init",
  "20260712150000_series_and_shelves",
  "20260713000000_reading_goal",
  "20260714000000_reading_progress",
  "20260715000000_quotes",
  "20260716000000_reads",
  "20260717000000_progress_log",
  "20260717120000_user_theme",
  "20260719000000_library_view",
  "20260721000000_dedupe_book_tags",
  "20260728000000_token_version",
  "20260728010000_query_indexes",
  "20260728020000_search_trigram",
  "20260728030000_ownership_and_loans",
  "20261011000000_accent_insensitive_search",
  "20261011010000_blank_series_number",
  "20261011020000_preferences",
  "20261012000000_lengths_notes_backups",
  "20261012010000_review_search_text",
  "20261019000000_reading_time",
  "20261020000000_up_next",
  "20261020010000_loan_due_dates",
  "20261020020000_goal_kinds_and_challenges",
  "20261025000000_custom_statuses",
  "20261025120000_book_fields",
  "20261025140000_reading_reminders",
  "20261112000000_book_notes",
  "20261112120000_rating_breakdown",
  "20261112130000_smart_shelves",
  "20261112140000_book_moods",
  "20261112150000_progress_client_id",
  "20261116130000_finish_by",
  "20261116150000_stop_reason",
  "20261117130000_book_stickers",
  "20261123120000_recently_deleted",
  "20261123130000_cover_colour",
  "20261123140000_passkeys",
  "20261123150000_monthly_email",
];

/** The migrations that stand in for all of them, in order. */
export const BASELINE_MIGRATIONS = ["0_baseline", "1_search_trigram"];

const HELP = "See docs/UPGRADING.md.";

/** A migration file's checksum, worked out the way Prisma does it. */
function checksum(migrationsDir, name) {
  const sql = readFileSync(new URL(`${name}/migration.sql`, migrationsDir));
  return createHash("sha256").update(sql).digest("hex");
}

/**
 * Looks at the database behind `db` (a Prisma client) and records the
 * baseline as applied if it is a 2.5 database. Returns what it found:
 * "new", "current" or "upgraded"; throws an Error with the reason when the
 * database can't be upgraded here.
 */
export async function upgradeDatabase(db, migrationsDir) {
  const [{ recorded, tables }] = await db.$queryRawUnsafe(
    `SELECT to_regclass('_prisma_migrations') IS NOT NULL AS recorded,
            to_regclass('"User"') IS NOT NULL AS tables`,
  );
  if (!recorded) {
    if (!tables) return "new";
    throw new Error(
      "This database has MyReads tables but no record of the migrations that made them, " +
        "so it can't be upgraded safely. " +
        HELP,
    );
  }

  const history = await db.$queryRawUnsafe(
    `SELECT migration_name AS name, finished_at IS NOT NULL AND rolled_back_at IS NULL AS done
     FROM _prisma_migrations`,
  );
  // Started under 3.0 (even if it went wrong part way, which is
  // `prisma migrate deploy`'s to report).
  if (history.some((row) => row.name === BASELINE_MIGRATIONS[0])) return "current";

  const applied = new Set(history.filter((row) => row.done).map((row) => row.name));
  const missing = LEGACY_MIGRATIONS.filter((name) => !applied.has(name));
  if (missing.length === LEGACY_MIGRATIONS.length) {
    if (!tables) return "new";
    throw new Error(
      "This database has MyReads tables but no record of the 2.x migrations that made them, " +
        "so it can't be upgraded safely. " +
        HELP,
    );
  }
  if (missing.length > 0) {
    throw new Error(
      `This database was last used by a MyReads older than 2.5.0 (${missing.length} of its ` +
        `${LEGACY_MIGRATIONS.length} updates haven't run, starting with ${missing[0]}). ` +
        "MyReads 3.0 can only upgrade a database that 2.5 has brought up to date: " +
        "start MyReads 2.5.0 on it once, then start 3.0 again. " +
        HELP,
    );
  }

  const rows = BASELINE_MIGRATIONS.map((name) => [randomUUID(), checksum(migrationsDir, name), name]);
  await db.$transaction(async (tx) => {
    // Two copies starting at once record it once.
    await tx.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(hashtext('myreads-upgrade-database'))`);
    const [{ count }] = await tx.$queryRawUnsafe(
      `SELECT count(*)::int AS count FROM _prisma_migrations WHERE migration_name = $1`,
      BASELINE_MIGRATIONS[0],
    );
    if (count > 0) return;
    for (const [id, sum, name] of rows) {
      // As `prisma migrate resolve --applied` writes it: recorded, not run.
      await tx.$executeRawUnsafe(
        `INSERT INTO _prisma_migrations
           (id, checksum, migration_name, started_at, finished_at, applied_steps_count)
         VALUES ($1, $2, $3, now(), now(), 0)`,
        id,
        sum,
        name,
      );
    }
  });
  return "upgraded";
}

async function main() {
  // Imported here so the tests can load this file without a database client.
  const { PrismaPg } = await import("@prisma/adapter-pg");
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl(), connectionTimeoutMillis: 5_000 }),
  });
  try {
    const found = await upgradeDatabase(db, new URL("../prisma/migrations/", import.meta.url));
    if (found === "upgraded") {
      console.log("[myreads] database from MyReads 2.5 recognised: its 2.x migrations now count as the 3.0 baseline");
    }
  } catch (err) {
    console.error(`[myreads] can't upgrade the database: ${err instanceof Error ? err.message : err}`);
    process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
