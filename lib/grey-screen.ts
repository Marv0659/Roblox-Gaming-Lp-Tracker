/**
 * The Grey Screen: who has spent the most time dead. Everything but the last section is pure.
 * Games saved before Riot's "time spent dead" was stored have no number (null). Those are never
 * guessed at: they stay out of every sum, and each player shows how many games are counted.
 */

import { prisma } from "@/lib/db";
import { isRemake, RANKED_QUEUE_ID_BY_TYPE, type RankedQueueType } from "@/lib/league";

/** Fewer counted games than this, and a player can't be named worst or best per game. */
export const MIN_GAMES_PER_GAME = 5;

const DAY_MS = 86_400_000;

// ---- Periods ----

/** "This week" is the last 7 days, the same as on the recap page. */
export const GREY_PERIODS = [
  { value: "week", label: "This week", days: 7, phrase: "in the last 7 days" },
  { value: "month", label: "30 days", days: 30, phrase: "in the last 30 days" },
  { value: "all", label: "All time", days: null, phrase: "since tracking began" },
] as const;
export type GreyPeriod = (typeof GREY_PERIODS)[number];

/** The period in the address; 30 days when there is none, or it makes no sense. */
export function readGreyPeriod(value: string | string[] | undefined): GreyPeriod {
  return GREY_PERIODS.find((p) => p.value === value) ?? GREY_PERIODS[1];
}

export function periodStart(period: GreyPeriod, now: Date): Date | null {
  return period.days == null ? null : new Date(now.getTime() - period.days * DAY_MS);
}

// ---- Time as text ----

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Rounded down, so nobody gets time they didn't serve: "21 hours", "3 h 20 min", "12 min", "40 sec". */
export function deadTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  if (hours >= 10) return `${hours} hours`;
  if (hours >= 1) return minutes % 60 === 0 ? plural(hours, "hour") : `${hours} h ${minutes % 60} min`;
  return minutes >= 1 ? `${minutes} min` : `${Math.floor(seconds)} sec`;
}

