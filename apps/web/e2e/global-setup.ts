import { PrismaClient } from "@prisma/client";
import crypto from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { FullConfig } from "@playwright/test";

const prisma = new PrismaClient();
const authDirectory = path.resolve(process.cwd(), "apps/web/e2e/.auth");

const accounts = [
  { name: "customer", phone: "+994501234567" },
  { name: "partner", phone: "+994502223344" },
  { name: "admin", phone: "+994509990000" },
] as const;

export default async function globalSetup(_config: FullConfig) {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Playwright E2E session seeding is forbidden in production.");
  }
  if (process.env.PRISMA_PERSISTENCE !== "true" || !process.env.DATABASE_URL) {
    throw new Error("E2E requires PRISMA_PERSISTENCE=true and a dedicated DATABASE_URL.");
  }

  await mkdir(authDirectory, { recursive: true });
  try {
    for (const account of accounts) {
      const user = await prisma.user.findUnique({ where: { phone: account.phone } });
      if (!user) {
        throw new Error(`Missing seeded ${account.name} account. Run prisma db seed before Playwright.`);
      }
      const token = crypto.randomUUID();
      const tokenHash = crypto.createHash("sha256").update(token, "utf8").digest("hex");
      await prisma.session.create({
        data: {
          tokenHash,
          userId: user.id,
          expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      });

      await writeFile(
        path.join(authDirectory, `${account.name}.json`),
        JSON.stringify({
          cookies: [{
            name: "session",
            value: token,
            domain: "127.0.0.1",
            path: "/",
            expires: Math.floor(Date.now() / 1000) + 3600,
            httpOnly: true,
            secure: false,
            sameSite: "Lax",
          }],
          origins: [],
        }, null, 2),
        { mode: 0o600 },
      );
    }
  } finally {
    await prisma.$disconnect();
  }
}
