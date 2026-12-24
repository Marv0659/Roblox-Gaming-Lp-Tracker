/**
 * Turns a stored match into what the match page shows: lanes side by side, a headline and two notes.
 * Pure. Matches synced before all 10 players were saved only have the friends plus the name of
 * their lane opponent, so every enemy stat is optional here.
 */

import type { MatchDetail } from "@/lib/leaderboard";
import { championLabel } from "@/lib/champion-names";

const POSITIONS = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];
const LANE_LABEL: Record<string, string> = {
  TOP: "Top",
  JUNGLE: "Jungle",
  MIDDLE: "Mid",
  BOTTOM: "Bot",
  UTILITY: "Support",
};

export interface LanePlayer {
  championId: number | null;
  championName: string;
  friend: { id: string; gameName: string } | null;
  /** Null when only the champion is known. */
  stats: { kills: number; deaths: number; assists: number; cs: number; damage: number; vision: number } | null;
}

export interface Lane {
  label: string;
  ours: LanePlayer | null;
  theirs: LanePlayer | null;
}

export interface MatchView {
  result: "win" | "loss" | "remake" | "split";
  /** All 10 players are known. */
  full: boolean;
  lanes: Lane[];
  /** Kills, towers, dragons, barons: ours and theirs. Empty when not stored. */
  score: { label: string; ours: number; theirs: number }[];
}

type Participant = MatchDetail["participants"][number];

const byPosition = (a: { teamPosition: string | null }, b: { teamPosition: string | null }) => {
  const at = (p: string | null) => (p && POSITIONS.includes(p) ? POSITIONS.indexOf(p) : POSITIONS.length);
  return at(a.teamPosition) - at(b.teamPosition);
};

/** Pairs two teams by role. If Riot left a role out or gave it twice, the rest are paired in order. */
export function pairLanes<A extends { teamPosition: string | null }, B extends { teamPosition: string | null }>(
  ours: A[],
  theirs: B[]
): { position: string | null; ours: A | null; theirs: B | null }[] {
  const left = [...ours].sort(byPosition);
  const right = [...theirs].sort(byPosition);
  const lanes: { position: string | null; ours: A | null; theirs: B | null }[] = [];
  for (const position of POSITIONS) {
    const a = left.findIndex((p) => p.teamPosition === position);
    const b = right.findIndex((p) => p.teamPosition === position);
    if (a === -1 || b === -1) continue;
    lanes.push({ position, ours: left.splice(a, 1)[0], theirs: right.splice(b, 1)[0] });
  }
  while (left.length > 0 || right.length > 0) {
    const a = left.shift() ?? null;
    const b = right.shift() ?? null;
    lanes.push({ position: a?.teamPosition ?? b?.teamPosition ?? null, ours: a, theirs: b });
  }
  return lanes.sort((a, b) => byPosition({ teamPosition: a.position }, { teamPosition: b.position }));
}

const laneLabel = (position: string | null) => (position && LANE_LABEL[position]) || "";

function friendLane(p: Participant): LanePlayer {
  return {
    championId: p.championId,
    championName: championLabel(p.championName),
    friend: { id: p.id, gameName: p.gameName },
    stats: { kills: p.kills, deaths: p.deaths, assists: p.assists, cs: p.cs, damage: p.damageDealt, vision: p.visionScore },
  };
}

export function buildMatchView(match: MatchDetail, remake: boolean): MatchView {
  const friends = match.participants;
  const split = friends.some((p) => p.win) && friends.some((p) => !p.win);
  const result = remake ? "remake" : split ? "split" : friends[0]?.win ? "win" : "loss";

  // "Our" team is the one with most friends on it. Old rows have no team id, only who won.
  const winners = friends.filter((p) => p.win).length;
  const weWon = winners * 2 >= friends.length && winners > 0;
  const ourTeam = match.teams.find((t) => t.win === weWon) ?? null;
  const full = match.players.length === 10 && ourTeam != null;

  if (!full) {
    return {
      result,
      full: false,
      score: [],
      lanes: [...friends].sort(byPosition).map((p) => ({
        label: laneLabel(p.teamPosition),
        ours: friendLane(p),
        theirs: p.opponentChampionName
          ? { championId: p.opponentChampionId, championName: championLabel(p.opponentChampionName), friend: null, stats: null }
          : null,
      })),
    };
  }

  const toLane = (p: MatchDetail["players"][number]): LanePlayer => {
    // Tracked friends are linked by champion: it is unique within a team.
    const friend = friends.find((f) => f.championId === p.championId && f.win === ((p.teamId === ourTeam.teamId) === weWon));
    return {
      championId: p.championId,
      championName: championLabel(p.championName),
      friend: friend ? { id: friend.id, gameName: friend.gameName } : null,
      stats: { kills: p.kills, deaths: p.deaths, assists: p.assists, cs: p.cs, damage: p.damageDealt, vision: p.visionScore },
    };
  };
  const theirTeam = match.teams.find((t) => t.teamId !== ourTeam.teamId);
  return {
    result,
    full: true,
    lanes: pairLanes(
      match.players.filter((p) => p.teamId === ourTeam.teamId),
      match.players.filter((p) => p.teamId !== ourTeam.teamId)
    ).map((l) => ({
      label: laneLabel(l.position),
      ours: l.ours && toLane(l.ours),
      theirs: l.theirs && toLane(l.theirs),
    })),
    score: (["kills", "towers", "dragons", "barons"] as const).map((k) => ({
      label: k[0].toUpperCase() + k.slice(1),
      ours: ourTeam[k],
      theirs: theirTeam?.[k] ?? 0,
    })),
  };
}

