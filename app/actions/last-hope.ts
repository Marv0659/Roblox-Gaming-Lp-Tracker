"use server";

import { revalidatePath } from "next/cache";
import { clearCache } from "@/lib/cache";
import { prisma } from "@/lib/db";
import { backfillLastHope } from "@/lib/last-hope/enrich";
import {
  LAST_HOPE_PATH,
  LAST_HOPE_PLAYER_ID,
  REVIEW_TAGS,
  isGoalMetric,
} from "@/lib/last-hope/config";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

export async function backfillLastHopeGames(): Promise<Result<{ processed: number; remaining: number; errors: number }>> {
  try {
    const r = await backfillLastHope(15);
    clearCache();
    revalidatePath(LAST_HOPE_PATH);
    return { ok: true, ...r };
  } catch (e) {
    return { ok: false, error: message(e, "Backfill failed.") };
  }
}

export async function addLastHopeGoal(metric: string, comparator: string, target: number): Promise<Result> {
  if (!isGoalMetric(metric)) return { ok: false, error: "Unknown metric." };
  if (comparator !== "gte" && comparator !== "lte") return { ok: false, error: "Bad comparator." };
  if (!Number.isFinite(target)) return { ok: false, error: "Target must be a number." };
  try {
    await prisma.lastHopeGoal.create({ data: { metric, comparator, target } });
    clearCache();
    revalidatePath(LAST_HOPE_PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: message(e, "Could not save goal.") };
  }
}

export async function removeLastHopeGoal(id: string): Promise<Result> {
  try {
    await prisma.lastHopeGoal.update({ where: { id }, data: { active: false } });
    clearCache();
    revalidatePath(LAST_HOPE_PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: message(e, "Could not remove goal.") };
  }
}

export async function saveGameReview(participantId: string, tags: string[], note: string): Promise<Result> {
  const allowed = new Set<string>(REVIEW_TAGS);
  const cleanTags = [...new Set(tags)].filter((t) => allowed.has(t));
  const cleanNote = note.trim().slice(0, 1000) || null;
  try {
    const row = await prisma.matchParticipant.findUnique({
      where: { id: participantId },
      select: { trackedPlayerId: true },
    });
    if (!row || row.trackedPlayerId !== LAST_HOPE_PLAYER_ID) return { ok: false, error: "Not your game." };
    await prisma.gameReview.upsert({
      where: { participantId },
      create: { participantId, tags: cleanTags, note: cleanNote },
      update: { tags: cleanTags, note: cleanNote },
    });
    clearCache();
    revalidatePath(LAST_HOPE_PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: message(e, "Could not save review.") };
  }
}
