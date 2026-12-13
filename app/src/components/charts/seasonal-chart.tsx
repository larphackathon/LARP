"use client";

import { CartesianGrid, Line, LineChart as RLineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import { formatValue } from "@/lib/format";
import { AXIS_LINE, AXIS_TICK, CATEGORICAL, ChartLegend, GRID, monthName, TooltipBox, yAxisLabel, yTick } from "./chart-kit";

export interface SeasonalChartProps {
  /** Monthly points (t = first day of month, UTC) */
  points: { t: string; v: number | null }[];
  /** Mean of each calendar month over the stated years, from the analysis service */
  climatology: { month: number; mean: number | null }[];
  climatologyLabel: string;
  unitLabel: string;
  /** How many recent years to draw (max 5, the categorical palette) */
  years?: number;
  height?: number;
  ariaLabel: string;
}

/**
 * Seasonal pattern: each of the most recent years as its own line across January to December,
 * against the climatology of the selection (grey, thicker). Colour follows the year's position.
 */
export function SeasonalChart({ points, climatology, climatologyLabel, unitLabel, years = 4, height = 260, ariaLabel }: SeasonalChartProps) {
  const allYears = [...new Set(points.map((p) => Number(p.t.slice(0, 4))))].sort((a, b) => b - a).slice(0, Math.min(years, CATEGORICAL.length));
  const shown = [...allYears].sort((a, b) => a - b);
  const rows = Array.from({ length: 12 }, (_, i) => {
    const row: Record<string, number | null | string> = { month: monthName(i + 1), clim: climatology[i]?.mean ?? null };
    for (const y of shown) {
      const p = points.find((q) => Number(q.t.slice(0, 4)) === y && Number(q.t.slice(5, 7)) === i + 1);
      row[`y${y}`] = p ? p.v : null;
    }
    return row;
  });
  const color = (y: number) => CATEGORICAL[shown.indexOf(y)];

  function SeasonTooltip({ active, payload }: TooltipContentProps) {
    if (!active || !payload?.length) return null;
    const r = payload[0].payload as Record<string, number | null | string>;
    return (
      <TooltipBox title={String(r.month)}>
        <ul className="space-y-0.5">
          {shown.map((y) => (
            <li key={y} className="flex gap-2">
              <span className="inline-block size-2 self-center rounded-full" style={{ background: color(y) }} aria-hidden="true" />
              <span className="text-ink-3">{y}</span>
              <span className="ml-auto text-ink">{r[`y${y}`] === null ? "no value" : `${formatValue(r[`y${y}`] as number)} ${unitLabel}`}</span>
            </li>
          ))}
          <li className="flex gap-2 border-t border-line pt-0.5">
            <span className="text-ink-3">{climatologyLabel}</span>
            <span className="ml-auto text-ink">{r.clim === null ? "not enough years" : `${formatValue(r.clim as number)} ${unitLabel}`}</span>
          </li>
        </ul>
      </TooltipBox>
    );
  }

  return (
    <div>
      <ChartLegend items={[...shown.map((y) => ({ label: String(y), color: color(y) })), { label: climatologyLabel, color: "var(--ink-3)", style: "smooth" as const }]} />
      <div role="img" aria-label={ariaLabel} className="mt-2">
        <ResponsiveContainer width="100%" height={height} initialDimension={{ width: 640, height }}>
          <RLineChart data={rows} margin={{ top: 8, right: 40, bottom: 0, left: 8 }}>
            <CartesianGrid {...GRID} />
            <XAxis dataKey="month" tickLine={false} axisLine={AXIS_LINE} tick={AXIS_TICK} interval={0} />
            <YAxis tickLine={false} axisLine={false} tick={AXIS_TICK} width={62} domain={["auto", "auto"]} tickFormatter={yTick} label={yAxisLabel(unitLabel)} />
            <Tooltip content={SeasonTooltip} cursor={{ stroke: "var(--line-strong)" }} isAnimationActive={false} />
            <Line dataKey="clim" stroke="var(--ink-3)" strokeWidth={3} strokeOpacity={0.6} dot={false} isAnimationActive={false} connectNulls={false} />
            {shown.map((y) => (
              <Line
                key={y}
                dataKey={`y${y}`}
                stroke={color(y)}
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
                connectNulls={false}
                label={(props: { index?: number; x?: number | string; y?: number | string; value?: unknown }) => {
                  // Direct label at the year's last month with data.
                  const last = rows.map((r) => r[`y${y}`]).findLastIndex((v) => v !== null);
                  if (props.index !== last || props.value === null) return <g />;
                  return (
                    <text x={Number(props.x) + 4} y={Number(props.y)} dy={4} fontSize={11} fontFamily="var(--font-mono)" fill="var(--ink-2)">
                      {y}
                    </text>
                  );
                }}
              />
            ))}
          </RLineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
