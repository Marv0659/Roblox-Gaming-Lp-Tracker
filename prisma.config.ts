import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

// Prisma no longer reads .env by itself. Variables that are already set win over the file,
// so the test database and Vercel keep their own DATABASE_URL.
if (existsSync(".env")) process.loadEnvFile();

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Empty when unset: `prisma generate` needs no database, and must work without one.
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
