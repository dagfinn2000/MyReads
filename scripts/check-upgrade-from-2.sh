#!/usr/bin/env bash
# Checks that a database made by MyReads 2.5 upgrades to this version.
#
#   scripts/check-upgrade-from-2.sh postgresql://user:password@localhost:5432
#
# Makes two scratch databases on that server: one built by 2.5's own
# migrations (taken from the v2.5.0 tag) with a little data put in, then
# upgraded with `npm run db:migrate`; and one new, made by `npm run
# db:migrate` alone. Fails unless both end up with the same tables,
# columns, indexes, keys and types, the data is still there, and settings
# 3.0 no longer reads are brought up to date. Run by CI;
# needs git with the v2.5.0 tag, psql and this checkout's node_modules.
set -euo pipefail

SERVER="${1:?usage: $0 postgresql://user:password@host:port}"
SERVER="${SERVER%/}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OLD="myreads_upgrade_old"
NEW="myreads_upgrade_new"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

sql() { PGOPTIONS="-c client_min_messages=warning" psql "$SERVER/$1" -v ON_ERROR_STOP=1 -qAtc "$2"; }
# Runs a command, showing what it printed only if it failed.
quiet() {
  local out
  if ! out="$("$@" 2>&1)"; then
    echo "$out"
    return 1
  fi
}
for db in "$OLD" "$NEW"; do
  sql postgres "DROP DATABASE IF EXISTS $db"
  sql postgres "CREATE DATABASE $db"
done

echo "[upgrade] building a 2.5 database"
git -C "$ROOT" archive v2.5.0 prisma/migrations prisma/schema.prisma prisma.config.ts | tar -x -C "$WORK"
DATABASE_URL="$SERVER/$OLD" quiet "$ROOT/node_modules/.bin/prisma" migrate deploy --config "$WORK/prisma.config.ts"

# A reader with a book, a shelf and a reading-log entry, as 2.5 left them,
# and one still on settings that 3.0 no longer reads.
sql "$OLD" "
  INSERT INTO \"User\" (id, username, \"passwordHash\", theme, preferences)
    VALUES ('u1', 'reader', 'x', 'dracula', '{\"motion\": \"calm\"}'),
           ('u2', 'old', 'x', 'auto:catppuccin-latte:gruvbox',
            '{\"importTags\": false, \"partThemes\": {\"stats\": \"sea-glass\"}}');
  INSERT INTO \"Book\" (id, \"userId\", title, authors, \"searchText\", \"updatedAt\")
    VALUES ('b1', 'u1', 'Brontë', ARRAY['Anne'], 'bronte anne', now());
  INSERT INTO \"Shelf\" (id, \"userId\", name) VALUES ('s1', 'u1', 'Favourites');
  INSERT INTO \"_BookToShelf\" (\"A\", \"B\") VALUES ('b1', 's1');
  INSERT INTO \"ProgressEntry\" (id, \"bookId\", page, date) VALUES ('p1', 'b1', 40, now());
"

echo "[upgrade] upgrading it, and making a new one"
cd "$ROOT"
DATABASE_URL="$SERVER/$OLD" quiet npm run --silent db:migrate
DATABASE_URL="$SERVER/$NEW" quiet npm run --silent db:migrate

# Everything about the schema that matters, one line each, in a fixed order.
SHAPE="
  -- Place in the table counted afresh: a column dropped by a 2.x migration
  -- leaves a gap in ordinal_position.
  SELECT 'column ' || table_name || '.' || column_name
         || ' #' || row_number() OVER (PARTITION BY table_name ORDER BY ordinal_position) || ' ' || data_type
         || ' ' || udt_name || ' null=' || is_nullable || ' default=' || coalesce(column_default, '-')
    FROM information_schema.columns WHERE table_schema = current_schema() AND table_name <> '_prisma_migrations'
  UNION ALL
  SELECT 'index ' || indexdef FROM pg_indexes WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'
  UNION ALL
  SELECT 'constraint ' || conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid)
    FROM pg_constraint WHERE connamespace = current_schema()::regnamespace
  UNION ALL
  SELECT 'type ' || t.typname || ' ' || string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder)
    FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid GROUP BY t.typname
  UNION ALL
  SELECT 'extension ' || extname FROM pg_extension
  ORDER BY 1"
sql "$OLD" "$SHAPE" >"$WORK/old.txt"
sql "$NEW" "$SHAPE" >"$WORK/new.txt"
if ! diff -u "$WORK/old.txt" "$WORK/new.txt"; then
  echo "[upgrade] FAIL: an upgraded 2.5 database differs from a new one (above: - upgraded, + new)"
  exit 1
fi

DATA="$(sql "$OLD" "
  SELECT count(*) FILTER (WHERE b.title = 'Brontë') || ' ' || count(p.id) || ' ' || count(bs.\"B\")
    FROM \"Book\" b LEFT JOIN \"ProgressEntry\" p ON p.\"bookId\" = b.id
    LEFT JOIN \"_BookToShelf\" bs ON bs.\"A\" = b.id")"
if [ "$DATA" != "1 1 1" ]; then
  echo "[upgrade] FAIL: the 2.5 data didn't come through (book, log entry, shelf: $DATA)"
  exit 1
fi

SETTINGS="$(sql "$OLD" "SELECT theme || ' ' || (preferences - 'motion')::text FROM \"User\" ORDER BY id")"
WANT="$(printf '%s\n' 'dracula {}' 'auto:lilac:dark {"partThemes": {"stats": "porcelain"}, "importTagsMode": "off"}')"
if [ "$SETTINGS" != "$WANT" ]; then
  echo "[upgrade] FAIL: old settings weren't brought up to date:"
  echo "$SETTINGS"
  exit 1
fi

for db in "$OLD" "$NEW"; do sql postgres "DROP DATABASE $db"; done
echo "[upgrade] ok: $(wc -l <"$WORK/new.txt") schema lines match, data and settings kept"
