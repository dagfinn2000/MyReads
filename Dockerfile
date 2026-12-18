# ---------------------------------------------------------------------------
# MyReads — multi-stage build
#   builder → npm ci with the lockfile, prisma generate, next build
#             (standalone output)
#   runner  → minimal Alpine image: standalone server + prisma CLI for
#             running migrations on startup
#
# Built for speed on a rebuild, which is what `git pull` and
# `docker compose up -d --build` do on every update:
#   - npm's download cache and Next's build cache are BuildKit cache mounts
#     that outlive each build, so a dependency update fetches only the
#     packages that changed and a code change recompiles only what changed.
#   - Each step comes after only the files it needs, so a code change starts
#     at `next build`, and a change to the docs or the tests (see
#     .dockerignore) rebuilds nothing.
#   - The runner copies the server's node_modules in a layer of their own,
#     which a code change leaves as it was.
# Cache mounts need BuildKit, which Docker Compose v2 always uses (and plain
# `docker build` too, since Docker 23). `docker builder prune` empties them.
# ---------------------------------------------------------------------------

FROM node:22-alpine AS base
# openssl is required by Prisma's migration engine on linux-musl
RUN apk add --no-cache openssl

FROM base AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
# Dummy values so build-time page-data collection never trips on missing env;
# nothing here is baked into the bundle (no NEXT_PUBLIC_ vars in this app).
ENV DATABASE_URL="postgresql://build:build@localhost:5432/build"
ENV AUTH_SECRET="build-time-dummy-secret"

# Installed in the build stage itself rather than in a stage of its own: a
# separate stage meant copying all of node_modules (over 1 GB, some 44,000
# files) from one to the other on every fresh build.
COPY package.json package-lock.json ./
RUN --mount=type=cache,id=myreads-npm,target=/root/.npm \
    npm ci --no-audit --no-fund --prefer-offline

COPY prisma/schema.prisma ./prisma/
COPY prisma.config.ts ./
RUN npx prisma generate

COPY . .
# Next's type check is over half of `next build`'s time and changes nothing
# in what is built; CI type-checks every change before it reaches main
# (next.config.ts reads this). Pass --build-arg MYREADS_SKIP_TYPE_CHECK=0 to
# check here as well.
ARG MYREADS_SKIP_TYPE_CHECK=1
# The standalone server's node_modules move out of the bundle, so that the
# runner can copy them as a layer of their own.
RUN --mount=type=cache,id=myreads-next-cache,target=/app/.next/cache,sharing=locked \
    npx next build && \
    mv .next/standalone/node_modules .next/standalone-node_modules

FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    COVERS_DIR=/app/data/covers

# Prisma CLI (with its engines) so the entrypoint can `prisma migrate deploy`.
#
# Copying node_modules/prisma from the builder stage instead was tried, to
# avoid fetching the CLI twice, and reverted after testing the built image:
# the CLI is not self-contained. node_modules/.bin/prisma is a symlink that
# COPY dereferences, stranding it from the .wasm files it loads relative to
# its own path; and @prisma/config pulls transitive dependencies that live
# outside both `prisma` and `@prisma`. Copying the full closure would break
# silently on any Prisma release that adds a dependency, and only a container
# run would reveal it. Not worth ~50 MB. npm's cache mount is shared with the
# builder stage, so this usually downloads nothing.
RUN --mount=type=cache,id=myreads-npm,target=/root/.npm \
    npm install -g --no-audit --no-fund --prefer-offline prisma@7.10.1

# The covers and backups volumes start out as copies of these folders,
# owner included, so the app's own user can write to both. That and Next's
# cache of resized images are all it may write: the app's code below
# stays root's, readable but not writable by the user it runs as, so a
# server process that was ever tricked into writing files couldn't change
# its own code.
RUN addgroup -S nodejs -g 1001 && adduser -S nextjs -u 1001 -G nodejs && \
    mkdir -p /app/data/covers /app/data/backups /app/.next/cache && \
    chown -R nextjs:nodejs /app/data /app/.next/cache
# The server's own command, `myreads` (scripts/myreads.mjs), so that
# `docker compose exec app myreads users` works from any folder.
RUN printf '#!/bin/sh\nexec node /app/scripts/myreads.mjs "$@"\n' > /usr/local/bin/myreads && \
    chmod 755 /usr/local/bin/myreads

# Everything that doesn't come out of `next build` first, straight from the
# source, so these layers stay cached while the app's code changes.
COPY --chmod=755 docker-entrypoint.sh ./
COPY prisma ./prisma
COPY prisma.config.ts ./
# Housekeeping scripts run by the entrypoint (metadata cache prune) and by
# hand (orphaned cover prune), and the server's own command, `myreads`.
# They resolve @prisma/client, @prisma/adapter-pg and bcryptjs out of the
# standalone bundle's node_modules.
COPY scripts ./scripts
# Standalone output deliberately omits public/ — without this copy the PWA
# icons 404 in production and Android silently ignores the manifest.
COPY public ./public

# The server's node_modules, then the rest of the standalone bundle. A code
# change usually leaves the first layer identical, and so cached.
COPY --from=builder /app/.next/standalone-node_modules ./node_modules
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000

ENTRYPOINT ["./docker-entrypoint.sh"]
