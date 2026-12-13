"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { X } from "lucide-react";
import { addLastHopeGoal, removeLastHopeGoal } from "@/app/actions/last-hope";
import { Panel, SectionTitle } from "@/components/lol";
import { Button } from "@/components/ui/button";
import { GOAL_METRICS, type GoalMetric } from "@/lib/last-hope/config";
import { cn } from "@/lib/utils";

export interface GoalView {
  id: string;
  metric: GoalMetric;
  text: string;
  week: { games: number; hits: number; hitRate: number | null; average: string; onTrack: boolean | null };
  overall: { hitRate: number | null; average: string };
}

export function GoalsPanel({ goals }: { goals: GoalView[] }) {
  const router = useRouter();
  const [metric, setMetric] = useState<GoalMetric>("csAt10");
  const [comparator, setComparator] = useState<"gte" | "lte">(GOAL_METRICS.csAt10.defaultComparator);
  const [target, setTarget] = useState<string>(String(GOAL_METRICS.csAt10.defaultTarget));
  const [pending, setPending] = useState(false);

  function pickMetric(m: GoalMetric) {
    setMetric(m);
    setComparator(GOAL_METRICS[m].defaultComparator);
    setTarget(String(GOAL_METRICS[m].defaultTarget));
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    const r = await addLastHopeGoal(metric, comparator, Number.parseFloat(target));
    setPending(false);
    if (!r.ok) toast.error(r.error);
    router.refresh();
  }

  async function remove(id: string) {
    const r = await removeLastHopeGoal(id);
    if (!r.ok) toast.error(r.error);
    router.refresh();
  }

  const field = "h-10 rounded-lg border border-input bg-card px-3 text-sm";

  return (
    <Panel aria-label="Goals" className="flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <SectionTitle>Goals</SectionTitle>
        <span className="text-xs text-faint">This week = last 7 days · a hit is one game meeting the target</span>
      </div>

      {goals.length === 0 ? (
        <p className="text-sm text-muted-foreground">No goals yet. Pick one or two below; more than three is noise.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {goals.map((g) => (
            <li key={g.id} className="flex items-center gap-3 rounded-xl bg-surface-2 px-4 py-3">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm font-semibold">{g.text}</span>
                <span className="text-xs text-muted-foreground">
                  This week:{" "}
                  {g.week.games === 0
                    ? "no games"
                    : `${g.week.hits}/${g.week.games} games (${Math.round(g.week.hitRate ?? 0)}%) · avg ${g.week.average}`}
                  {" · "}All shown games: {g.overall.hitRate != null ? `${Math.round(g.overall.hitRate)}%` : "—"} · avg{" "}
                  {g.overall.average}
                </span>
              </div>
              {g.week.onTrack != null && (
                <span
                  className={cn(
                    "shrink-0 rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide",
                    g.week.onTrack ? "bg-win-soft text-win" : "bg-loss-soft text-loss"
                  )}
                >
                  {g.week.onTrack ? "On track" : "Off track"}
                </span>
              )}
              <button
                type="button"
                onClick={() => remove(g.id)}
                aria-label={`Remove goal ${g.text}`}
                className="rounded-md p-1 text-faint hover:bg-card hover:text-foreground"
              >
                <X className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={add} className="flex flex-wrap items-center gap-2">
        <select aria-label="Metric" value={metric} onChange={(e) => pickMetric(e.target.value as GoalMetric)} className={field}>
          {(Object.keys(GOAL_METRICS) as GoalMetric[]).map((m) => (
            <option key={m} value={m}>
              {GOAL_METRICS[m].label}
            </option>
          ))}
        </select>
        <select
          aria-label="Comparator"
          value={comparator}
          onChange={(e) => setComparator(e.target.value as "gte" | "lte")}
          className={field}
        >
          <option value="gte">at least</option>
          <option value="lte">at most</option>
        </select>
        <input
          aria-label="Target"
          type="number"
          step="any"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          className={cn(field, "w-24")}
        />
        <Button type="submit" disabled={pending} className="h-10 bg-brand px-4 font-semibold text-[#15181d] hover:bg-brand/90">
          Add goal
        </Button>
      </form>
    </Panel>
  );
}
