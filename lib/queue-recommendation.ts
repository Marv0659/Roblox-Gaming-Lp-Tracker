/**
 * "Should you queue?" recommendation engine.
 * Pure, rules-based, and built only from existing derived stats + match data.
 */

import type { PlayerFunStats, PlayerDetail } from "@/lib/leaderboard";
import type { ChampionTrustResult } from "@/lib/champion-trust";
import {
  type MatchParticipantInput,
  withoutRemakes,
  winrateLastN,
} from "@/lib/derived-stats";
import { appHour } from "@/lib/utils";

// ------------ Tunable thresholds / weights (single source of truth) ------------

export interface QueueRecommendationTuning {
  recentGamesForForm: number;
  minGamesForStrongOpinion: number;
  minGamesForMediumOpinion: number;

  goodWinrateLast20: number;
  badWinrateLast20: number;
  hotStreakWins: number;
  softTiltLosses: number;
  hardTiltLosses: number;

  lpGainGood7d: number;
  lpLossBad7d: number;

  lateNightStartHour: number;
  lateNightEndHour: number;
  minLateNightGames: number;
  lateNightPenaltyWinrateDiff: number;

  grindWindowHours: number;
  grindGamesThreshold: number;

  badChampSpamRecentGames: number;
  minBadChampSpamGames: number;

  baseScore: number;
  scoreBonusGoodForm: number;
  scorePenaltyBadForm: number;
  scoreBonusHotStreak: number;
  scorePenaltyTilt: number;
  scorePenaltyLateNight: number;
  scorePenaltyGrind: number;
  scorePenaltyBadChamp: number;
}

export const QUEUE_RECOMMENDATION_CONFIG: QueueRecommendationTuning = {
  recentGamesForForm: 20,
  minGamesForStrongOpinion: 10,
  minGamesForMediumOpinion: 5,

  goodWinrateLast20: 60,
  badWinrateLast20: 45,
  hotStreakWins: 4,
  softTiltLosses: 3,
  hardTiltLosses: 5,

  lpGainGood7d: 40,
  lpLossBad7d: -30,

  lateNightStartHour: 23,
  lateNightEndHour: 5,
  minLateNightGames: 8,
  lateNightPenaltyWinrateDiff: 10,

  grindWindowHours: 24,
  grindGamesThreshold: 12,

  badChampSpamRecentGames: 8,
  minBadChampSpamGames: 3,

  baseScore: 50,
  scoreBonusGoodForm: 20,
  scorePenaltyBadForm: 25,
  scoreBonusHotStreak: 10,
  scorePenaltyTilt: 25,
  scorePenaltyLateNight: 15,
  scorePenaltyGrind: 10,
  scorePenaltyBadChamp: 20,
};

// ----------------------------------------------------------------------

export type QueueRecommendationLabel =
  | "YES"
  | "NO"
  | "ONLY_WITH_SUPERVISION"
  | "ONLY_IF_NOT_LOCKING_THAT_CHAMP"
  | "ABSOLUTELY_NOT";

export interface QueueRecommendationFactor {
  type:
    | "recent_form"
    | "streak"
    | "lp_trend"
    | "late_night"
    | "grind"
    | "champion_trust"
    | "sample_size";
  label: string;
  impact: "positive" | "negative" | "neutral";
}

export interface QueueRecommendationResult {
  playerId: string;
  recommendationLabel: QueueRecommendationLabel;
  /** 0–100: higher means more green light to queue. */
  recommendationScore: number;
  /** 0–1: how confident we are given sample size / consistency. */
  confidence: number;
  shortReason: string;
  factors?: QueueRecommendationFactor[];
  championWarning?: string;
  queueCurfewWarning?: string;
  warningTags?: string[];
  /** If recommendationLabel is ONLY_IF_NOT_LOCKING_THAT_CHAMP, this is the champion name. */
  badChampionName?: string;
}

export interface QueueRecommendationConfig {
  lateNightStartHour: number;
  lateNightEndHour: number;
}

export const DEFAULT_QUEUE_RECOMMENDATION_CONFIG: QueueRecommendationConfig = {
  lateNightStartHour: QUEUE_RECOMMENDATION_CONFIG.lateNightStartHour,
  lateNightEndHour: QUEUE_RECOMMENDATION_CONFIG.lateNightEndHour,
};

function toMatchInputFromRecent(
  matches: PlayerDetail["recentMatches"]
): MatchParticipantInput[] {
  return matches.map((m) => ({
    win: m.win,
    championName: m.championName,
    kills: m.kills,
    deaths: m.deaths,
    assists: m.assists,
    gameStartAt: m.gameStartAt,
    gameDuration: m.gameDuration,
  }));
}

