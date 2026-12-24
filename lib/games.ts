/**
 * Games page: every stored ranked game, newest first. A game several friends played together
 * is one entry with all of them in it.
 */

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";

import { formatDate, formatLongDay } from "@/lib/utils";
import { FLEX_QUEUE_ID, isRemake, SOLO_QUEUE_ID } from "@/lib/league";

export const GAME_FILTERS = [
  { value: "all", label: "All" },
  { value: "solo", label: "Solo" },
  { value: "flex", label: "Flex" },
  { value: "together", label: "Together" },
] as const;
export type GameFilter = (typeof GAME_FILTERS)[number]["value"];

export const GAMES_PER_PAGE = 30;
/** Upper bound for "Show older games", so one page can't load the whole database. */
export const MAX_GAMES_SHOWN = 300;

export function parseGameFilter(value: string | undefined): GameFilter {
  return GAME_FILTERS.find((f) => f.value === value)?.value ?? "all";
}

export function parseGameCount(value: string | undefined): number {
  const n = Number.parseInt(value ?? "", 10);
  return Number.isFinite(n) ? Math.min(MAX_GAMES_SHOWN, Math.max(GAMES_PER_PAGE, n)) : GAMES_PER_PAGE;
}

export interface GameFriend {
  id: string;
  gameName: string;
  championId: number;
  championName: string | null;
  opponentChampionName: string | null;
  kills: number;
  deaths: number;
  assists: number;
  win: boolean;
}

export interface Game {
  id: string;
  startAt: Date;
  /** Seconds. */
  duration: number;
  queueId: number;
  /** "split" when friends were on both teams. */
  result: "win" | "loss" | "remake" | "split";
  friends: GameFriend[];
}

export function gameResult(friends: { win: boolean }[], remake: boolean): Game["result"] {
  if (remake) return "remake";
  if (friends.some((f) => f.win) && friends.some((f) => !f.win)) return "split";
  return friends[0]?.win ? "win" : "loss";
}

/** Consecutive games on the same calendar day (app time zone), order kept. */
export function groupByDay(games: Game[], now: Date = new Date()): { label: string; games: Game[] }[] {
  const days: { key: string; label: string; games: Game[] }[] = [];
  for (const game of games) {
    const key = formatDate(game.startAt);
    const last = days[days.length - 1];
    if (last?.key === key) last.games.push(game);
    else days.push({ key, label: formatLongDay(game.startAt, now), games: [game] });
  }
  return days;
}

/** "Domiii", "Really2Nice and Domiii", "mNa, Fiezzari and 3 more". */
export function friendNames(friends: { gameName: string }[]): string {
  const names = friends.map((f) => f.gameName);
  if (names.length <= 2) return names.join(" and ");
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]}`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
}

// ---- DB ----

async function whereFor(filter: GameFilter): Promise<Prisma.MatchWhereInput> {
  if (filter === "solo") return { queueId: SOLO_QUEUE_ID };
  if (filter === "flex") return { queueId: FLEX_QUEUE_ID };
  if (filter === "together") {
    const shared = await prisma.matchParticipant.groupBy({
      by: ["matchId"],
      having: { matchId: { _count: { gt: 1 } } },
    });
    return { id: { in: shared.map((s) => s.matchId) } };
  }
  return {};
}

export async function getGames(filter: GameFilter, count: number): Promise<{ games: Game[]; hasMore: boolean }> {
  const rows = await prisma.match.findMany({
    where: { ...(await whereFor(filter)), participants: { some: {} } },
    orderBy: { gameStartAt: "desc" },
    take: count + 1,
    select: {
      id: true,
      gameStartAt: true,
      gameDuration: true,
      queueId: true,
      participants: {
        select: {
          championId: true,
          championName: true,
          opponentChampionName: true,
          kills: true,
          deaths: true,
          assists: true,
          win: true,
          earlySurrender: true,
          trackedPlayer: { select: { id: true, gameName: true } },
        },
      },
    },
  });
  const games = rows.slice(0, count).map((m): Game => {
    const friends = m.participants
      .map(({ trackedPlayer, ...p }) => ({ ...p, ...trackedPlayer }))
      .sort((a, b) => a.gameName.localeCompare(b.gameName, "en"));
    const remake = isRemake(m) || m.participants.some((p) => p.earlySurrender);
    return {
      id: m.id,
      startAt: m.gameStartAt,
      duration: m.gameDuration,
      queueId: m.queueId,
      result: gameResult(friends, remake),
      friends,
    };
  });
  return { games, hasMore: rows.length > count && count < MAX_GAMES_SHOWN };
}
