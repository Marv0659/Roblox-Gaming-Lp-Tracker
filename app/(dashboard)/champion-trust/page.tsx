import Link from "next/link";
import { getGlobalChampionTrustLeaderboards } from "@/lib/champion-trust-leaderboard";
import type { GlobalChampionTrustLeaderboards, GlobalChampionTrustRow } from "@/lib/champion-trust-leaderboard";
import { getChampionIdsByName } from "@/lib/champion-ids";
import { championLabel } from "@/lib/champion-names";
import { cn } from "@/lib/utils";
import { Finding } from "@/components/finding";
import { ChampionIcon, Panel, SectionTitle } from "@/components/lol";

export const dynamic = "force-dynamic";

function wrTone(winrate: number): string {
  if (winrate >= 55) return "text-win";
  if (winrate < 45) return "text-loss";
  return "text-foreground";
}

/** The pick worth talking about first: the worst fraud, or the best thing we have instead. */
function headline(data: GlobalChampionTrustLeaderboards): { row: GlobalChampionTrustRow; title: string; quip: string } | null {
  const [fraud] = data.fraudulentComfortPicks;
  if (fraud) {
    return {
      row: fraud,
      title: `${fraud.gameName} needs to put ${championLabel(fraud.championName)} down`,
      quip: "The biggest fake comfort pick of you all.",
    };
  }
  const [trusted] = data.mostTrustedPicks;
  if (trusted) {
    return {
      row: trusted,
      title: `${trusted.gameName} on ${championLabel(trusted.championName)} is money in the bank`,
      quip: "The most trusted pick you have.",
    };
  }
  const [pocket] = data.hiddenPocketPicks;
  if (pocket) {
    return {
      row: pocket,
      title: `${pocket.gameName} is hiding a good ${championLabel(pocket.championName)}`,
      quip: "Somebody make them play it more.",
    };
  }
  const [coinflip] = data.coinflipPicks;
  if (coinflip) {
    return {
      row: coinflip,
      title: `${coinflip.gameName} on ${championLabel(coinflip.championName)} is a coinflip`,
      quip: "Could go either way. Usually does.",
    };
  }
  return null;
}

function TrustRow({ row, championId }: { row: GlobalChampionTrustRow; championId?: number }) {
  return (
    <Link href={`/players/${row.playerId}`} title={row.shortReason} className="group flex min-h-15 items-center gap-3 py-2.5">
      <ChampionIcon championId={championId} championName={row.championName} className="size-11 rounded-xl" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base leading-snug font-semibold group-hover:underline">{championLabel(row.championName)}</span>
        <span className="block truncate text-[15px] leading-snug">{row.gameName}</span>
        <span className="mt-0.5 block text-[13px] text-muted-foreground tabular-nums">
          {row.wins}W {row.losses}L · {row.avgKda.toFixed(2)} KDA
          {row.recentWinrate != null && ` · recent ${Math.round(row.recentWinrate)}%`}
        </span>
      </span>
      <span className={cn("shrink-0 text-xl font-bold tracking-tight tabular-nums", wrTone(row.winrate))}>{Math.round(row.winrate)}%</span>
    </Link>
  );
}

function CategoryPanel({
  title,
  description,
  rows,
  emptyMessage,
  championIds,
}: {
  title: string;
  description: string;
  rows: GlobalChampionTrustRow[];
  emptyMessage: string;
  championIds: Record<string, number>;
}) {
  return (
    <Panel aria-label={title} className="min-w-0 p-4 sm:p-6">
      <SectionTitle>{title}</SectionTitle>
      <p className="mt-0.5 text-[15px] text-muted-foreground">{rows.length === 0 ? emptyMessage : description}</p>
      {rows.length > 0 && (
        <ul className="mt-2">
          {rows.map((row, i) => (
            <li key={`${row.playerId}-${row.championName}-${i}`} className="border-b border-border last:border-b-0">
              <TrustRow row={row} championId={championIds[row.championName]} />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

const LABEL_RULES = [
  ["Trusted", "8+ games, at least 52% win rate, no big recent swing."],
  ["Coinflip", "A real sample with a 48–52% win rate, or sharp recent swings."],
  ["Too early", "Fewer than 5 games. Never used for high-volume champions."],
];

export default async function ChampionTrustPage() {
  const data = await getGlobalChampionTrustLeaderboards();
  const championIds = await getChampionIdsByName(
    [...data.fraudulentComfortPicks, ...data.coinflipPicks, ...data.mostTrustedPicks, ...data.hiddenPocketPicks].map(
      (r) => r.championName
    )
  );
  const top = headline(data);

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-4 py-4 sm:px-6">
      {top ? (
        <Finding
          page="Champion trust"
          title={top.title}
          sub={
            <>
              <span className={cn("font-semibold", wrTone(top.row.winrate))}>{Math.round(top.row.winrate)}% won</span> over{" "}
              {top.row.games} games. {top.quip}
            </>
          }
          mark={
            <ChampionIcon
              championId={championIds[top.row.championName]}
              championName={top.row.championName}
              className="size-21 rounded-3xl text-2xl"
            />
          }
        />
      ) : (
        <Finding
          page="Champion trust"
          title="No champion has earned any trust yet"
          sub="Play a few games on the same pick, then sync. We will be judging."
        />
      )}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="grid min-w-0 gap-4">
          <CategoryPanel
            title="Fake comfort picks"
            description="Played a lot, results don’t back it up."
            rows={data.fraudulentComfortPicks}
            emptyMessage="Nobody qualifies yet. Needs 5+ games on a top-3 champion under 45% win rate."
            championIds={championIds}
          />
          <CategoryPanel
            title="Coinflips"
            description="Could go either way; inconsistent results."
            rows={data.coinflipPicks}
            emptyMessage="No coinflip picks yet."
            championIds={championIds}
          />
        </div>
        <div className="grid min-w-0 gap-4">
          <CategoryPanel
            title="Most trusted"
            description="Big sample, reliably good results."
            rows={data.mostTrustedPicks}
            emptyMessage="No trusted picks yet. Needs 8+ games with stable positive results."
            championIds={championIds}
          />
          <CategoryPanel
            title="Pocket picks"
            description="Low volume but surprisingly strong (3–8 games, 60%+ win rate)."
            rows={data.hiddenPocketPicks}
            emptyMessage="No pocket picks yet. Needs 3–8 games with 60%+ win rate."
            championIds={championIds}
          />
        </div>
      </div>

      <Panel aria-label="How the labels work" className="p-4 sm:p-6">
        <SectionTitle>How the labels work</SectionTitle>
        <dl className="mt-3 grid gap-3 md:grid-cols-3">
          {LABEL_RULES.map(([label, rule]) => (
            <div key={label} className="rounded-2xl bg-surface-2 px-4 py-3.5 text-[15px]">
              <dt className="font-semibold">{label}</dt>
              <dd className="mt-0.5 text-muted-foreground">{rule}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    </div>
  );
}