/** Minutes and seconds, for one game: "4:05". */
export function clock(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// ---- Totals ----

export interface GreyGame {
  playerId: string;
  matchId: string;
  playedAt: Date;
  gameDuration: number;
  earlySurrender: boolean;
  win: boolean;
  deaths: number;
  championId: number;
  championName: string | null;
  /** Seconds. null: Riot's number was never saved for this game. */
  timeSpentDead: number | null;
}

export type CountedGame = GreyGame & { timeSpentDead: number };

export interface GreyPlayer {
  playerId: string;
  /** Games in the period, remakes left out. */
  games: number;
  /** The ones that have a number. Everything below is about these only. */
  counted: number;
  /** Seconds dead in all. */
  dead: number;
  /** Seconds dead per game; null without counted games. */
  perGame: number | null;
  /** Part of the time in game spent dead, 0 to 1. */
  share: number | null;
  /** Seconds per death; null when they never died. */
  perDeath: number | null;
  worst: CountedGame | null;
}

export interface GreyScreen {
  /** Most time dead first. Players without counted games come last. */
  players: GreyPlayer[];
  games: number;
  counted: number;
  dead: number;
  worst: CountedGame | null;
}

const hasNumber = (g: GreyGame): g is CountedGame => g.timeSpentDead != null;

/** Longest time dead; the most recent of two equal ones. */
function worstOf(games: CountedGame[]): CountedGame | null {
  return games.reduce<CountedGame | null>((worst, g) => {
    if (!worst || g.timeSpentDead > worst.timeSpentDead) return g;
    return g.timeSpentDead === worst.timeSpentDead && g.playedAt > worst.playedAt ? g : worst;
  }, null);
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

export function computeGreyScreen(all: GreyGame[]): GreyScreen {
  const byPlayer = new Map<string, GreyGame[]>();
  for (const g of all) {
    if (isRemake(g)) continue;
    byPlayer.set(g.playerId, [...(byPlayer.get(g.playerId) ?? []), g]);
  }

  const players = [...byPlayer].map(([playerId, games]): GreyPlayer => {
    const counted = games.filter(hasNumber);
    const dead = sum(counted.map((g) => g.timeSpentDead));
    const played = sum(counted.map((g) => g.gameDuration));
    const deaths = sum(counted.map((g) => g.deaths));
    return {
      playerId,
      games: games.length,
      counted: counted.length,
      dead,
      perGame: counted.length > 0 ? dead / counted.length : null,
      share: played > 0 ? dead / played : null,
      perDeath: deaths > 0 ? dead / deaths : null,
      worst: worstOf(counted),
    };
  });
  players.sort(
    (a, b) => Number(b.counted > 0) - Number(a.counted > 0) || b.dead - a.dead || b.games - a.games || a.playerId.localeCompare(b.playerId)
  );

  return {
    players,
    games: sum(players.map((p) => p.games)),
    counted: sum(players.map((p) => p.counted)),
    dead: sum(players.map((p) => p.dead)),
    worst: worstOf(players.flatMap((p) => p.worst ?? [])),
  };
}

/** Most time dead per game first, only players with enough counted games to judge. */
export function perGameRanking(players: GreyPlayer[]): (GreyPlayer & { perGame: number })[] {
  return players
    .filter((p): p is GreyPlayer & { perGame: number } => p.perGame != null && p.counted >= MIN_GAMES_PER_GAME)
    .sort((a, b) => b.perGame - a.perGame);
}

// ---- Teasing ----

/** What the group could have done instead. Null when there is too little to joke about. */
function insteadOf(seconds: number): string | null {
  const films = Math.floor(seconds / (2 * 3600));
  if (films >= 2) return `Together you could have watched ${films} whole films instead. In colour.`;
  const episodes = Math.floor(seconds / (20 * 60));
  if (episodes >= 2) return `Together that is ${episodes} episodes of a sitcom. With you as the joke.`;
  return null;
}

/** A few true lines about the numbers, most fun first. */
export function greyFacts(screen: GreyScreen, name: (playerId: string) => string): string[] {
  const facts: (string | null)[] = [insteadOf(screen.dead)];
  const judged = perGameRanking(screen.players);

  const byShare = judged.filter((p) => p.share != null).sort((a, b) => b.share! - a.share!);
  if (byShare.length > 0 && byShare[0].share! >= 0.01) {
    facts.push(`${name(byShare[0].playerId)} is dead for ${Math.round(byShare[0].share! * 100)}% of the game. The rest is walking back.`);
  }
  if (judged.length >= 2 && judged.at(-1)!.perGame < judged[0].perGame) {
    const best = judged.at(-1)!;
    facts.push(`${name(best.playerId)} only sees ${clock(best.perGame)} of grey per game. Good, or just hiding?`);
  }
  const byWait = judged.filter((p) => p.perDeath != null).sort((a, b) => b.perDeath! - a.perDeath!);
  if (byWait.length > 0) {
    facts.push(`${name(byWait[0].playerId)} waits ${Math.round(byWait[0].perDeath!)} seconds per death. Dying late is still dying.`);
  }
  return facts.filter((f) => f != null);
}

// ---- Data ----

export async function getGreyScreen(queue: RankedQueueType, period: GreyPeriod, now: Date): Promise<GreyScreen> {
  const since = periodStart(period, now);
  const rows = await prisma.matchParticipant.findMany({
    where: { match: { queueId: RANKED_QUEUE_ID_BY_TYPE[queue], ...(since && { gameStartAt: { gte: since } }) } },
    select: {
      trackedPlayerId: true,
      earlySurrender: true,
      win: true,
      deaths: true,
      championId: true,
      championName: true,
      timeSpentDead: true,
      match: { select: { id: true, gameStartAt: true, gameDuration: true } },
    },
  });
  return computeGreyScreen(
    rows.map(({ trackedPlayerId, match, ...r }) => ({
      ...r,
      playerId: trackedPlayerId,
      matchId: match.id,
      playedAt: match.gameStartAt,
      gameDuration: match.gameDuration,
    }))
  );
}
