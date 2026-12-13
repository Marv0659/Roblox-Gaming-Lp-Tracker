/**
 * Champion name → Riot champion id for names we stored without an id (e.g. enemy supports).
 * Data Dragon first (covers every champion), then any id seen in our own match rows.
 * Server-only; cached per process.
 */
import { getChampionIdsByName } from "@/lib/champion-ids";

let cache: { at: number; ids: Record<string, number> } | null = null;
const TTL_MS = 12 * 60 * 60 * 1000;

async function ddragonChampionIds(): Promise<Record<string, number>> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.ids;
  try {
    const versions = (await fetch("https://ddragon.leagueoflegends.com/api/versions.json").then((r) => r.json())) as string[];
    const data = (await fetch(
      `https://ddragon.leagueoflegends.com/cdn/${versions[0]}/data/en_US/champion.json`
    ).then((r) => r.json())) as { data: Record<string, { id: string; key: string; name: string }> };
    const ids: Record<string, number> = {};
    for (const c of Object.values(data.data)) {
      const key = Number.parseInt(c.key, 10);
      if (!Number.isFinite(key)) continue;
      ids[c.id] = key; // "Kaisa", "MonkeyKing" — matches match-v5 championName
      ids[c.id.toLowerCase()] = key;
      ids[c.name] = key; // "Kai'Sa", "Wukong"
    }
    cache = { at: Date.now(), ids };
    return ids;
  } catch {
    return {};
  }
}

export async function resolveChampionIds(names: Iterable<string>): Promise<Record<string, number>> {
  const list = [...new Set(names)].filter(Boolean);
  if (list.length === 0) return {};
  const dd = await ddragonChampionIds();
  const out: Record<string, number> = {};
  const missing: string[] = [];
  for (const n of list) {
    const id = dd[n] ?? dd[n.toLowerCase()];
    if (id) out[n] = id;
    else missing.push(n);
  }
  if (missing.length) Object.assign(out, await getChampionIdsByName(missing));
  return out;
}
