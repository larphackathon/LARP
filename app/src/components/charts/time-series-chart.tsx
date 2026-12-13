"use client";

import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import type { ProvenanceRecord } from "@/core/provenance";
import { DATA_KINDS } from "@/core/data-kinds";
import { KindGlyph } from "@/components/ui/kind-badge";
import { formatValidTime, formatValue } from "@/lib/format";

interface Point {
  t: string;
  label: string;
  past: number | null;
  ahead: number | null;
  record: ProvenanceRecord;
}

function toPoints(records: ProvenanceRecord[]): Point[] {
  const firstForecast = records.findIndex((r) => r.kind === "forecast");
  return records.map((r, i) => ({
    t: r.time.validFrom,
    label: formatValidTime(r).replace(" (UTC day)", ""),
    past: r.kind !== "forecast" ? r.value : null,
    // Repeat the last past value at the join so the dashed line starts where the solid ends.
    ahead: r.kind === "forecast" ? r.value : i === firstForecast - 1 ? r.value : null,
    record: r,
  }));
}

function makeTooltip(unitLabel: string) {
  return function SeriesTooltip({ active, payload }: TooltipContentProps) {
    if (!active || !payload?.length) return null;
    const p = payload[0].payload as Point;
    const r = p.record;
    return (
      <div className="rounded-control border border-line bg-surface px-2.5 py-2 font-mono text-micro text-ink-2 shadow-overlay">
        <p className="mb-1 text-ink">{formatValidTime(r)}</p>
        <p className="flex items-center gap-1.5">
          <KindGlyph kind={r.value === null ? "unavailable" : r.kind} />
          {r.value === null ? "no value (missing in source)" : `${formatValue(r.value)} ${unitLabel}`} · {DATA_KINDS[r.value === null ? "unavailable" : r.kind].label}
        </p>
        {r.processing.status === "aggregated" && <p className="mt-1 max-w-[16rem] text-ink-3">{r.processing.steps.at(-1)}</p>}
        {r.quality.flags.length > 0 && <p className="mt-1 max-w-[16rem] text-ink-3">{r.quality.flags[0]}</p>}
      </div>
    );
  };
}

/**
 * Time series of provenance records from ONE source and indicator. Solid line for observed,
 * historical or modelled values, dashed for forecast; gaps stay gaps (never interpolated).
 * A table view below the chart carries the same values for screen readers and copying.
 */
export function TimeSeriesChart({ records, unitLabel, height = 260 }: { records: ProvenanceRecord[]; unitLabel: string; height?: number }) {
  const data = toPoints(records);
  const hasForecast = data.some((d) => d.ahead !== null);
  return (
    <>
      <ResponsiveContainer width="100%" height={height} initialDimension={{ width: 600, height }}>
        <ComposedChart data={data} margin={{ top: 12, right: 28, bottom: 4, left: -8 }}>
          <CartesianGrid stroke="var(--data-grid)" vertical={false} />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={{ stroke: "var(--line-strong)" }}
            tick={{ fill: "var(--ink-3)", fontSize: 11, fontFamily: "var(--font-mono)" }}
            interval="preserveStartEnd"
            minTickGap={32}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            tick={{ fill: "var(--ink-3)", fontSize: 11, fontFamily: "var(--font-mono)" }}
            width={56}
            domain={["auto", "auto"]}
            tickFormatter={(v: number) => formatValue(v)}
          />
          <Tooltip content={makeTooltip(unitLabel)} cursor={{ stroke: "var(--line-strong)", strokeWidth: 1 }} isAnimationActive={false} />
          <Line dataKey="past" stroke="var(--series-observed)" strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--surface)" }} isAnimationActive={false} connectNulls={false} />
          {hasForecast && (
            <Line dataKey="ahead" stroke="var(--series-forecast)" strokeWidth={2} strokeDasharray="5 4" dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--surface)" }} isAnimationActive={false} connectNulls={false} />
          )}
        </ComposedChart>
      </ResponsiveContainer>
      <details className="mt-2 text-small">
        <summary className="cursor-pointer text-micro font-medium text-accent">Show values as a table ({records.length} rows)</summary>
        <div className="mt-2 max-h-56 overflow-auto rounded-control border border-line">
          <table className="w-full border-collapse font-mono text-micro">
            <thead className="sticky top-0 bg-surface-2 text-left text-ink-3">
              <tr>
                <th scope="col" className="px-2 py-1 font-medium">Valid</th>
                <th scope="col" className="px-2 py-1 text-right font-medium">Value ({unitLabel})</th>
                <th scope="col" className="px-2 py-1 font-medium">Kind</th>
                <th scope="col" className="px-2 py-1 font-medium">Flags</th>
              </tr>
            </thead>
            <tbody>
              {records.map((r) => (
                <tr key={r.id} className="border-t border-line">
                  <td className="px-2 py-1 text-ink-2">{formatValidTime(r)}</td>
                  <td className="px-2 py-1 text-right text-ink">{formatValue(r.value)}</td>
                  <td className="px-2 py-1 text-ink-2">{DATA_KINDS[r.value === null ? "unavailable" : r.kind].label}</td>
                  <td className="px-2 py-1 text-ink-3">{r.quality.flags.join("; ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

/** Line-style legend: words and dash pattern, never colour alone. */
export function SeriesLegend({ forecast }: { forecast: boolean }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-micro text-ink-2">
      <li className="flex items-center gap-1.5">
        <svg width="22" height="8" aria-hidden="true">
          <line x1="0" y1="4" x2="22" y2="4" stroke="var(--series-observed)" strokeWidth="2" />
        </svg>
        Solid: past values
      </li>
      {forecast && (
        <li className="flex items-center gap-1.5">
          <svg width="22" height="8" aria-hidden="true">
            <line x1="0" y1="4" x2="22" y2="4" stroke="var(--series-forecast)" strokeWidth="2" strokeDasharray="5 4" />
          </svg>
          Dashed: forecast
        </li>
      )}
      <li>Gaps: no value in source</li>
    </ul>
  );
}
