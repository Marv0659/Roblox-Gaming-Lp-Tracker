# Dethrone

A private League of Legends ranked tracker for about 15 friends in Denmark. The owner approves every merge, because merging to `master` puts it on the live site.

## Working here

- Done means `npm run check` passes (tests, types, lint, build). GitHub runs the same command on every pull request.
- To try the app, use `npm run dev:test`. It starts a throwaway database with made-up players. Add `-- -p 3200` if port 3000 is taken.
- `.env` in the main folder points at the real, live database. `npm run dev` and most Prisma commands use it, so syncing or adding a player there changes real data. Ask the owner before anything that writes to it, including migrations.
- A migration has to be applied to the live database before the code that needs it is merged, or syncs fail in between.
- Rank order, the two ranked queues and the remake rule live in `lib/league.ts`. Use it instead of writing `420`, `"RANKED_SOLO_5x5"` or a tier list again.
- Pages keep database results until the next sync (`lib/cache.ts`). Anything new that writes to the database from the app must call `clearCache()`, or the change takes up to 15 minutes to show.
- One fix or feature per pull request, on its own branch. Several sessions often work at once, so stay within the files your task needs.

## Decisions already made

- `lib/last-hope/` and `app/(dashboard)/LastHope/` belong to Kundayi, a collaborator. Changes there need their agreement.
- No betting, not even with fake coins, and no home-made skill rating (MMR/ELO): Riot's rules forbid both, and the API key could be lost.
- No Discord bot or automatic Discord posts. The owner turned that down.
- No passwords, logins or accounts. The owner turned that down too. Against misuse, use limits that need no password.
- Strangers in a match are shown as champions only. Their names are not stored.
- LP gained or lost in a single game is shown as real only when it is certain which game caused it. Otherwise it is marked as an estimate.
- Days and weeks follow Danish time (`Europe/Copenhagen`); the servers run on UTC.
- The tone is short, plain and a bit teasing, like friends talking.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
