import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  // An empty fallback allows `prisma generate` during builds that do not
  // connect to PostgreSQL. Migrate commands still require DATABASE_URL.
  engine: "classic",
  datasource: {
    url: process.env.DATABASE_URL ?? "",
  },
});
