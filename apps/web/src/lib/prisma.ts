import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { __istagPrisma?: PrismaClient };

export const prisma =
  globalForPrisma.__istagPrisma ??
  new PrismaClient({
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
