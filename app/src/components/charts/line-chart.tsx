"use client";

import { useMemo, useState } from "react";
import { Area, Brush, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import { formatValue } from "@/lib/format";
import { AXIS_LINE, AXIS_TICK, DASH, GRID, periodLabel, tickLabel, TooltipBox, yAxisLabel, yTick, type LineStyle, type Resolution } from "./chart-kit";

export interface ChartSeries {
  id: string;
  label: string;
  color: string;
  style?: LineStyle;
  points: { t: string; v: number | null }[];
  /** Area fill under the line (single series only) */
  area?: boolean;
  /** Extra line in the tooltip for this series (for example the data kind) */
  note?: string;
}

export interface LineChartProps {
  series: ChartSeries[];
  resolution: Resolution | string;
  unitLabel: string;
  height?: number;
  /** Adds a range slider under the chart to zoom into a period */
  zoom?: boolean;
  referenceLines?: { y: number; label: string }[];
  /** Plain-language description for screen readers */
  ariaLabel: string;
}

type Row = { t: string } & Record<string, number | null | string>;

/**
 * Line (or area) chart for one or more compatible series on ONE y axis. Gaps stay gaps; forecast
 * lines are dashed, moving averages thicker, trend lines dotted. The tooltip lists every series
 * at the hovered period with its unit. Zoom uses a brush under the plot.
 */
export function LineChart({ series, resolution, unitLabel, height = 280, zoom = false, referenceLines = [], ariaLabel }: LineChartProps) {
  const rows = useMemo(() => {
    const map = new Map<string, Row>();
    for (const s of series) {
      for (const p of s.points) {
        const r = map.get(p.t) ?? ({ t: p.t } as Row);
        r[s.id] = p.v;
        map.set(p.t, r);
      }
    }
    return [...map.values()].sort((a, b) => a.t.localeCompare(b.t));
  }, [series]);
  const [range, setRange] = useState<{ startIndex?: number; endIndex?: number }>({});

  function SeriesTooltip({ active, payload, label }: TooltipContentProps) {
    if (!active || !payload?.length) return null;
    const row = payload[0].payload as Row;
    return (
      <TooltipBox title={periodLabel(String(label ?? row.t), resolution)}>
        <ul className="space-y-0.5">
          {series.map((s) => {
            const v = row[s.id] as number | null | undefined;
            if (v === undefined) return null;
            return (
              <li key={s.id} className="flex items-center gap-1.5">
                <svg width="14" height="6" aria-hidden="true">
                  <line x1="0" y1="3" x2="14" y2="3" stroke={s.color} strokeWidth="2" strokeDasharray={DASH[s.style ?? "solid"]} />
                </svg>
                <span className="text-ink-3">{s.label}</span>
                <span className="ml-auto pl-2 text-ink">{v === null ? "no value" : `${formatValue(v)} ${unitLabel}`}</span>
              </li>
            );
          })}
        </ul>
      </TooltipBox>
    );
  }

  return (
    <div role="img" aria-label={ariaLabel}>
      <ResponsiveContainer width="100%" height={height} initialDimension={{ width: 640, height }}>
        <ComposedChart data={rows} margin={{ top: 10, right: 24, bottom: zoom ? 4 : 0, left: 8 }}>
          <CartesianGrid {...GRID} />
          <XAxis dataKey="t" tickLine={false} axisLine={AXIS_LINE} tick={AXIS_TICK} tickFormatter={(t: string) => tickLabel(t, resolution)} minTickGap={36} interval="preserveStartEnd" />
          <YAxis tickLine={false} axisLine={false} tick={AXIS_TICK} width={62} domain={["auto", "auto"]} tickFormatter={yTick} label={yAxisLabel(unitLabel)} />
          <Tooltip content={SeriesTooltip} cursor={{ stroke: "var(--line-strong)", strokeWidth: 1 }} isAnimationActive={false} />
          {referenceLines.map((r) => (
            <ReferenceLine key={r.label} y={r.y} stroke="var(--ink-3)" strokeDasharray="1 3" label={{ value: r.label, position: "insideTopLeft", fill: "var(--ink-3)", fontSize: 11 }} />
          ))}
          {series.map((s) =>
            s.area ? (
              <Area key={s.id} dataKey={s.id} name={s.label} stroke={s.color} fill={s.color} fillOpacity={0.12} strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
            ) : (
              <Line
                key={s.id}
                dataKey={s.id}
                name={s.label}
                stroke={s.color}
                strokeWidth={s.style === "smooth" ? 3 : s.style === "trend" || s.style === "reference" ? 1.5 : 2}
                strokeDasharray={DASH[s.style ?? "solid"]}
                strokeOpacity={s.style === "smooth" ? 0.85 : 1}
                dot={false}
                activeDot={s.style === "trend" ? false : { r: 4, strokeWidth: 2, stroke: "var(--surface)" }}
                connectNulls={s.style === "trend"}
                isAnimationActive={false}
              />
            ),
          )}
          {zoom && rows.length > 24 && (
            <Brush
              dataKey="t"
              height={22}
              travellerWidth={8}
              stroke="var(--line-strong)"
              fill="var(--surface-2)"
              tickFormatter={(t: string) => tickLabel(t, resolution)}
              startIndex={range.startIndex}
              endIndex={range.endIndex}
              onChange={(r) => setRange({ startIndex: r.startIndex, endIndex: r.endIndex })}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
