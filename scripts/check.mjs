// Everything that has to pass before a pull request is merged: `npm run check`.
// GitHub runs the same command. All the steps always finish, side by side where they can.
import { spawn } from "node:child_process";

// A database address that leads nowhere: no check may depend on, or reach, the real one.
const env = { ...process.env, DATABASE_URL: "postgresql://check:check@127.0.0.1:1/check" };

const run = (name, file, args) =>
  new Promise((resolve) => {
    const started = Date.now();
    let output = "";
    const child = spawn(process.execPath, [file, ...args], { env });
    child.stdout.on("data", (d) => (output += d));
    child.stderr.on("data", (d) => (output += d));
    child.on("exit", (code) => resolve({ name, ok: code === 0, output, seconds: Math.round((Date.now() - started) / 1000) }));
  });

const generate = await run("prisma generate", "node_modules/prisma/build/index.js", ["generate"]);
if (!generate.ok) {
  // On Windows a running dev server locks the client's engine file.
  if (!generate.output.includes("EPERM")) {
    console.error(generate.output);
    process.exit(1);
  }
  console.warn("Kept the existing Prisma client: a running dev server has it open. If the schema changed, stop the server and run this again.");
}

const results = await Promise.all([
  run("tests", "node_modules/vitest/vitest.mjs", ["run"]),
  run("lint", "node_modules/eslint/bin/eslint.js", ["."]),
  run("build", "node_modules/next/dist/bin/next", ["build"]),
]);
// After the build, not next to it: the build rewrites .next/types, which the type check reads.
results.push(await run("types", "node_modules/typescript/bin/tsc", ["--noEmit", "--incremental", "false"]));

for (const r of results) if (!r.ok) console.error(`\n--- ${r.name} failed ---\n${r.output}`);
console.log("");
for (const r of results) console.log(`${r.ok ? "pass" : "FAIL"}  ${r.name} (${r.seconds}s)`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
