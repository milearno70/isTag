import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

export function createE2ePrismaClient() {
  const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL ?? "",
    max: 5,
    connectionTimeoutMillis: 5_000,
  });

  return new PrismaClient({ adapter });
}
