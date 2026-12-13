/**
 * Laning stats from a match-v5 timeline. Pure; no Prisma or Riot calls.
 */
import type { MatchDto, MatchTimelineDto, TimelineParticipantFrame } from "@/types/riot";
import { findLaneOpponent } from "./extended";

export interface EarlyDeath {
  /** Seconds into the game. */
  t: number;
  x: number | null;
  y: number | null;
  killer: string | null;
}

export interface LaningStatsResult {
  csAt10: number;
  csAt15: number;
  goldAt15: number;
  xpAt15: number;
  csDiffAt15: number | null;
  goldDiffAt15: number | null;
  xpDiffAt15: number | null;
  deathsBefore15: number;
  earlyDeaths: EarlyDeath[];
  firstItemAt: number | null;
  firstItemId: number | null;
}

const MIN = 60_000;

/** Frame closest to `minute` (frames are ~1 minute apart). Null if the game ended before it. */
function frameAt(timeline: MatchTimelineDto, minute: number) {
  const target = minute * MIN;
  const frames = timeline.info.frames;
  if (!frames.length || frames[frames.length - 1].timestamp < target - 30_000) return null;
  let best = frames[0];
  for (const f of frames) if (Math.abs(f.timestamp - target) < Math.abs(best.timestamp - target)) best = f;
  return best;
}

const cs = (f: TimelineParticipantFrame | undefined) => (f ? f.minionsKilled + f.jungleMinionsKilled : 0);

/** Timeline participantId (1–10) for a puuid. */
function timelineId(timeline: MatchTimelineDto, match: MatchDto, puuid: string): number | null {
  const fromInfo = timeline.info.participants?.find((p) => p.puuid === puuid)?.participantId;
  if (fromInfo) return fromInfo;
  const idx = timeline.metadata.participants.indexOf(puuid);
  if (idx >= 0) return idx + 1;
  const p = match.info.participants.find((x) => x.puuid === puuid);
  return p?.participantId ?? null;
}

/**
 * Returns null when the game is too short to have a 15 minute frame (remakes, early surrenders
 * still have one, so those are kept).
 */
export function computeLaningStats(
  timeline: MatchTimelineDto,
  match: MatchDto,
  puuid: string,
  completedItemIds: Set<number> | null
): LaningStatsResult | null {
  const me = match.info.participants.find((p) => p.puuid === puuid);
  const myId = timelineId(timeline, match, puuid);
  if (!me || !myId) return null;

  const f10 = frameAt(timeline, 10);
  const f15 = frameAt(timeline, 15);
  if (!f10 || !f15) return null;

  const opp = findLaneOpponent(me, match.info.participants);
  const oppId = opp ? timelineId(timeline, match, opp.puuid) : null;

  const mine15 = f15.participantFrames[String(myId)];
  const theirs15 = oppId ? f15.participantFrames[String(oppId)] : undefined;

  const champByTimelineId = new Map<number, string>();
  for (const p of match.info.participants) {
    const id = timelineId(timeline, match, p.puuid);
    if (id) champByTimelineId.set(id, p.championName);
  }

  const earlyDeaths: EarlyDeath[] = [];
  let firstItemAt: number | null = null;
  let firstItemId: number | null = null;
  for (const frame of timeline.info.frames) {
    for (const e of frame.events ?? []) {
      if (e.type === "CHAMPION_KILL" && e.victimId === myId && e.timestamp < 15 * MIN) {
        earlyDeaths.push({
          t: Math.round(e.timestamp / 1000),
          x: e.position?.x ?? null,
          y: e.position?.y ?? null,
          killer: e.killerId ? champByTimelineId.get(e.killerId) ?? null : null,
        });
      }
      if (
        firstItemAt == null &&
        completedItemIds &&
        e.type === "ITEM_PURCHASED" &&
        e.participantId === myId &&
        e.itemId != null &&
        completedItemIds.has(e.itemId)
      ) {
        firstItemAt = Math.round(e.timestamp / 1000);
        firstItemId = e.itemId;
      }
    }
  }

  return {
    csAt10: cs(f10.participantFrames[String(myId)]),
    csAt15: cs(mine15),
    goldAt15: mine15?.totalGold ?? 0,
    xpAt15: mine15?.xp ?? 0,
    csDiffAt15: theirs15 ? cs(mine15) - cs(theirs15) : null,
    goldDiffAt15: theirs15 && mine15 ? mine15.totalGold - theirs15.totalGold : null,
    xpDiffAt15: theirs15 && mine15 ? mine15.xp - theirs15.xp : null,
    deathsBefore15: earlyDeaths.length,
    earlyDeaths,
    firstItemAt,
    firstItemId,
  };
}
