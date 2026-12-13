"use client";

import type { ReactNode } from "react";
import { formatValue } from "@/lib/format";

/**
 * Shared pieces of the visualisation library: axis styling, the categorical order, period
 * formatting and the legend. Charts compose these so every chart reads the same way.
 */

/** Fixed categorical order. Colour follows the entity's position in the user's selection, never its rank. */
export const CATEGORICAL = ["var(--cat-1)", "var(--cat-2)", "var(--cat-3)", "var(--cat-4)", "var(--cat-5)"] as const;
export const MAX_SERIES = CATEGORICAL.length;

export const AXIS_TICK = { fill: "var(--ink-3)", fontSize: 11, fontFamily: "var(--font-mono)" } as const;
export const AXIS_LINE = { stroke: "var(--line-strong)" } as const;
export const GRID = { stroke: "var(--data-grid)", vertical: false } as const;

export type Resolution = "instant" | "PT15M" | "PT1H" | "P1D" | "P1M" | "P3M" | "P1Y" | "climatology";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Period label at the precision of the data: 2025, Nov 2026, 2026-11-03. Times are UTC periods. */
export function periodLabel(t: string, res: Resolution | string): string {
  if (res === "P1Y") return t.slice(0, 4);
  if (res === "P1M") return `${MONTHS[Number(t.slice(5, 7)) - 1]} ${t.slice(0, 4)}`;
  if (res === "P3M") {
    const m = Number(t.slice(5, 7));
    const name = m === 12 ? "DJF" : m === 3 ? "MAM" : m === 6 ? "JJA" : m === 9 ? "SON" : t.slice(5, 7);
    return `${name} ${m === 12 ? Number(t.slice(0, 4)) + 1 : t.slice(0, 4)}`;
  }
  if (res === "P1D") return t.slice(0, 10);
  return t.replace("T", " ").slice(0, 16);
}

/** Short tick label for an x axis. */
export function tickLabel(t: string, res: Resolution | string): string {
  if (res === "P1D") return t.slice(5, 10);
  if (res === "P1M") return `${MONTHS[Number(t.slice(5, 7)) - 1]} ${t.slice(2, 4)}`;
  return periodLabel(t, res);
}

export function monthName(m: number) {
  return MONTHS[m - 1];
}

export function yTick(v: number) {
  return formatValue(v);
}

export type LineStyle = "solid" | "forecast" | "smooth" | "trend" | "reference";

/** Dash patterns are part of the encoding: forecast dashed, smoothed and trend dotted, never colour alone. */
export const DASH: Record<LineStyle, string | undefined> = {
  solid: undefined,
  forecast: "5 4",
  smooth: undefined,
  trend: "2 3",
  reference: "1 3",
};

export interface LegendItem {
  label: string;
  color: string;
  style?: LineStyle;
  /** "line" for series, "box" for bars or cells */
  shape?: "line" | "box";
}

/** Legend: swatch shape and dash pattern plus words. Text stays in text inks. */
export function ChartLegend({ items, note }: { items: LegendItem[]; note?: ReactNode }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-micro text-ink-2">
      {items.map((it) => (
        <li key={it.label} className="flex items-center gap-1.5">
          {it.shape === "box" ? (
            <span className="inline-block size-2.5 rounded-[2px]" style={{ background: it.color }} aria-hidden="true" />
          ) : (
            <svg width="22" height="8" aria-hidden="true">
              <line x1="0" y1="4" x2="22" y2="4" stroke={it.color} strokeWidth={it.style === "smooth" ? 3 : it.style === "trend" || it.style === "reference" ? 1.5 : 2} strokeDasharray={DASH[it.style ?? "solid"]} />
            </svg>
          )}
          {it.label}
        </li>
      ))}
      {note && <li className="text-ink-3">{note}</li>}
    </ul>
  );
}

/** Tooltip shell shared by every chart. */
export function TooltipBox({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="max-w-[18rem] rounded-control border border-line bg-surface px-2.5 py-2 font-mono text-micro text-ink-2 shadow-overlay">
      <p className="mb-1 text-ink">{title}</p>
      {children}
    </div>
  );
}

/** Y-axis label with the unit, rotated. Recharts passes viewBox. */
export function yAxisLabel(unit: string) {
  return { value: unit, angle: -90, position: "insideLeft" as const, offset: 14, style: { fill: "var(--ink-3)", fontSize: 11, fontFamily: "var(--font-mono)", textAnchor: "middle" as const } };
}

/** Downloads rows as CSV in the browser. Only values already on screen; no request is made. */
export function downloadCsv(filename: string, header: string[], rows: (string | number | null)[][]) {
  const esc = (v: string | number | null) => {
    if (v === null) return "";
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const text = [header, ...rows].map((r) => r.map(esc).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
