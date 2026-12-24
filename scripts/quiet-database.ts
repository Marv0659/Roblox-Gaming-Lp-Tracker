// Imported first by scripts, so lib/db.ts doesn't print every query as it does for the dev server.
Object.assign(process.env, { NODE_ENV: "production" });
