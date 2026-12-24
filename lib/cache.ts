/**
 * Keeps results from the database between syncs, so a visit doesn't have to work them out again.
 * Everything kept here shares one tag, and `clearCache` drops it all when the data changes.
 *
 * Uses `unstable_cache`: its replacement ("use cache") needs `cacheComponents`, which changes how
 * every page in the app is rendered.
 */

import { createHash } from "node:crypto";
import { revalidateTag, unstable_cache } from "next/cache";

const TAG = "data";

/**
 * Time is cut into blocks this long, and nothing is reused in a later block. That keeps "this week",
 * reign lengths and the sync warning current, and picks up writes from scripts, which can't clear
 * the cache. Blocks start on the quarter hour, so a new day in Denmark always starts a new one.
 */
export const MAX_AGE_SECONDS = 15 * 60;

/** Call after anything writes to the database. Only works in a server action or route handler. */
export function clearCache(): void {
  revalidateTag(TAG, { expire: 0 });
}

// The cache stores JSON, which would turn Dates into text and empty every Map.
type Tagged = { $date: string } | { $map: [unknown, unknown][] } | { $set: unknown[] } | { $number: string };

export function encode(value: unknown): string {
  return JSON.stringify(value, function (this: Record<string, unknown>, key, v) {
    const raw = this[key]; // `v` has already been through toJSON
    if (raw instanceof Date) return { $date: v };
    if (raw instanceof Map) return { $map: [...raw] };
    if (raw instanceof Set) return { $set: [...raw] };
    if (typeof raw === "number" && !Number.isFinite(raw)) return { $number: String(raw) };
    return v;
  });
}

export function decode<T>(text: string): T {
  return JSON.parse(text, (_, v) => {
    if (v === null || typeof v !== "object") return v;
    const tagged = v as Tagged;
    if ("$date" in tagged) return new Date(tagged.$date);
    if ("$map" in tagged) return new Map(tagged.$map);
    if ("$set" in tagged) return new Set(tagged.$set);
    if ("$number" in tagged) return Number(tagged.$number);
    return v;
  }) as T;
}

/** A new deployment, or another database (`npm run dev:test`), must not read what is already kept. */
function source(): string {
  const id = `${process.env.VERCEL_DEPLOYMENT_ID ?? ""}|${process.env.DATABASE_URL ?? ""}`;
  return createHash("sha256").update(id).digest("hex").slice(0, 16);
}

/**
 * `load`, remembered per set of arguments. `name` must be unique. The arguments are the key, so
 * don't pass the current time: let `load` read the clock itself.
 */
export function cached<A extends unknown[], R>(name: string, load: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  return async (...args: A) => {
    // Always fresh while developing, or edits to the calculations would not show.
    if (process.env.NODE_ENV === "development") return load(...args);
    const read = unstable_cache(
      // The last two arguments are only there to be part of the key.
      async (...keyed: unknown[]) => encode(await load(...(keyed.slice(0, -2) as A))),
      [name],
      { tags: [TAG], revalidate: MAX_AGE_SECONDS }
    );
    return decode<R>(await read(...args, source(), Math.floor(Date.now() / (MAX_AGE_SECONDS * 1000))));
  };
}
