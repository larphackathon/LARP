"use client";

import { CartesianGrid, ResponsiveContainer, Scatter, ScatterChart as RScatterChart, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import { formatValue } from "@/lib/format";
import { AXIS_LINE, AXIS_TICK, GRID, TooltipBox, yTick } from "./chart-kit";

export interface ScatterPoint {
  id: string;
  label: string;
  x: number;
  y: number;
  highlight?: boolean;
}

export interface ScatterChartProps {
  points: ScatterPoint[];
  xLabel: string;
  yLabel: string;
  height?: number;
  ariaLabel: string;
}

/** One dot per entity on two axes with their own units. Highlighted entities are larger and named; others stay muted. */
export function ScatterChart({ points, xLabel, yLabel, height = 300, ariaLabel }: ScatterChartProps) {
  const base = points.filter((p) => !p.highlight);
  const hi = points.filter((p) => p.highlight);
  function DotTooltip({ active, payload }: TooltipContentProps) {
    if (!active || !payload?.length) return null;
    const p = payload[0].payload as ScatterPoint;
    return (
      <TooltipBox title={p.label}>
        <p>
          {xLabel}: {formatValue(p.x)}
        </p>
        <p>
          {yLabel}: {formatValue(p.y)}
        </p>
      </TooltipBox>
    );
  }
  return (
    <div role="img" aria-label={ariaLabel}>
      <ResponsiveContainer width="100%" height={height} initialDimension={{ width: 560, height }}>
        <RScatterChart margin={{ top: 10, right: 24, bottom: 18, left: 8 }}>
          <CartesianGrid {...GRID} vertical />
          <XAxis
            type="number"
            dataKey="x"
            name={xLabel}
            tickLine={false}
            axisLine={AXIS_LINE}
            tick={AXIS_TICK}
            tickFormatter={yTick}
            label={{ value: xLabel, position: "insideBottom", offset: -12, style: { fill: "var(--ink-3)", fontSize: 11, fontFamily: "var(--font-mono)" } }}
          />
          <YAxis
            type="number"
            dataKey="y"
            name={yLabel}
            tickLine={false}
            axisLine={false}
            tick={AXIS_TICK}
            width={62}
            tickFormatter={yTick}
            label={{ value: yLabel, angle: -90, position: "insideLeft", offset: 14, style: { fill: "var(--ink-3)", fontSize: 11, fontFamily: "var(--font-mono)", textAnchor: "middle" } }}
          />
          <Tooltip content={DotTooltip} cursor={{ strokeDasharray: "2 3" }} isAnimationActive={false} />
          <Scatter data={base} fill="var(--cat-1)" fillOpacity={0.45} isAnimationActive={false} shape="circle" />
          <Scatter
            data={hi}
            fill="var(--cat-2)"
            stroke="var(--surface)"
            strokeWidth={2}
            isAnimationActive={false}
            shape="circle"
            label={{ dataKey: "label", position: "right", fill: "var(--ink)", fontSize: 11 }}
          />
        </RScatterChart>
      </ResponsiveContainer>
    </div>
  );
}