function isLateNight(date: Date, config: QueueRecommendationConfig): boolean {
  const h = appHour(date);
  if (config.lateNightStartHour <= config.lateNightEndHour) {
    return h >= config.lateNightStartHour && h < config.lateNightEndHour;
  }
  return h >= config.lateNightStartHour || h < config.lateNightEndHour;
}

function computeLateNightPattern(
  matches: MatchParticipantInput[],
  config: QueueRecommendationConfig
): {
  hasPattern: boolean;
  lateNightWinrate: number | null;
  nonLateWinrate: number | null;
} {
  if (matches.length === 0) {
    return { hasPattern: false, lateNightWinrate: null, nonLateWinrate: null };
  }

  const lateNightMatches: MatchParticipantInput[] = [];
  const nonLateMatches: MatchParticipantInput[] = [];

  for (const m of matches) {
    if (isLateNight(m.gameStartAt, config)) lateNightMatches.push(m);
    else nonLateMatches.push(m);
  }

  const wins = (list: MatchParticipantInput[]) =>
    list.filter((m) => m.win).length;

  const lateGames = lateNightMatches.length;
  const nonLateGames = nonLateMatches.length;

  const lateNightWinrate =
    lateGames > 0 ? (wins(lateNightMatches) / lateGames) * 100 : null;
  const nonLateWinrate =
    nonLateGames > 0 ? (wins(nonLateMatches) / nonLateGames) * 100 : null;

  const hasPattern =
    lateGames >= QUEUE_RECOMMENDATION_CONFIG.minLateNightGames &&
    nonLateWinrate !== null &&
    lateNightWinrate !== null &&
    nonLateWinrate - lateNightWinrate >=
      QUEUE_RECOMMENDATION_CONFIG.lateNightPenaltyWinrateDiff;

  return { hasPattern, lateNightWinrate, nonLateWinrate };
}

function computeGrindStats(
  matches: MatchParticipantInput[],
  now: Date
): { recentGames24h: number; isGrinding: boolean } {
  const cutoff = new Date(
    now.getTime() - QUEUE_RECOMMENDATION_CONFIG.grindWindowHours * 60 * 60 * 1000
  );
  const recent = matches.filter(
    (m) => m.gameStartAt.getTime() >= cutoff.getTime()
  );
  return {
    recentGames24h: recent.length,
    isGrinding: recent.length >= QUEUE_RECOMMENDATION_CONFIG.grindGamesThreshold,
  };
}

function findBadChampionSpam(
  championTrust: ChampionTrustResult[],
  matches: MatchParticipantInput[]
): { warning?: string; hasBadSpam: boolean; championName?: string } {
  const badLabels = new Set<ChampionTrustResult["trustLabel"]>([
    "DO_NOT_ALLOW",
    "FAKE_COMFORT_PICK",
  ]);

  const badChamps = championTrust.filter((c) => badLabels.has(c.trustLabel));
  if (badChamps.length === 0) return { hasBadSpam: false };

  const recent = matches.slice(
    0,
    QUEUE_RECOMMENDATION_CONFIG.badChampSpamRecentGames
  );
  const nameCounts = new Map<string, number>();
  for (const m of recent) {
    const name = m.championName;
    if (!name) continue;
    nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
  }

  let worstName: string | null = null;
  let worstCount = 0;
  for (const c of badChamps) {
    const count = nameCounts.get(c.championName) ?? 0;
    if (count > worstCount) {
      worstCount = count;
      worstName = c.championName;
    }
  }

  if (
    !worstName ||
    worstCount < QUEUE_RECOMMENDATION_CONFIG.minBadChampSpamGames
  )
    return { hasBadSpam: false };

  const meta = badChamps.find((c) => c.championName === worstName);
  const label = meta?.trustLabel ?? "DO_NOT_ALLOW";
  const labelText =
    label === "FAKE_COMFORT_PICK"
      ? "fake comfort pick"
      : "do-not-allow champion";

  return {
    hasBadSpam: true,
    warning: `You keep locking ${worstName}, a ${labelText}`,
    championName: worstName,
  };
}

function clampScore(score: number): number {
  return Math.max(0, Math.min(100, score));
}

