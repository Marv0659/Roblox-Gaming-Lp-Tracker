"use client";

import { CartesianGrid, Scatter, ScatterChart, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { ladderLpLabel } from "@/lib/rank-utils";
import { formatShortDate } from "@/lib/utils";
import type { LpPoint, LpTrack } from "@/lib/rivals";
import { SIDE_COLOR } from "./sides";

interface Racer {
  name: string;
  track: LpTrack;
}

type Dot = LpPoint & { name: string };

/**
 * Both players' rank readings on one ladder. Every reading is a dot. They are joined as steps while
 * they are close together, and by a faint dashed line across a stretch where nothing was saved.
 */
export function LpRaceChart({ a, b }: { a: Racer; b: Racer }) {
  const racers = [
    { ...a, side: "a" as const, shape: "circle" as const },
    { ...b, side: "b" as const, shape: "diamond" as const },
  ];
  const values = racers.flatMap((r) => r.track.points.map((p) => p.ladder));
  const min = Math.floor((Math.min(...values) - 10) / 100) * 100;
  const max = Math.ceil((Math.max(...values) + 10) / 100) * 100;
  // A line per division gets crowded when the two are far apart; then one per two or four.
  const step = max - min <= 700 ? 100 : max - min <= 1400 ? 200 : 400;
  const ticks: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max; v += step) ticks.push(v);

  return (
    <ChartContainer config={{} satisfies ChartConfig} className="aspect-auto h-[260px] w-full">
      <ScatterChart margin={{ left: 4, right: 12, top: 12, bottom: 0 }}>
        <CartesianGrid vertical={false} strokeDasharray="4 4" stroke="var(--border)" />
        <XAxis
          dataKey="t"
          type="number"
          scale="time"
          domain={["dataMin", "dataMax"]}
          tickFormatter={(t: number) => formatShortDate(new Date(t))}
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={40}
        />
        <YAxis
          dataKey="ladder"
          type="number"
          domain={[min, max]}
          ticks={ticks}
          tickFormatter={ladderLpLabel}
          tickLine={false}
          axisLine={false}
          width={52}
        />
        <ChartTooltip
          cursor={false}
          content={({ active, payload }) => {
            const dot = payload?.[0]?.payload as Dot | undefined;
            if (!active || !dot) return null;
            return (
              <div className="rounded-xl border border-border bg-popover px-3 py-2 text-[13px] text-popover-foreground shadow-xl">
                <p className="font-semibold">{dot.name}</p>
                <p>{dot.label}</p>
                <p className="text-muted-foreground">{formatShortDate(new Date(dot.t))}</p>
              </div>
            );
          }}
        />
        {racers.flatMap((r) =>
          r.track.holes.map((hole, i) => (
            <Scatter
              key={`${r.side}-hole-${i}`}
              data={hole}
              line={{ stroke: SIDE_COLOR[r.side], strokeWidth: 1.5, strokeDasharray: "2 5", opacity: 0.7 }}
              shape={() => <g />}
              isAnimationActive={false}
            />
          ))
        )}
        {racers.flatMap((r) =>
          r.track.runs.map((run, i) => (
            <Scatter
              key={`${r.side}-run-${i}`}
              data={run.map((p): Dot => ({ ...p, name: r.name }))}
              line={{ stroke: SIDE_COLOR[r.side], strokeWidth: 2 }}
              lineJointType="stepAfter"
              shape={r.shape}
              fill={SIDE_COLOR[r.side]}
              stroke="var(--card)"
              strokeWidth={1}
              isAnimationActive={false}
            />
          ))
        )}
      </ScatterChart>
    </ChartContainer>
  );
}
