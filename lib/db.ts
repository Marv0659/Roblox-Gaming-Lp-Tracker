import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient };

/**
 * Prisma 7 connects through the `pg` driver, which skips the pool settings Prisma used to read
 * from DATABASE_URL, so they are passed on here.
 */
function createAdapter() {
  const connectionString = process.env.DATABASE_URL ?? "";
  const params = URL.canParse(connectionString) ? new URL(connectionString).searchParams : new URLSearchParams();
  const number = (name: string) => Number(params.get(name)) || undefined;
  return new PrismaPg(
    {
      connectionString,
      max: number("connection_limit"),
      // `pg` would otherwise wait forever. 10 seconds leaves room for Neon to wake up.
      connectionTimeoutMillis: (number("connect_timeout") ?? 10) * 1000,
    },
    { schema: params.get("schema") ?? undefined },
  );
}

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter: createAdapter(),
    log:
      process.env.NODE_ENV === "development"
        ? ["query", "error", "warn"]
        : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
