"use client";

import { useMemo, useState } from "react";
import { formatValue } from "@/lib/format";
import { monthName } from "./chart-kit";

export interface HeatmapProps {
  /** Monthly points: t is the first day of the month (UTC) */
  points: { t: string; v: number | null }[];
  unitLabel: string;
  /** What zero means, for diverging data (for example "the 1951–1980 average") */
  baselineLabel: string;
  ariaLabel: string;
}

/**
 * Year × month heatmap for monthly anomalies. Diverging colour: cold pole below the baseline,
 * warm pole above, neutral at zero, symmetric scale so equal distances look equal. Every cell is
 * keyboard-focusable and announces its value; empty cells are outlined, never coloured.
 */
export function YearMonthHeatmap({ points, unitLabel, baselineLabel, ariaLabel }: HeatmapProps) {
  const { years, grid, maxAbs } = useMemo(() => {
    const byYear = new Map<number, (number | null)[]>();
    let m = 0;
    for (const p of points) {
      const y = Number(p.t.slice(0, 4));
      const mo = Number(p.t.slice(5, 7)) - 1;
      const row = byYear.get(y) ?? Array(12).fill(undefined);
      row[mo] = p.v;
      byYear.set(y, row);
      if (p.v !== null) m = Math.max(m, Math.abs(p.v));
    }
    const ys = [...byYear.keys()].sort((a, b) => b - a);
    return { years: ys, grid: byYear, maxAbs: m || 1 };
  }, [points]);
  const [hover, setHover] = useState<{ y: number; m: number; v: number | null } | null>(null);

  const fill = (v: number | null | undefined) => {
    if (v === null || v === undefined) return undefined;
    const k = Math.min(1, Math.abs(v) / maxAbs);
    const pole = v >= 0 ? "var(--div-warm)" : "var(--div-cold)";
    return `color-mix(in oklab, ${pole} ${Math.round(k * 100)}%, var(--div-mid))`;
  };

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 font-mono text-micro text-ink-2" aria-live="polite">
        <span>
          {hover ? (
            <>
              {monthName(hover.m + 1)} {hover.y}: {hover.v === null ? "no value in source" : `${hover.v > 0 ? "+" : ""}${formatValue(hover.v)} ${unitLabel} vs ${baselineLabel}`}
            </>
          ) : (
            "Hover or focus a cell for its value"
          )}
        </span>
        <span className="flex items-center gap-1.5" aria-hidden="true">
          <span>−{formatValue(maxAbs)}</span>
          <span className="h-2.5 w-28 rounded-[2px]" style={{ background: "linear-gradient(90deg, var(--div-cold), var(--div-mid), var(--div-warm))" }} />
          <span>+{formatValue(maxAbs)}</span>
          <span className="text-ink-3">{unitLabel}</span>
        </span>
      </div>
      <div className="max-h-[22rem] overflow-auto rounded-control border border-line" role="grid" aria-label={ariaLabel}>
        <div className="sticky top-0 z-10 grid grid-cols-[3rem_repeat(12,minmax(1.5rem,1fr))] gap-px bg-surface-2 font-mono text-[10px] text-ink-3" role="row">
          <span role="columnheader" className="px-1 py-0.5">Year</span>
          {Array.from({ length: 12 }, (_, i) => (
            <span key={i} role="columnheader" className="py-0.5 text-center">
              {monthName(i + 1).slice(0, 1)}
              <span className="sr-only">{monthName(i + 1).slice(1)}</span>
            </span>
          ))}
        </div>
        {years.map((y) => (
          <div key={y} role="row" className="grid grid-cols-[3rem_repeat(12,minmax(1.5rem,1fr))] gap-px border-t border-surface">
            <span role="rowheader" className="px-1 font-mono text-[10px] leading-4 text-ink-3">
              {y}
            </span>
            {grid.get(y)!.map((v, m) => {
              const label = `${monthName(m + 1)} ${y}: ${v === undefined ? "not published" : v === null ? "no value" : `${formatValue(v)} ${unitLabel}`}`;
              return (
                <span
                  key={m}
                  role="gridcell"
                  tabIndex={v === undefined ? -1 : 0}
                  aria-label={label}
                  title={label}
                  onMouseEnter={() => v !== undefined && setHover({ y, m, v })}
                  onFocus={() => v !== undefined && setHover({ y, m, v })}
                  onMouseLeave={() => setHover(null)}
                  className={v === null ? "h-4 bg-surface outline outline-1 -outline-offset-1 outline-line" : "h-4 focus-visible:outline-2 focus-visible:outline-offset-[-2px]"}
                  style={{ background: fill(v) }}
                />
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
