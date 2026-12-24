# Dethrone

A private League of Legends ranked tracker for a friends-only leaderboard. Built with Next.js (App Router), TypeScript, Tailwind, PostgreSQL and Prisma.

There is currently **no login** — anyone with the URL can view pages and trigger syncs.

## Setup

1. **Clone and install**
   ```bash
   npm install
   ```

2. **Environment** (`.env`)
   - `DATABASE_URL` — PostgreSQL connection string
   - `RIOT_API_KEY` — from the [Riot Developer Portal](https://developer.riotgames.com/)
   - `CRON_SECRET` — bearer token required by `/api/cron/sync`

3. **Database**
   The Prisma commands read `DATABASE_URL` from `.env` (see `prisma.config.ts`). The client code in `generated/` is not checked in; `npm run dev`, `build` and `check` make it.

   New, empty database (the first tables predate the migrations folder, so `migrate deploy` alone fails):
   ```bash
   npx prisma db push
   for m in $(ls -d prisma/migrations/*/); do npx prisma migrate resolve --applied "$(basename $m)"; done
   ```
   Existing database, after pulling new migrations:
   ```bash
   npx prisma migrate deploy
   ```

4. **Run**
   ```bash
   npm run dev
   ```

   Without a database of your own, `npm run dev:test` runs the app on a throwaway one with made-up players.

5. **Check**
   ```bash
   npm run check
   ```
   Runs the tests, type check, lint and build. GitHub runs the same on every pull request.

## Docker

From the `my-app` directory, this runs **only PostgreSQL** in Docker; the app runs on your host.

```bash
docker compose up -d
```

Then in `my-app/.env` set:

```env
DATABASE_URL="postgresql://admin:password@localhost:5432/roblox-gaming-tracker?schema=public"
```

## Background sync

`GET /api/cron/sync` with `Authorization: Bearer <CRON_SECRET>`:

- default — syncs every player (about 5 seconds for 15 players when there is little new)
- `?mode=step` — syncs one player per request, rotating through the roster (fits a 30s timeout). A player that fails is skipped until the next round.

Production uses a [cron-job.org](https://cron-job.org) job that syncs every player every 15 minutes, so the database can sleep in between. The job gives up waiting after 30 seconds; if full syncs get close to that, go back to `?mode=step` every minute. If no automatic sync has worked for an hour, every page shows a warning; check that the job is still enabled.

Every run is recorded in the `SyncLog` table (kept for 30 days) and the latest runs are shown on the Settings page.

Manual syncs (one player, or "Sync all") are throttled to one per 2 minutes.

`npm run backfill` reports ranked games that are missing from the database; `npm run backfill -- --apply` stores them.

## Project structure

- `app/(dashboard)/` — pages (leaderboard, players, recaps, halls, champion trust, settings)
- `app/actions/` — server actions (add player, sync)
- `app/api/` — route handlers (cron sync, leaderboard JSON)
- `lib/sync/` — sync runs: leases, cron rotation, sync log
- `lib/riot/` — Riot API client (account, summoner, league, match, challenges)
- `lib/*.ts` — stats logic; pure functions are covered by tests in `lib/__tests__/`
- `prisma/schema.prisma` — database schema

## Riot API

All Riot calls run on the server. `lib/riot/client.ts` retries 429s (honouring `Retry-After`) and 503s. Match sync is incremental: it lists every ranked game since the player's last completed sync (`TrackedPlayer.lastSyncedAt`) and only downloads match details that are not already fully stored. That position moves only when every listed game is stored, so a failed or partial run continues where it left off.
