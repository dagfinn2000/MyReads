import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { storableWriteArgs } from "@/lib/storable-text";

/**
 * A Prisma client for DATABASE_URL, talking to Postgres through the `pg`
 * driver. Connecting gives up after 5 seconds, as Prisma 6 did, rather than
 * waiting forever for a database that isn't there.
 */
export function createPrisma(url = process.env.DATABASE_URL): PrismaClient {
  const client = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, connectionTimeoutMillis: 5_000 }) });
  // Every write leaves out the characters Postgres can't keep
  // (lib/storable-text.ts). The extended client does all a plain one does,
  // transactions included, so it keeps the plain client's type.
  return client.$extends({
    query: {
      $allModels: {
        $allOperations({ operation, args, query }) {
          return query(WRITES.has(operation) ? storableWriteArgs(args) : args);
        },
      },
    },
  }) as unknown as PrismaClient;
}

const WRITES = new Set([
  "create",
  "createMany",
  "createManyAndReturn",
  "update",
  "updateMany",
  "updateManyAndReturn",
  "upsert",
]);

/**
 * Prisma client singleton. Next.js hot-reload re-evaluates modules in dev,
 * which would otherwise spawn a new connection pool on every change — so the
 * instance is stashed on globalThis outside production.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? createPrisma();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
