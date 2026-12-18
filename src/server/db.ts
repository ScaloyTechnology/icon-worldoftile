import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
const globalForDb = globalThis as unknown as { iconPrisma?: PrismaClient };

function boundedInteger(value: string | undefined, fallback: number, minimum: number, maximum: number) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= minimum && parsed <= maximum ? parsed : fallback;
}

export function getDb() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not configured");
  if (!globalForDb.iconPrisma) {
    globalForDb.iconPrisma = new PrismaClient({ adapter: new PrismaPg({
      connectionString: process.env.DATABASE_URL,
      max: boundedInteger(process.env.DATABASE_POOL_MAX, 5, 1, 20),
      // The driver applies this to connection setup and pool acquisition.
      // Allow cold/remote databases more than the previous five seconds,
      // while keeping failures bounded and avoiding connection retry storms.
      connectionTimeoutMillis: boundedInteger(process.env.DATABASE_CONNECTION_TIMEOUT_MS, 15000, 1000, 60000),
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
    }) });
  }
  return globalForDb.iconPrisma;
}
