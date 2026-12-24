/** The opening card of a page: what the page is, its most interesting fact, and room for the details. */
import type { TrackedPlayer } from "@/generated/prisma/client";
import { Panel } from "@/components/lol";

/** "Maccen99", "Maccen99 and mNa", "Maccen99, mNa and Apate". */
export function joinNames(names: string[]): string {
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** Solo queue tier per player id, for the colour of their dot. */
export function tiersById(players: (Pick<TrackedPlayer, "id"> & { rankSnapshots: { tier: string }[] })[]) {
  return new Map(players.map((p) => [p.id, p.rankSnapshots[0]?.tier]));
}

export function Finding({
  page,
  title,
  sub,
  mark,
  children,
}: {
  page: string;
  title: React.ReactNode;
  sub: React.ReactNode;
  /** Player dots or a champion icon next to the headline. */
  mark?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <Panel aria-label={page} className="p-4 sm:p-6">
      <p className="text-sm font-semibold text-muted-foreground">{page}</p>
      <div className="mt-3 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-6">
        {mark && <span className="flex shrink-0">{mark}</span>}
        <div className="min-w-0 max-w-full">
          <h1 className="text-[clamp(28px,4vw,48px)] leading-[1.06] font-bold tracking-tight text-balance break-words">{title}</h1>
          <p className="mt-2 text-[17px] text-muted-foreground">{sub}</p>
        </div>
      </div>
      {children}
    </Panel>
  );
}
