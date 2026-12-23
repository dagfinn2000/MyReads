#!/bin/sh
# Applies pending Prisma migrations, then starts the standalone Next server.
# docker-compose gates this container on the db healthcheck, so the database
# is reachable by the time we get here; if a migration still fails the
# container exits and `restart: unless-stopped` retries.
set -e

# An empty AUTH_URL (an `AUTH_URL=` line left blank in .env) would make
# Auth.js stop trusting the request's host and refuse every sign-in, so
# treat it as unset.
if [ -z "${AUTH_URL:-}" ]; then
  unset AUTH_URL
fi

# Where the database is: DATABASE_URL, or made from the POSTGRES_* values
# that docker-compose passes, with the password encoded (an @ or / in it
# would break an address pasted together by hand).
DATABASE_URL="$(node scripts/app-database-role.mjs --url)"
export DATABASE_URL

echo "[myreads] applying database migrations…"
# A database from MyReads 2.5 gets its 2.x migrations counted as the 3.0
# baseline first; one from before 2.5 stops here, saying what to do
# (docs/UPGRADING.md).
node scripts/upgrade-database.mjs
prisma migrate deploy --config /app/prisma.config.ts

# Housekeeping: drop expired third-party metadata lookups. Cheap, and the
# only thing that ever removes them. Never fatal — the script swallows its
# own errors so a hiccup here can't stop the app from starting.
node scripts/prune-metadata-cache.mjs || true

# The server itself connects as a plain role that can only read and change
# MyReads' rows, not as the superuser Postgres's image makes POSTGRES_USER
# (scripts/app-database-role.mjs). The migrations above, and the `myreads`
# command, still use the user above.
DATABASE_URL="$(node scripts/app-database-role.mjs)"
export DATABASE_URL

echo "[myreads] starting server on :${PORT:-3000}"
exec node server.js
