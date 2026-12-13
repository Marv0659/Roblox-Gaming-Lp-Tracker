import Link from "next/link";
import { notFound } from "next/navigation";
import { ChampionIcon, Eyebrow, Panel, prettyTier, SectionTitle, Segmented, TierEmblem } from "@/components/lol";
import { tierColor } from "@/lib/tier-colors";
import { cn, formatShortDate } from "@/lib/utils";
import {
  BENCHMARK_SOURCE,
  BENCHMARK_TIERS,
  CHAMPION_CSM_EMERALD_PLUS,
  DEFAULT_TARGET_TIER,
  gradeTone,
  GOAL_METRICS,
  LAST_HOPE_PATH,
  RULE_OF_THUMB,
  TIER_BENCHMARKS,
  type BenchmarkTier,
} from "@/lib/last-hope/config";
import { getLastHopeData } from "@/lib/last-hope/data";
import { resolveChampionIds } from "@/lib/last-hope/champion-keys";
import {
  averages,
  csAt10,
  formatMetric,
  goalProgress,
  groupBy,
  laneVsGame,
  reviewSummary,
  performanceScore,
  scoreGrade,
  type GroupRow,
  type LastHopeGame,
} from "@/lib/last-hope/stats";
import { BackfillButton } from "./backfill-button";
import { GoalsPanel, type GoalView } from "./goals-panel";
import { ReviewList, TagChip, type ReviewGame } from "./review-list";
import { TrendChart } from "./trend-chart";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const metadata = { title: "Last Hope · LP Tracker" };

const GAME_COUNTS = [20, 50, 100] as const;
const DAY = 24 * 60 * 60 * 1000;

type SearchParams = Promise<{ games?: string; role?: string; target?: string }>;

