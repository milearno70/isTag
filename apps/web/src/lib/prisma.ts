import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const globalForPrisma = globalThis as unknown as { __istagPrisma?: PrismaClient };

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL ?? "postgresql://istag:istag_dev_password@127.0.0.1:5432/istag_db",
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

export const prisma =
  globalForPrisma.__istagPrisma ??
  new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.__istagPrisma = prisma;
}

export function isPrismaPersistenceEnabled(): boolean {
  const databaseConfigured = Boolean(process.env.DATABASE_URL?.trim());
  const persistenceEnabled = process.env.PRISMA_PERSISTENCE === "true";

  // Production must never silently fall back to demo/mock persistence.
  if (process.env.NODE_ENV === "production" && (!databaseConfigured || !persistenceEnabled)) {
    throw new Error("Production requires DATABASE_URL and PRISMA_PERSISTENCE=true.");
  }

  return databaseConfigured && persistenceEnabled;
}