function inferLabel(
  score: number,
  opts: {
    isTiltHard: boolean;
    isTiltSoft: boolean;
    isLateNightNow: boolean;
    hasBadChampionSpam: boolean;
  }
): QueueRecommendationLabel {
  if (opts.isTiltHard && opts.isLateNightNow) {
    return "ABSOLUTELY_NOT";
  }
  if (score <= 25 || (opts.isTiltHard && !opts.isLateNightNow)) {
    return "NO";
  }
  if (opts.hasBadChampionSpam && score >= 30 && score <= 65) {
    return "ONLY_IF_NOT_LOCKING_THAT_CHAMP";
  }
  if (score >= 70 && !opts.isTiltSoft && !opts.isTiltHard) {
    return "YES";
  }
  return "ONLY_WITH_SUPERVISION";
}

function computeConfidence(totalGames: number): number {
  if (totalGames >= 60) return 0.95;
  if (totalGames >= 40) return 0.85;
  if (totalGames >= 20) return 0.7;
  if (totalGames >= 10) return 0.5;
  if (totalGames >= 5) return 0.35;
  return 0.2;
}

function shortReasonFromFactors(
  label: QueueRecommendationLabel,
  factors: QueueRecommendationFactor[],
  funStats: PlayerFunStats,
  tiltInfo: { lossStreak: number; lp7d: number; formGames: number },
  badChampSpam?: { warning?: string; hasBadSpam: boolean; championName?: string }
): string {
  const wr20 = funStats.winrateLast20;
  if (label === "YES") {
    const lpPart = tiltInfo.lp7d > 0 ? " and gaining LP" : "";
    if (wr20 != null && wr20 >= QUEUE_RECOMMENDATION_CONFIG.goodWinrateLast20) {
      return `Won ${wr20.toFixed(0)}% of last ${tiltInfo.formGames}${lpPart}`;
    }
    return `Recent form is solid${lpPart}`;
  }

  if (label === "ABSOLUTELY_NOT") {
    if (tiltInfo.lossStreak >= QUEUE_RECOMMENDATION_CONFIG.hardTiltLosses) {
      return `On a ${tiltInfo.lossStreak}-game loss streak late at night`;
    }
    return "Late-night + hard tilt detected — statistically unsafe to queue";
  }

  if (label === "ONLY_IF_NOT_LOCKING_THAT_CHAMP" && badChampSpam?.championName) {
    return `Playable, but only if you do not lock ${badChampSpam.championName}`;
  }

  if (label === "NO") {
    const badForm = factors.some((f) => f.type === "recent_form" && f.impact === "negative");
    if (tiltInfo.lossStreak >= QUEUE_RECOMMENDATION_CONFIG.softTiltLosses) {
      return `${badForm ? "Recent form is bad and you are" : "You are"} on a ${tiltInfo.lossStreak}-game loss streak`;
    }
    if (tiltInfo.lp7d <= QUEUE_RECOMMENDATION_CONFIG.lpLossBad7d) {
      return `${tiltInfo.lp7d} LP over the last 7 days — maybe touch grass first`;
    }
    if (badForm && wr20 != null) {
      const lpPart = tiltInfo.lp7d < 0 ? " and LP trend is down" : "";
      return `Recent form is poor (won ${wr20.toFixed(0)}% of last ${tiltInfo.formGames})${lpPart}`;
    }
    return factors.find((f) => f.impact === "negative")?.label ?? "Too many warning signs right now";
  }

  if (label === "ONLY_WITH_SUPERVISION") {
    return "Borderline data — bring a duo or coach if you queue";
  }

  return "Mixed signals — queue carefully";
}

