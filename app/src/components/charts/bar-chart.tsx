"use client";

import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import { formatValue } from "@/lib/format";
import { AXIS_LINE, AXIS_TICK, GRID, periodLabel, tickLabel, TooltipBox, yAxisLabel, yTick, type Resolution } from "./chart-kit";

export interface ColumnChartProps {
  points: { t: string; v: number | null }[];
  resolution: Resolution | string;
  unitLabel: string;
  height?: number;
  /**
   * "single": one hue (totals such as precipitation).
   * "diverging": values above zero in the warm pole, below in the cold pole. Used only when the
   * values are anomalies, so the sign means above or below the stated baseline.
   */
  mode?: "single" | "diverging";
  /** Name of the baseline for diverging bars, printed in the tooltip */
  baselineLabel?: string;
  ariaLabel: string;
}

/** Column chart over time. Bars start at zero; missing periods are empty, never zero-height bars. */
export function ColumnChart({ points, resolution, unitLabel, height = 240, mode = "single", baselineLabel, ariaLabel }: ColumnChartProps) {
  const data = points.map((p) => ({ t: p.t, v: p.v }));

  function ColumnTooltip({ active, payload }: TooltipContentProps) {
    if (!active || !payload?.length) return null;
    const d = payload[0].payload as { t: string; v: number | null };
    return (
      <TooltipBox title={periodLabel(d.t, resolution)}>
        <p>
          {d.v === null ? "no value in source" : `${d.v > 0 && mode === "diverging" ? "+" : ""}${formatValue(d.v)} ${unitLabel}`}
          {mode === "diverging" && d.v !== null && baselineLabel ? ` (${d.v >= 0 ? "above" : "below"} ${baselineLabel})` : ""}
        </p>
      </TooltipBox>
    );
  }

  return (
    <div role="img" aria-label={ariaLabel}>
      <ResponsiveContainer width="100%" height={height} initialDimension={{ width: 640, height }}>
        <BarChart data={data} margin={{ top: 10, right: 16, bottom: 0, left: 8 }} barCategoryGap={data.length > 60 ? 0 : 2}>
          <CartesianGrid {...GRID} />
          <XAxis dataKey="t" tickLine={false} axisLine={AXIS_LINE} tick={AXIS_TICK} tickFormatter={(t: string) => tickLabel(t, resolution)} minTickGap={36} interval="preserveStartEnd" />
          <YAxis tickLine={false} axisLine={false} tick={AXIS_TICK} width={62} tickFormatter={yTick} label={yAxisLabel(unitLabel)} />
          <Tooltip content={ColumnTooltip} cursor={{ fill: "var(--data-grid)" }} isAnimationActive={false} />
          {mode === "diverging" && <ReferenceLine y={0} stroke="var(--ink-3)" />}
          <Bar dataKey="v" radius={[3, 3, 0, 0]} isAnimationActive={false}>
            {data.map((d) => (
              <Cell key={d.t} fill={mode === "diverging" ? ((d.v ?? 0) >= 0 ? "var(--div-warm)" : "var(--div-cold)") : "var(--cat-1)"} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
