"use client";

import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";
import { sampleSeries, type SamplePoint } from "@/lib/sample-data";
import { KindGlyph } from "@/components/ui/kind-badge";

const SPLIT = 20;
const DATA = sampleSeries(30, SPLIT);

function SampleTooltip({ active, payload }: TooltipContentProps) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload as SamplePoint;
  const isAhead = p.ahead !== null && p.past === null;
  return (
    <div className="rounded-control border border-line bg-surface px-2.5 py-2 font-mono text-micro text-ink-2 shadow-overlay">
      <p className="mb-1 text-ink">Step {p.step} · sample data</p>
      {p.past !== null && (
        <p className="flex items-center gap-1.5">
          <KindGlyph kind="observed" /> measured style: {p.past}
        </p>
      )}
      {isAhead && p.band && (
        <p className="flex items-center gap-1.5">
          <KindGlyph kind="forecast" /> forecast style: {p.ahead} (range {p.band[0]} to {p.band[1]})
        </p>
      )}
    </div>
  );
}

/**
 * Preview of the chart grammar every time series will use: solid line for observed values,
 * dashed line plus a range band for forecasts, a marker at the issue time.
 * Renders SAMPLE data only; the parent panel must carry the sample badge.
 */
export function SampleTrendChart({ height = 260 }: { height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height} initialDimension={{ width: 600, height }}>
      <ComposedChart data={DATA} margin={{ top: 22, right: 12, bottom: 4, left: -18 }}>
        <CartesianGrid stroke="var(--data-grid)" vertical={false} />
        <XAxis
          dataKey="step"
          tickLine={false}
          axisLine={{ stroke: "var(--line-strong)" }}
          tick={{ fill: "var(--ink-3)", fontSize: 11, fontFamily: "var(--font-mono)" }}
          interval="preserveStartEnd"
          minTickGap={24}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          tick={{ fill: "var(--ink-3)", fontSize: 11, fontFamily: "var(--font-mono)" }}
          domain={[0, 20]}
          ticks={[0, 5, 10, 15, 20]}
          allowDecimals={false}
          width={48}
        />
        <Tooltip content={SampleTooltip} cursor={{ stroke: "var(--line-strong)", strokeWidth: 1 }} isAnimationActive={false} />
        <Area dataKey="band" stroke="none" fill="var(--data-band)" isAnimationActive={false} activeDot={false} />
        <Line
          dataKey="past"
          stroke="var(--series-observed)"
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--surface)" }}
          isAnimationActive={false}
          connectNulls={false}
        />
        <Line
          dataKey="ahead"
          stroke="var(--series-forecast)"
          strokeWidth={2}
          strokeDasharray="5 4"
          dot={false}
          activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--surface)" }}
          isAnimationActive={false}
        />
        <ReferenceLine
          x={SPLIT + 1}
          stroke="var(--ink-3)"
          strokeDasharray="2 3"
          label={{ value: "Issue time", position: "top", fill: "var(--ink-2)", fontSize: 11, fontFamily: "var(--font-mono)" }}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** Direct-label legend for the chart grammar: shape, line style and words, never colour alone. */
export function ChartGrammarLegend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-micro text-ink-2">
      <li className="flex items-center gap-1.5">
        <svg width="22" height="8" aria-hidden="true">
          <line x1="0" y1="4" x2="22" y2="4" stroke="var(--series-observed)" strokeWidth="2" />
        </svg>
        Solid: observed or modelled past
      </li>
      <li className="flex items-center gap-1.5">
        <svg width="22" height="8" aria-hidden="true">
          <line x1="0" y1="4" x2="22" y2="4" stroke="var(--series-forecast)" strokeWidth="2" strokeDasharray="5 4" />
        </svg>
        Dashed: forecast
      </li>
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className="inline-block h-2.5 w-5 bg-[var(--data-band)]" />
        Band: forecast range
      </li>
    </ul>
  );
}