export function getQueueRecommendationForPlayer(
  player: PlayerDetail,
  now: Date = new Date(),
  config: QueueRecommendationConfig = DEFAULT_QUEUE_RECOMMENDATION_CONFIG
): QueueRecommendationResult {
  const matchesInput = toMatchInputFromRecent(player.recentMatches);
  const matches = withoutRemakes(matchesInput);

  const totalGames = matches.length;
  const factors: QueueRecommendationFactor[] = [];
  const warningTags: string[] = [];

  let score = QUEUE_RECOMMENDATION_CONFIG.baseScore;

  const last20Winrate = winrateLastN(
    matches,
    QUEUE_RECOMMENDATION_CONFIG.recentGamesForForm
  );
  const formGames = Math.min(QUEUE_RECOMMENDATION_CONFIG.recentGamesForForm, totalGames);

  if (
    last20Winrate != null &&
    totalGames >= QUEUE_RECOMMENDATION_CONFIG.minGamesForStrongOpinion
  ) {
    if (last20Winrate >= QUEUE_RECOMMENDATION_CONFIG.goodWinrateLast20) {
      score += QUEUE_RECOMMENDATION_CONFIG.scoreBonusGoodForm;
      factors.push({
        type: "recent_form",
        label: `Hot recent form (${last20Winrate.toFixed(0)}% over last ${formGames})`,
        impact: "positive",
      });
    } else if (last20Winrate <= QUEUE_RECOMMENDATION_CONFIG.badWinrateLast20) {
      score -= QUEUE_RECOMMENDATION_CONFIG.scorePenaltyBadForm;
      factors.push({
        type: "recent_form",
        label: `Cold recent form (${last20Winrate.toFixed(0)}% over last ${formGames})`,
        impact: "negative",
      });
    }
  }

  const fun = player.funStats;
  if (fun.currentWinStreak >= QUEUE_RECOMMENDATION_CONFIG.hotStreakWins) {
    score += QUEUE_RECOMMENDATION_CONFIG.scoreBonusHotStreak;
    factors.push({
      type: "streak",
      label: `On a W${fun.currentWinStreak} streak`,
      impact: "positive",
    });
  }

  const isTiltHard =
    fun.currentLossStreak >= QUEUE_RECOMMENDATION_CONFIG.hardTiltLosses;
  const isTiltSoft =
    fun.currentLossStreak >= QUEUE_RECOMMENDATION_CONFIG.softTiltLosses;
  if (isTiltSoft) {
    score -= QUEUE_RECOMMENDATION_CONFIG.scorePenaltyTilt;
    factors.push({
      type: "streak",
      label: `On a L${fun.currentLossStreak} streak`,
      impact: "negative",
    });
    warningTags.push("Tilt detected");
  }

  if (fun.lpGained7d >= QUEUE_RECOMMENDATION_CONFIG.lpGainGood7d) {
    factors.push({
      type: "lp_trend",
      label: `Gained ${fun.lpGained7d} LP in last 7 days`,
      impact: "positive",
    });
  } else if (fun.lpGained7d <= QUEUE_RECOMMENDATION_CONFIG.lpLossBad7d) {
    score -= 10;
    factors.push({
      type: "lp_trend",
      label: `${fun.lpGained7d} LP in last 7 days`,
      impact: "negative",
    });
  }

  const lateNightPattern = computeLateNightPattern(matches, config);
  const isLateNightNow = isLateNight(now, config);
  let queueCurfewWarning: string | undefined;
  if (lateNightPattern.hasPattern && isLateNightNow) {
    score -= QUEUE_RECOMMENDATION_CONFIG.scorePenaltyLateNight;
    warningTags.push("Late-night danger");
    queueCurfewWarning = `You are statistically a public risk after ${config.lateNightStartHour}:00`;
    factors.push({
      type: "late_night",
      label: "Historically worse performance in late-night games",
      impact: "negative",
    });
  }

  const grindStats = computeGrindStats(matches, now);
  if (grindStats.isGrinding) {
    score -= QUEUE_RECOMMENDATION_CONFIG.scorePenaltyGrind;
    warningTags.push("Grinding too many games");
    factors.push({
      type: "grind",
      label: `${grindStats.recentGames24h} games in the last 24h`,
      impact: "negative",
    });
  }

  const badChampSpam = findBadChampionSpam(
    player.championTrust,
    matches
  );
  let championWarning: string | undefined;
  let badChampionName: string | undefined;
  if (badChampSpam.hasBadSpam && badChampSpam.warning) {
    score -= QUEUE_RECOMMENDATION_CONFIG.scorePenaltyBadChamp;
    championWarning = badChampSpam.warning;
    badChampionName = badChampSpam.championName;
    warningTags.push("Fake comfort pick risk");
    factors.push({
      type: "champion_trust",
      label: badChampSpam.warning,
      impact: "negative",
    });
  }

  if (totalGames < QUEUE_RECOMMENDATION_CONFIG.minGamesForMediumOpinion) {
    factors.push({
      type: "sample_size",
      label: "Very low sample size — recommendation is gentle",
      impact: "neutral",
    });
  }

  const finalScore = clampScore(score);

  const label = inferLabel(finalScore, {
    isTiltHard,
    isTiltSoft,
    isLateNightNow,
    hasBadChampionSpam: badChampSpam.hasBadSpam,
  });

  const confidence = computeConfidence(totalGames);

  const shortReason = shortReasonFromFactors(
    label,
    factors,
    fun,
    { lossStreak: fun.currentLossStreak, lp7d: fun.lpGained7d, formGames },
    badChampSpam
  );

  return {
    playerId: player.id,
    recommendationLabel: label,
    recommendationScore: finalScore,
    confidence,
    shortReason,
    factors,
    championWarning,
    queueCurfewWarning,
    warningTags: warningTags.length > 0 ? warningTags : undefined,
    badChampionName,
  };
}

