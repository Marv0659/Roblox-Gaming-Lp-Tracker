// Fills the throwaway database. A file of its own, run through vite-node: the Prisma client is
// TypeScript, which plain node can't load.
import "./quiet-database";
import { prisma } from "@/lib/db";
import { seed } from "./test-data.mjs";

await seed(prisma);
await prisma.$disconnect();
