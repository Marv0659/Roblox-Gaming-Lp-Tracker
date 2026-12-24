/**
 * Pure helpers for match sync (no Prisma / Riot calls) so they can be unit tested.
 */

/**
 * Decides whether a stored match still needs its details fetched from Riot.
 * - Rows synced before `participantPuuids` existed: skip once this player has a row
 *   (other tracked players backfill it from their own sync).
 * - Newer rows: skip when every tracked player in the match already has a row.
 */
export function storedMatchIsComplete(
  stored: { participantPuuids: string[]; participantIds: string[] },
  trackedPlayerId: string,
  puuidToId: Map<string, string>
): boolean {
  const have = new Set(stored.participantIds);
  if (stored.participantPuuids.length === 0) return have.has(trackedPlayerId);
  return stored.participantPuuids.every((puuid) => {
    const id = puuidToId.get(puuid);
    return id == null || have.has(id);
  });
}

/** Riot's maximum page size for match id lists. */
export const MATCH_LIST_PAGE_SIZE = 100;

/**
 * How far before the last completed sync to look again. Covers games that were still running
 * during that sync (the list is keyed on start time) and Riot publishing results late.
 */
const SYNC_OVERLAP_SEC = 3 * 60 * 60;

/** Last completed sync → Riot `startTime` (seconds). */
export function syncStartTimeSeconds(lastSyncedAt: Date): number {
  return Math.floor(lastSyncedAt.getTime() / 1000) - SYNC_OVERLAP_SEC;
}

/** Reads a paged match id list to the end, so a long gap between syncs never drops games. */
export async function fetchAllPages(
  fetchPage: (start: number, count: number) => Promise<string[]>
): Promise<string[]> {
  const ids: string[] = [];
  for (;;) {
    const page = await fetchPage(ids.length, MATCH_LIST_PAGE_SIZE);
    ids.push(...page);
    if (page.length < MATCH_LIST_PAGE_SIZE) return ids;
  }
}

/** Dedupes match ids ("EUW1_123") and orders them oldest first; Riot's numbers increase over time. */
export function oldestFirst(matchIds: string[]): string[] {
  const num = (id: string) => Number(id.slice(id.indexOf("_") + 1));
  return [...new Set(matchIds)].sort((a, b) => num(a) - num(b));
}