// ---- Words ----

const line = (s: { kills: number; deaths: number; assists: number }) => `${s.kills} / ${s.deaths} / ${s.assists}`;
const kda = (s: { kills: number; deaths: number; assists: number }) => (s.kills + s.assists) / Math.max(1, s.deaths);
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export interface MatchNote {
  tone: "good" | "bad" | "neutral";
  title: string;
  headline: string;
  text: string;
}

/** Friends on our side with stats, best KDA first. */
function friendsByKda(view: MatchView) {
  return view.lanes
    .filter((l) => l.ours?.friend && l.ours.stats)
    .map((l) => ({ lane: l, name: l.ours!.friend!.gameName, champion: l.ours!.championName, stats: l.ours!.stats! }))
    .sort((a, b) => kda(b.stats) - kda(a.stats));
}

export function matchHeadline(view: MatchView): string {
  if (view.result === "remake") return "It never really started";
  if (view.result === "split") return "Friends on both sides";
  const friends = friendsByKda(view);
  const best = friends[0];
  if (!best) return "";
  const kills = view.score.find((s) => s.label === "Kills")?.ours;
  if (friends.length === 1) {
    return kills
      ? `${best.name} was in on ${best.stats.kills + best.stats.assists} of ${count(kills, "kill")}`
      : `${best.name} went ${line(best.stats)}`;
  }
  const worst = friends[friends.length - 1];
  if (kda(best.stats) >= 3 && kda(worst.stats) < 1.5) return `${best.name} did the work, ${worst.name} did not`;
  return view.result === "win" ? "A proper team effort" : "Nobody could save this one";
}

/** `ratio` is ours divided by theirs. */
function damageText(ratio: number): string {
  if (Math.abs(ratio - 1) < 0.1) return "about the same damage";
  if (ratio >= 2) return `${ratio.toFixed(1)} times the damage`;
  return `${Math.round(Math.abs(ratio - 1) * 100)}% ${ratio > 1 ? "more" : "less"} damage`;
}

/** Compares a friend with the lane opponent, or null when the opponent's stats aren't stored. */
function laneComparison(lane: Lane): { headline: string; text: string; tone: MatchNote["tone"] } | null {
  const a = lane.ours?.stats;
  const b = lane.theirs?.stats;
  if (!a || !b) return null;
  const cs = a.cs - b.cs;
  const damage = b.damage > 0 ? a.damage / b.damage : null;
  const points = [Math.sign(kda(a) - kda(b)), Math.abs(cs) >= 15 ? Math.sign(cs) : 0, damage && Math.abs(damage - 1) >= 0.1 ? Math.sign(damage - 1) : 0];
  const sum = points.reduce((x, y) => x + y, 0);
  const them = lane.theirs!.championName;
  const parts = [
    cs === 0 ? "same CS" : `${Math.abs(cs)} ${cs > 0 ? "more" : "fewer"} CS`,
    damage == null ? null : damageText(damage),
  ].filter(Boolean);
  const text = `${parts.join(" and ")}, ${line(a)} against ${line(b)}.`;
  return {
    headline: sum >= 2 ? `Beat ${them}` : sum <= -2 ? `Lost to ${them}` : `Even with ${them}`,
    text: text[0].toUpperCase() + text.slice(1),
    tone: sum >= 2 ? "good" : sum <= -2 ? "bad" : "neutral",
  };
}

export function matchNotes(view: MatchView): MatchNote[] {
  if (view.result === "remake" || view.result === "split") return [];
  const friends = friendsByKda(view);
  const kills = view.score.find((s) => s.label === "Kills")?.ours ?? 0;
  if (friends.length === 0) return [];

  if (friends.length === 1) {
    const { name, champion, stats, lane } = friends[0];
    const share = kills > 0 ? Math.round(((stats.kills + stats.assists) / kills) * 100) : null;
    const notes: MatchNote[] = [
      {
        tone: view.result === "win" ? "good" : "bad",
        title: `${name} in this game`,
        headline: `${champion}, ${line(stats)}`,
        text: share != null ? `Took part in ${share}% of the team's kills.` : `${kda(stats).toFixed(1)} KDA.`,
      },
    ];
    const versus = laneComparison(lane);
    if (versus) notes.push({ tone: versus.tone, title: "Against the lane", headline: versus.headline, text: versus.text });
    return notes;
  }

  const describe = (f: (typeof friends)[number]) => laneComparison(f.lane)?.text ?? `${kda(f.stats).toFixed(1)} KDA with ${f.stats.cs} CS.`;
  const best = friends[0];
  const worst = friends[friends.length - 1];
  return [
    { tone: "good", title: "Best game", headline: `${best.name} on ${best.champion}, ${line(best.stats)}`, text: describe(best) },
    { tone: "bad", title: "Has some explaining to do", headline: `${worst.name} on ${worst.champion}, ${line(worst.stats)}`, text: describe(worst) },
  ];
}
