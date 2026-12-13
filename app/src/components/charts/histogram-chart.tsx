"use client";

import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import { formatValue } from "@/lib/format";
import { AXIS_LINE, AXIS_TICK, GRID, TooltipBox, yTick } from "./chart-kit";

export interface HistogramChartProps {
  bins: { from: number; to: number; count: number }[];
  unitLabel: string;
  median: number | null;
  p10: number | null;
  p90: number | null;
  height?: number;
  ariaLabel: string;
}

/** Distribution of values in the selection: equal-width bins with the median and the 10th/90th percentiles marked. */
export function HistogramChart({ bins, unitLabel, median, p10, p90, height = 220, ariaLabel }: HistogramChartProps) {
  const data = bins.map((b) => ({ mid: (b.from + b.to) / 2, from: b.from, to: b.to, count: b.count }));
  function HistTooltip({ active, payload }: TooltipContentProps) {
    if (!active || !payload?.length) return null;
    const d = payload[0].payload as (typeof data)[number];
    return (
      <TooltipBox title={`${formatValue(d.from)} to ${formatValue(d.to)} ${unitLabel}`}>
        <p>
          {d.count} value{d.count === 1 ? "" : "s"}
        </p>
      </TooltipBox>
    );
  }
  const near = (v: number | null) => (v === null ? undefined : data.reduce((a, b) => (Math.abs(b.mid - v) < Math.abs(a.mid - v) ? b : a)).mid);
  return (
    <div role="img" aria-label={ariaLabel}>
      <ResponsiveContainer width="100%" height={height} initialDimension={{ width: 480, height }}>
        <BarChart data={data} margin={{ top: 18, right: 12, bottom: 14, left: 0 }} barCategoryGap={1}>
          <CartesianGrid {...GRID} />
          <XAxis
            dataKey="mid"
            tickLine={false}
            axisLine={AXIS_LINE}
            tick={AXIS_TICK}
            tickFormatter={(v: number) => formatValue(v)}
            minTickGap={24}
            label={{ value: unitLabel, position: "insideBottom", offset: -10, style: { fill: "var(--ink-3)", fontSize: 11, fontFamily: "var(--font-mono)" } }}
          />
          <YAxis tickLine={false} axisLine={false} tick={AXIS_TICK} width={40} allowDecimals={false} tickFormatter={yTick} label={{ value: "count", angle: -90, position: "insideLeft", offset: 10, style: { fill: "var(--ink-3)", fontSize: 11, fontFamily: "var(--font-mono)" } }} />
          <Tooltip content={HistTooltip} cursor={{ fill: "var(--data-grid)" }} isAnimationActive={false} />
          <Bar dataKey="count" fill="var(--cat-1)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
          {[
            { v: near(p10), label: "P10" },
            { v: near(median), label: "median" },
            { v: near(p90), label: "P90" },
          ].map((r) => (r.v === undefined ? null : <ReferenceLine key={r.label} x={r.v} stroke="var(--ink-2)" strokeDasharray="2 3" label={{ value: r.label, position: "top", fill: "var(--ink-2)", fontSize: 11 }} />))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
