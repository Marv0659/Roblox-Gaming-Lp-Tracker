/**
 * Completed-item ids from Data Dragon, used to time the first item purchase.
 * Server-only. Cached per process; returns null when Data Dragon is unreachable.
 */

const MIN_COMPLETED_ITEM_GOLD = 2200;
let cache: { at: number; ids: Set<number> } | null = null;
const TTL_MS = 12 * 60 * 60 * 1000;

interface DdragonItem {
  gold?: { total?: number; purchasable?: boolean };
  into?: string[];
  maps?: Record<string, boolean>;
}

export async function getCompletedItemIds(): Promise<Set<number> | null> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.ids;
  try {
    const versions = (await fetch("https://ddragon.leagueoflegends.com/api/versions.json").then((r) => r.json())) as string[];
    const v = versions[0];
    const data = (await fetch(`https://ddragon.leagueoflegends.com/cdn/${v}/data/en_US/item.json`).then((r) =>
      r.json()
    )) as { data: Record<string, DdragonItem> };
    const ids = new Set<number>();
    for (const [id, item] of Object.entries(data.data)) {
      if (
        (item.gold?.total ?? 0) >= MIN_COMPLETED_ITEM_GOLD &&
        item.gold?.purchasable !== false &&
        !(item.into && item.into.length) &&
        item.maps?.["11"] !== false
      ) {
        ids.add(Number(id));
      }
    }
    cache = { at: Date.now(), ids };
    return ids;
  } catch {
    return null;
  }
}
