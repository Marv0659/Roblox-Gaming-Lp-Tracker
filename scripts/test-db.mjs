// Starts a throwaway in-memory Postgres with made-up players and games, then runs a command
// against it: `node scripts/test-db.mjs next dev -p 3200`. Nothing is kept when it stops.
// DATABASE_URL and the secrets are replaced here, so the values in .env are never used.
import { spawn } from "node:child_process";
import net from "node:net";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const freePort = () =>
  new Promise((resolve, reject) => {
    const s = net.createServer().once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

const port = await freePort();
const db = await PGlite.create();
// The app pools its connections, and the socket server takes only one unless told otherwise.
const server = new PGLiteSocketServer({ db, port, host: "127.0.0.1", maxConnections: 20 });
await server.start();

const url = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?sslmode=disable&connection_limit=1`;
const env = {
  ...process.env,
  DATABASE_URL: url,
  RIOT_API_KEY: "test-key-that-does-not-work",
  CRON_SECRET: "test-cron-secret",
  LAST_HOPE_PLAYER_ID: "test-player-4",
};

/** Runs a file from node_modules directly, so stopping it works the same on Windows. */
const run = (file, args, stdio = "inherit") =>
  new Promise((resolve) => {
    const child = spawn(process.execPath, [file, ...args], { env, stdio });
    for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
    child.on("exit", (code) => resolve(code ?? 1));
  });

const bins = {
  next: "node_modules/next/dist/bin/next",
  prisma: "node_modules/prisma/build/index.js",
  "vite-node": "node_modules/vite-node/vite-node.mjs",
};

// The client is generated code that is not checked in, and `db push` no longer makes it.
let code = await run(bins.prisma, ["generate"]);
if (code === 0) code = await run(bins.prisma, ["db", "push"]);
if (code === 0) code = await run(bins["vite-node"], ["-c", "vitest.config.ts", "scripts/seed-test-db.mjs"]);
if (code === 0) {
  console.log(`Test database ready on port ${port}, with made-up data.`);
  const [command = "next", ...args] = process.argv.slice(2);
  code = await run(bins[command] ?? command, args.length || command !== "next" ? args : ["dev"]);
}
await server.stop();
await db.close();
process.exit(code);
