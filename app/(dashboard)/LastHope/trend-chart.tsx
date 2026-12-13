"use client";

import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";

export interface TrendPoint {
  /** 1 = oldest game shown. */
  n: number;
  value: number | null;
  label: string;
}

/**
 * One metric per game, oldest → newest, with a dashed benchmark line. One series, one axis.
 */
export function TrendChart({
  points,
  benchmark,
  benchmarkLabel,
  name,
  decimals = 1,
}: {
  points: TrendPoint[];
  benchmark: number | null;
  benchmarkLabel: string;
  name: string;
  decimals?: number;
}) {
  const data = points.filter((p) => p.value != null);
  if (data.length < 2) {
    return <p className="py-8 text-center text-sm text-muted-foreground">Not enough games with this stat yet.</p>;
  }
  const config = { value: { label: name, color: "var(--chart-1)" } } satisfies ChartConfig;
  const values = data.map((d) => d.value as number).concat(benchmark != null ? [benchmark] : []);
  const pad = (Math.max(...values) - Math.min(...values)) * 0.1 || 1;

  return (
    <ChartContainer config={config} className="aspect-auto h-[200px] w-full">
      <LineChart data={data} margin={{ left: 4, right: 12, top: 12, bottom: 0 }}>
        <CartesianGrid vertical={false} strokeDasharray="4 4" stroke="var(--border)" />
        <XAxis dataKey="n" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} tickFormatter={() => ""} />
        <YAxis
          domain={[Math.floor(Math.min(...values) - pad), Math.ceil(Math.max(...values) + pad)]}
          tickLine={false}
          axisLine={false}
          width={40}
          tickFormatter={(v: number) => v.toFixed(decimals > 1 ? 1 : 0)}
        />
        <ChartTooltip
          content={
            <ChartTooltipContent
              labelFormatter={(_, payload) => (payload?.[0]?.payload as TrendPoint | undefined)?.label ?? ""}
              formatter={(v) => [`${Number(v).toFixed(decimals)}`, ` ${name}`]}
            />
          }
        />
        {benchmark != null && (
          <ReferenceLine
            y={benchmark}
            stroke="var(--brand)"
            strokeDasharray="6 4"
            label={{ value: benchmarkLabel, position: "insideTopRight", fill: "var(--muted-foreground)", fontSize: 11 }}
          />
        )}
        <Line
          type="monotone"
          dataKey="value"
          stroke="var(--color-value)"
          strokeWidth={2}
          dot={{ r: 3 }}
          activeDot={{ r: 5 }}
          isAnimationActive={false}
        />
      </LineChart>
    </ChartContainer>
  );
}