const fmt = (v: number | null, d = 1, unit = "") => (v == null ? "—" : `${v.toFixed(d)}${unit}`);
const signed = (v: number | null, d = 0) => (v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(d)}`);
const mmss = (s: number | null) =>
  s == null ? "—" : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const pct = (v: number | null) => (v == null ? "—" : `${Math.round(v * 100)}%`);

function BenchTile({
  label,
  value,
  bench,
  benchLabel,
  better,
  delta,
}: {
  label: string;
  value: string;
  bench: string;
  benchLabel: string;
  /** null = no comparison possible */
  better: boolean | null;
  delta: string;
}) {
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-border bg-card px-4 py-4">
      <Eyebrow>{label}</Eyebrow>
      <div className="font-display text-3xl font-bold leading-none tabular-nums">{value}</div>
      <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
        <span>
          {benchLabel} {bench}
        </span>
        {better != null && (
          <span className={cn("font-semibold", better ? "text-win" : "text-loss")}>
            {better ? "▲" : "▼"} {delta}
          </span>
        )}
      </div>
    </div>
  );
}

function compare(mine: number | null, bench: number, higherIsBetter: boolean, d = 1, scale = 1) {
  if (mine == null) return { better: null, delta: "" };
  const diff = (mine - bench) * scale;
  return { better: higherIsBetter ? diff >= 0 : diff <= 0, delta: `${diff > 0 ? "+" : ""}${diff.toFixed(d)}` };
}

function GroupTable({
  title,
  rows,
  empty,
  showCsmBench = false,
  variant = "lane",
  note,
  scrollable = false,
  scoreByKey,
}: {
  title: string;
  /** Average performance score per row key; adds a Score column when given. */
  scoreByKey?: Map<string, number>;
  /** Cap the table height and scroll vertically, keeping the header pinned. */
  scrollable?: boolean;
  rows: GroupRow[];
  empty: string;
  showCsmBench?: boolean;
  /** lane: your gold/CS lead at 15. support: your early deaths instead (support gold/CS is meaningless). */
  variant?: "lane" | "support";
  note?: string;
}) {
  return (
    <Panel aria-label={title} className="overflow-hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-5 py-4">
        <SectionTitle>{title}</SectionTitle>
        {note && <span className="text-xs text-faint">{note}</span>}
      </div>
      {rows.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <div className={cn("overflow-x-auto", scrollable && "max-h-[420px] overflow-y-auto")}>
          <table className="w-full text-sm tabular-nums">
            <thead
              className={cn(
                "text-left text-[11px] uppercase tracking-wider text-faint",
                scrollable && "sticky top-0 z-10 bg-card"
              )}
            >
              <tr className="border-b border-border">
                <th className="px-5 py-2 font-semibold">Champion</th>
                <th className="px-3 py-2 font-semibold">Games</th>
                {scoreByKey && (
                  <th className="px-3 py-2 font-semibold" title="Average performance score on this champion in the games shown">
                    Avg score
                  </th>
                )}
                <th className="px-3 py-2 font-semibold">Win %</th>
                <th className="px-3 py-2 font-semibold">CS/min</th>
                <th className="px-3 py-2 font-semibold">Deaths</th>
                <th className="px-3 py-2 font-semibold">Dmg share</th>
                {variant === "lane" ? (
                  <>
                    <th className="px-3 py-2 font-semibold" title="Your gold minus your lane opponent's at 15:00, averaged">Your gold diff @15</th>
                    <th className="px-3 py-2 font-semibold" title="Your CS minus your lane opponent's at 15:00, averaged">Your CS diff @15</th>
                  </>
                ) : (
                  <>
                    <th className="px-3 py-2 font-semibold" title="Your deaths before 15:00, averaged">Your deaths before 15</th>
                    <th className="px-3 py-2 font-semibold" title="Share of games with no deaths before 15:00">Clean lanes</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const bench = showCsmBench ? CHAMPION_CSM_EMERALD_PLUS[r.key] : undefined;
                return (
                  <tr key={r.key} className="border-b border-border last:border-b-0">
                    <td className="px-5 py-2">
                      <span className="flex items-center gap-2.5">
                        <ChampionIcon championId={r.championId} championName={r.key} className="size-7" />
                        <span className="font-semibold">{r.key}</span>
                      </span>
                    </td>
                    <td className="px-3 py-2">{r.games}</td>
                    {scoreByKey && (() => {
                      const sc = scoreByKey.get(r.key);
                      return (
                        <td className="px-3 py-2">
                          {sc == null ? (
                            "—"
                          ) : (
                            <span className={cn("inline-flex items-baseline gap-1 rounded-md px-2 py-0.5", gradeTone(scoreGrade(sc)))}>
                              <span className="font-bold">{Math.round(sc)}</span>
                              <span className="text-[11px] font-bold">{scoreGrade(sc)}</span>
                            </span>
                          )}
                        </td>
                      );
                    })()}
                    <td
                      className={cn(
                        "px-3 py-2 font-semibold",
                        r.winrate != null && r.games >= 3 && (r.winrate >= 52 ? "text-win" : r.winrate < 45 ? "text-loss" : "")
                      )}
                    >
                      {fmt(r.winrate, 0, "%")}
                    </td>
                    <td className="px-3 py-2">
                      {fmt(r.csPerMin)}
                      {bench != null && r.csPerMin != null && (
                        <span
                          className={cn("ml-1.5 text-xs", r.csPerMin >= bench ? "text-win" : "text-loss")}
                          title={`Emerald+ average on ${r.key}: ${bench}`}
                        >
                          ({signed(r.csPerMin - bench, 1)})
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2">{fmt(r.deaths)}</td>
                    <td className="px-3 py-2">{pct(r.damageShare)}</td>
                    {variant === "lane" ? (
                      <>
                        <td className={cn("px-3 py-2", r.goldDiffAt15 != null && (r.goldDiffAt15 >= 0 ? "text-win" : "text-loss"))}>
                          {signed(r.goldDiffAt15)}
                        </td>
                        <td className="px-3 py-2">{signed(r.csDiffAt15)}</td>
                      </>
                    ) : (
                      <>
                        <td className={cn("px-3 py-2", r.deathsBefore15 != null && (r.deathsBefore15 <= 1 ? "text-win" : "text-loss"))}>
                          {fmt(r.deathsBefore15)}
                        </td>
                        <td className="px-3 py-2">{r.cleanLaneRate == null ? "—" : `${Math.round(r.cleanLaneRate)}%`}</td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

export default async function LastHopePage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const count = GAME_COUNTS.find((n) => String(n) === sp.games) ?? 50;
  const role = sp.role === "all" ? "all" : "adc";
  const target: BenchmarkTier = (BENCHMARK_TIERS as readonly string[]).includes(sp.target ?? "")
    ? (sp.target as BenchmarkTier)
    : DEFAULT_TARGET_TIER;

  const data = await getLastHopeData(count * 2);
  if (!data) notFound();

  const games: LastHopeGame[] = data.games
    .filter((g) => role === "all" || g.teamPosition === "BOTTOM")
    .slice(0, count);
  const avg = averages(games);
  const bench = TIER_BENCHMARKS[target];
  const tierName = prettyTier(target, "");

  const href = (patch: Partial<{ games: number; role: string; target: string }>) => {
    const p = new URLSearchParams({ games: String(count), role, target, ...Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, String(v)])) });
    return `${LAST_HOPE_PATH}?${p.toString()}`;
  };

  const chrono = [...games].reverse();
  const label = (g: LastHopeGame) => `${g.championName}${g.opponentChampionName ? ` vs ${g.opponentChampionName}` : ""} · ${formatShortDate(g.gameStartAt)} · ${g.win ? "W" : "L"}`;
  const csmPoints = chrono.map((g, i) => ({ n: i + 1, value: g.cs / Math.max(1, g.gameDuration / 60), label: label(g) }));
  const cs10Points = chrono.map((g, i) => ({ n: i + 1, value: csAt10(g), label: label(g) }));

  const lvg = laneVsGame(games);
  const laneTotal = Object.values(lvg).reduce((a, r) => a + r.wins + r.losses, 0);
  const losses = lvg.ahead.losses + lvg.even.losses + lvg.behind.losses;

  const champs = groupBy(games, (g) => g.championName, (g) => g.championId);
  const vsAdc = groupBy(games, (g) => g.opponentChampionName, (g) => g.opponentChampionId).filter((r) => r.games >= 2);
  const vsSupportRaw = groupBy(games, (g) => g.enemySupportChampionName).filter((r) => r.games >= 2);
  const needIds = [...champs, ...vsAdc, ...vsSupportRaw].filter((r) => !r.championId).map((r) => r.key);
  const resolvedIds = await resolveChampionIds(needIds);
  const withIds = (rows: GroupRow[]) => rows.map((r) => (r.championId ? r : { ...r, championId: resolvedIds[r.key] ?? null }));
  const vsSupport = withIds(vsSupportRaw);

  const weekAgo = data.loadedAt - 7 * DAY;
  const thisWeek = games.filter((g) => g.gameStartAt.getTime() >= weekAgo);
  const goalViews: GoalView[] = data.goals.map((goal) => {
    const w = goalProgress(goal, thisWeek);
    const o = goalProgress(goal, games);
    const m = GOAL_METRICS[goal.metric];
    return {
      id: goal.id,
      metric: goal.metric,
      text: `${m.label} ${goal.comparator === "gte" ? "≥" : "≤"} ${formatMetric(goal.metric, goal.target)}`,
      week: { games: w.games, hits: w.hits, hitRate: w.hitRate, average: formatMetric(goal.metric, w.average), onTrack: w.onTrack },
      overall: { hitRate: o.hitRate, average: formatMetric(goal.metric, o.average) },
    };
  });

  const review = reviewSummary(games);
  const scores = new Map(games.map((g) => [g.participantId, performanceScore(g, bench)]));
  const scoreOf = (g: LastHopeGame) => scores.get(g.participantId)!;
  const meanScore = (list: LastHopeGame[]) =>
    list.length ? list.reduce((a, g) => a + scoreOf(g).overall, 0) / list.length : null;
  const pillarMean = (k: "lane" | "fights" | "farm") => {
    const v = games.map((g) => scoreOf(g).pillars[k]).filter((x): x is number => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const avgScore = meanScore(games);
  const byScore = [...games].sort((a, b) => scoreOf(b).overall - scoreOf(a).overall);
  const champScores = new Map(
    champs.map((c) => [c.key, meanScore(games.filter((g) => g.championName === c.key)) ?? 0])
  );
  const scorePoints = chrono.map((g, i) => ({ n: i + 1, value: scoreOf(g).overall, label: label(g) }));
  const reviewGames: ReviewGame[] = games.slice(0, 30).map((g) => ({
    participantId: g.participantId,
    matchRowId: g.matchRowId,
    win: g.win,
    championId: g.championId,
    championName: g.championName,
    opponent: g.opponentChampionName,
    kda: `${g.kills}/${g.deaths}/${g.assists}`,
    when: formatShortDate(g.gameStartAt),
    laneLine: g.laning
      ? `CS@10 ${g.laning.csAt10} · gold@15 ${signed(g.laning.goldDiffAt15)} · ${g.laning.deathsBefore15} early death${g.laning.deathsBefore15 === 1 ? "" : "s"}`
      : null,
    tags: g.review?.tags ?? [],
    note: g.review?.note ?? "",
    score: {
      overall: scoreOf(g).overall,
      grade: scoreOf(g).grade,
      lane: scoreOf(g).pillars.lane,
      fights: scoreOf(g).pillars.fights,
      farm: scoreOf(g).pillars.farm,
    },
  }));

  const solo = data.solo;
  const cmp = {
    csm: compare(avg.csPerMin, bench.csPerMin, true, 2),
    cs10: compare(avg.csAt10, RULE_OF_THUMB.laneCsAt10, true, 0),
    deaths: compare(avg.deaths, bench.deaths, false, 1),
    dead: compare(avg.timeDead, bench.timeDead, false, 0),
    dmg: compare(avg.damageShare, RULE_OF_THUMB.damageShare, true, 0, 100),
    kp: compare(avg.killParticipation, RULE_OF_THUMB.killParticipation, true, 0, 100),
    vis: compare(avg.visionPerMin, bench.visionPerMin, true, 2),
    gold: compare(avg.goldDiffAt15, 0, true, 0),
  };

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-4 py-6 sm:px-6 md:px-10 md:py-8">
      <Link href={`/players/${data.player.id}`} className="text-[13px] text-muted-foreground hover:text-foreground">
        ← {data.player.gameName}&apos;s profile
      </Link>

      <Panel aria-label="Last Hope" className="flex flex-col gap-5 p-5 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <TierEmblem tier={solo?.tier} size={56} />
            <div className="flex flex-col gap-1">
              <Eyebrow>Last Hope · ADC climbing dashboard</Eyebrow>
              <h1 className="font-display text-4xl font-bold leading-none md:text-5xl">
                {data.player.gameName} <span className="font-semibold text-faint">#{data.player.tagLine}</span>
              </h1>
              <span className="text-sm text-muted-foreground">
                {solo ? (
                  <>
                    <span className={tierColor(solo.tier)}>{prettyTier(solo.tier, solo.rank)}</span> {solo.leaguePoints} LP ·{" "}
                  </>
                ) : null}
                {avg.games} games shown · {fmt(avg.winrate, 0, "%")} win rate · measured against {tierName}
              </span>
            </div>
          </div>
          <BackfillButton missing={data.missingDetail} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Segmented
            label="Games"
            options={GAME_COUNTS.map((n) => ({ label: `Last ${n}`, href: href({ games: n }), active: n === count }))}
          />
          <Segmented
            label="Role"
            options={[
              { label: "ADC only", href: href({ role: "adc" }), active: role === "adc" },
              { label: "All roles", href: href({ role: "all" }), active: role === "all" },
            ]}
          />
          <Segmented
            label="Benchmark"
            options={(["PLATINUM", "EMERALD", "DIAMOND", "MASTER"] as const).map((t) => ({
              label: prettyTier(t, ""),
              href: href({ target: t }),
              active: t === target,
            }))}
          />
        </div>
        {(review.focus || review.notes[0]) && (
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 rounded-xl bg-surface-2 px-4 py-2.5 text-sm">
            <Eyebrow>Next game</Eyebrow>
            {review.focus && (
              <span>
                Fix: <span className="font-semibold text-loss">{review.focus.tag}</span>
              </span>
            )}
            {review.notes[0] && <span className="text-muted-foreground">Last note: “{review.notes[0].note}”</span>}
          </div>
        )}
        {avg.games > 0 && avg.laningGames < avg.games && (
          <p className="text-xs text-muted-foreground">
            Laning stats cover {avg.laningGames} of {avg.games} games. Older games need &quot;Pull detail&quot;; new games get it
            automatically on sync.
          </p>
        )}
      </Panel>

      <section aria-label="Key stats" className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        <BenchTile label="CS / min" value={fmt(avg.csPerMin, 2)} benchLabel={`${tierName} avg`} bench={bench.csPerMin.toFixed(2)} {...cmp.csm} />
        <BenchTile label="CS @ 10" value={fmt(avg.csAt10, 0)} benchLabel="Target" bench={String(RULE_OF_THUMB.laneCsAt10)} {...cmp.cs10} />
        <BenchTile label="Deaths" value={fmt(avg.deaths)} benchLabel={`${tierName} avg`} bench={bench.deaths.toFixed(1)} {...cmp.deaths} />
        <BenchTile label="Time dead" value={mmss(avg.timeDead)} benchLabel={`${tierName} avg`} bench={mmss(bench.timeDead)} {...cmp.dead} delta={cmp.dead.delta ? `${cmp.dead.delta}s` : ""} />
        <BenchTile label="Damage share" value={pct(avg.damageShare)} benchLabel="Target" bench={pct(RULE_OF_THUMB.damageShare)} {...cmp.dmg} delta={cmp.dmg.delta ? `${cmp.dmg.delta} pts` : ""} />
        <BenchTile label="Kill participation" value={pct(avg.killParticipation)} benchLabel="Target" bench={pct(RULE_OF_THUMB.killParticipation)} {...cmp.kp} delta={cmp.kp.delta ? `${cmp.kp.delta} pts` : ""} />
        <BenchTile label="Vision / min" value={fmt(avg.visionPerMin, 2)} benchLabel={`${tierName} avg`} bench={bench.visionPerMin.toFixed(2)} {...cmp.vis} />
        <BenchTile label="Gold diff @ 15" value={signed(avg.goldDiffAt15)} benchLabel="vs lane opponent" bench="" {...cmp.gold} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel aria-label="CS per minute trend" className="flex flex-col gap-3 p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <SectionTitle>CS / min</SectionTitle>
            <span className="text-xs text-faint">Oldest → newest · dashed = {tierName} bot lane avg</span>
          </div>
          <TrendChart points={csmPoints} benchmark={bench.csPerMin} benchmarkLabel={tierName} name="CS/min" decimals={2} />
        </Panel>
        <Panel aria-label="CS at 10 trend" className="flex flex-col gap-3 p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <SectionTitle>CS @ 10</SectionTitle>
            <span className="text-xs text-faint">Oldest → newest · dashed = target {RULE_OF_THUMB.laneCsAt10}</span>
          </div>
          <TrendChart points={cs10Points} benchmark={RULE_OF_THUMB.laneCsAt10} benchmarkLabel="Target" name="CS@10" decimals={0} />
        </Panel>
      </div>

      <Panel aria-label="Performance score" className="flex flex-col gap-4 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <SectionTitle>Performance score</SectionTitle>
          <span className="text-xs text-faint">
            0–100 per game vs {tierName} · 50 = {tierName} average · win or loss does not count
          </span>
        </div>
        {avgScore == null ? (
          <p className="text-sm text-muted-foreground">No games in this filter.</p>
        ) : (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
            <div className="flex flex-col gap-3">
              <div className="flex items-baseline gap-3">
                <span className="font-display text-5xl font-bold leading-none tabular-nums">{Math.round(avgScore)}</span>
                <span className={cn("rounded-md px-2 py-0.5 text-sm font-bold", gradeTone(scoreGrade(avgScore)))}>
                  {scoreGrade(avgScore)}
                </span>
                <span className="text-sm text-muted-foreground">average</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ["lane", "Lane"],
                    ["fights", "Fights"],
                    ["farm", "Farm & vision"],
                  ] as const
                ).map(([k, l]) => {
                  const v = pillarMean(k);
                  return (
                    <div key={k} className="flex flex-col gap-0.5 rounded-xl bg-surface-2 px-3 py-2">
                      <span className="text-[11px] uppercase tracking-wider text-faint">{l}</span>
                      <span className="font-display text-xl font-bold tabular-nums">{v == null ? "—" : Math.round(v)}</span>
                    </div>
                  );
                })}
              </div>
              <div className="text-sm text-muted-foreground">
                In wins {fmt(meanScore(games.filter((g) => g.win)), 0)} · in losses{" "}
                {fmt(meanScore(games.filter((g) => !g.win)), 0)}
              </div>
              <div className="flex flex-col gap-1 text-sm">
                {[
                  ["Best", byScore[0]],
                  ["Worst", byScore[byScore.length - 1]],
                ].map(([k, g]) => {
                  const game = g as LastHopeGame;
                  return (
                    <span key={k as string}>
                      <span className="text-faint">{k as string}:</span> {Math.round(scoreOf(game).overall)} on {game.championName}
                      {game.opponentChampionName ? ` vs ${game.opponentChampionName}` : ""} ({game.win ? "W" : "L"},{" "}
                      {formatShortDate(game.gameStartAt)})
                    </span>
                  );
                })}
              </div>
            </div>
            <TrendChart points={scorePoints} benchmark={50} benchmarkLabel={tierName} name="Score" decimals={0} />
          </div>
        )}
        <p className="text-xs text-faint">
          Lane (35%): CS@10, gold and CS diff at 15, deaths before 15. Fights (40%): damage share, kill participation,
          deaths, time dead. Farm & vision (25%): CS/min, vision/min. S 80+, A 65+, B 50+, C 35+, D below.
        </p>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel aria-label="Lost lane or lost game" className="flex flex-col gap-4 p-5">
          <div className="flex flex-col gap-1">
            <SectionTitle>Lost lane or lost game?</SectionTitle>
            <span className="text-xs text-faint">
              Gold vs your lane opponent at 15:00. Ahead/behind = {RULE_OF_THUMB.laneGoldSwing}+ gold.
            </span>
          </div>
          {laneTotal === 0 ? (
            <p className="text-sm text-muted-foreground">Needs laning data. Hit &quot;Pull detail&quot; above.</p>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2 text-center">
                {(["ahead", "even", "behind"] as const).map((s) => {
                  const r = lvg[s];
                  const n = r.wins + r.losses;
                  return (
                    <div key={s} className="flex flex-col gap-1 rounded-xl bg-surface-2 px-3 py-3">
                      <Eyebrow>{s} at 15</Eyebrow>
                      <span className="font-display text-2xl font-bold tabular-nums">
                        {r.wins}W {r.losses}L
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {n ? `${Math.round((r.wins / n) * 100)}% win · ${Math.round((n / laneTotal) * 100)}% of games` : "—"}
                      </span>
                    </div>
                  );
                })}
              </div>
              <p className="text-sm text-[#cdd2d9]">
                {losses === 0
                  ? "No losses with laning data. Keep it up."
                  : `Of ${losses} losses, ${lvg.ahead.losses} came after winning lane and ${lvg.even.losses} from an even lane: those are the games decided after laning (rotations, fights, team). ${lvg.behind.losses} started with a lost lane: that part is yours to fix first.`}
              </p>
            </>
          )}
        </Panel>

        <Panel aria-label="Early game" className="flex flex-col gap-4 p-5">
          <SectionTitle>Early game</SectionTitle>
          <div className="grid grid-cols-2 gap-2">
            {[
              { k: "Deaths before 15", v: fmt(avg.deathsBefore15, 1) },
              {
                k: "Games with 0 early deaths",
                v: avg.laningGames
                  ? `${Math.round((games.filter((g) => g.laning && g.laning.deathsBefore15 === 0).length / avg.laningGames) * 100)}%`
                  : "—",
              },
              { k: "CS @ 15", v: fmt(avg.csAt15, 0) },
              { k: "CS diff @ 15", v: signed(avg.csDiffAt15) },
              { k: "First item", v: mmss(avg.firstItemAt) },
              { k: "Solo kills / game", v: fmt(games.length ? games.reduce((a, g) => a + (g.soloKills ?? 0), 0) / games.length : null, 2) },
            ].map((s) => (
              <div key={s.k} className="flex flex-col gap-0.5 rounded-xl bg-surface-2 px-3 py-2.5">
                <span className="text-[11px] uppercase tracking-wider text-faint">{s.k}</span>
                <span className="font-display text-xl font-bold tabular-nums">{s.v}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <GroupTable
        title="Champions"
        rows={withIds(champs)}
        empty="No games in this filter."
        showCsmBench
        scoreByKey={champScores}
      />

      <div className="flex flex-col gap-6">
        <GroupTable
          title="Vs enemy ADC"
          rows={withIds(vsAdc)}
          scrollable
          note="Champion = enemy ADC · stats are yours"
          empty="Needs 2+ games against the same ADC (with detail pulled)."
        />
        <GroupTable
          title="Vs enemy support"
          rows={vsSupport}
          scrollable
          variant="support"
          note="Champion = enemy support · stats are yours"
          empty="Needs 2+ games against the same support (with detail pulled)."
        />
      </div>

      <GoalsPanel goals={goalViews} />

      <div className="flex flex-col gap-6">
        <Panel aria-label="Review summary" className="flex flex-col gap-4 p-5">
          <SectionTitle>What your reviews say</SectionTitle>
          {review.reviewed === 0 ? (
            <p className="text-sm text-muted-foreground">
              Review a few games and your next-game focus, strengths and notes show up here.
            </p>
          ) : (
            <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-4">
              {review.focus && (
                <div className="flex flex-col gap-1 rounded-xl border border-loss-solid/40 bg-loss-soft/40 px-3 py-2.5">
                  <Eyebrow className="text-loss">Fix next game</Eyebrow>
                  <span className="text-sm font-semibold">{review.focus.tag}</span>
                  <span className="text-xs text-muted-foreground">
                    In {review.focus.count} of your last {review.focus.of} reviewed games
                  </span>
                </div>
              )}
              {review.strength && (
                <div className="flex flex-col gap-1 rounded-xl border border-win-solid/40 bg-win-soft/40 px-3 py-2.5">
                  <Eyebrow className="text-win">Keep doing</Eyebrow>
                  <span className="text-sm font-semibold">{review.strength.tag}</span>
                  <span className="text-xs text-muted-foreground">
                    In {review.strength.count} of your last {review.strength.of} reviewed games
                  </span>
                </div>
              )}
              {(["negative", "positive", "neutral"] as const).map((tone) => {
                const rows = review.tags.filter((t) => t.tone === tone);
                if (rows.length === 0) return null;
                return (
                  <div key={tone} className="flex flex-col gap-1.5">
                    <Eyebrow>{tone === "negative" ? "Mistakes" : tone === "positive" ? "Did well" : "Out of my hands"}</Eyebrow>
                    <ul className="flex flex-col gap-1.5 text-sm">
                      {rows.map((t) => (
                        <li key={t.tag} className="flex items-center justify-between gap-3">
                          <TagChip tag={t.tag} />
                          <span className="text-xs tabular-nums text-muted-foreground">
                            {t.count}× · {t.wins}W {t.losses}L
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
              {review.notes.length > 0 && (
                <div className="flex flex-col gap-2">
                  <Eyebrow>Latest notes</Eyebrow>
                  <ul className="flex flex-col gap-2">
                    {review.notes.map((n) => (
                      <li key={n.participantId} className="flex flex-col gap-0.5 border-l-2 border-brand/60 pl-2.5">
                        <span className="text-sm">{n.note}</span>
                        <span className="text-xs text-faint">
                          {n.championName} · {n.win ? "Win" : "Loss"} · {formatShortDate(n.gameStartAt)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </Panel>
        <ReviewList games={reviewGames} />
      </div>

      <Panel aria-label="Score legend" className="flex flex-col gap-3 p-5">
        <SectionTitle>Score legend</SectionTitle>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {(
            [
              ["S", "80–100", "Carried. Well above " + tierName + " average across the board."],
              ["A", "65–79", "Strong game. Clearly above " + tierName + " average."],
              ["B", "50–64", "Solid. At or a bit above " + tierName + " average."],
              ["C", "35–49", "Below " + tierName + " average. Something leaked: check lane and deaths."],
              ["D", "0–34", "Rough game. Well below " + tierName + " average."],
            ] as const
          ).map(([g, range, text]) => (
            <div key={g} className="flex flex-col gap-1.5 rounded-xl bg-surface-2 px-3 py-3">
              <span className="flex items-baseline gap-2">
                <span className={cn("rounded-md px-2 py-0.5 text-sm font-bold", gradeTone(g))}>{g}</span>
                <span className="text-sm font-semibold tabular-nums">{range}</span>
              </span>
              <span className="text-xs text-muted-foreground">{text}</span>
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          50 = exactly {tierName} bot-lane average (change it with the benchmark buttons at the top). Win or loss is not part
          of the score. Lane 35% (CS@10, gold and CS diff at 15, deaths before 15) · Fights 40% (damage share, kill
          participation, deaths, time dead) · Farm &amp; vision 25% (CS/min, vision/min).
        </p>
      </Panel>

      <p className="text-xs text-faint">
        Benchmarks: {BENCHMARK_SOURCE}. CS@10, damage share and kill participation targets are rules of thumb.
      </p>
    </div>
  );
}
