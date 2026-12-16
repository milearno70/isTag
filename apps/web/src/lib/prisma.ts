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
  return Boolean(process.env.DATABASE_URL?.trim()) && process.env.PRISMA_PERSISTENCE === "true";
}
