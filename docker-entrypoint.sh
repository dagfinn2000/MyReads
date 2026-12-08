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

echo "[myreads] applying database migrations…"
prisma migrate deploy --config /app/prisma.config.ts

# Housekeeping: drop expired third-party metadata lookups. Cheap, and the
# only thing that ever removes them. Never fatal — the script swallows its
# own errors so a hiccup here can't stop the app from starting.
node scripts/prune-metadata-cache.mjs || true

echo "[myreads] starting server on :${PORT:-3000}"
exec node server.js
