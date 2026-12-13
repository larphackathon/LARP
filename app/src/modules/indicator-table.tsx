"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { layersForIndicator } from "@/config/map-layers";
import { ChevronRight } from "lucide-react";
import { getSource } from "@/core/sources";
import type { DisplayKind } from "@/core/data-kinds";
import { KindBadge } from "@/components/ui/kind-badge";
import { InfoTip } from "@/components/ui/info-tip";
import { Sparkline } from "@/components/charts/sparkline";
import type { AnalysisSummary, OverviewItem } from "@/lib/api-types";
import { formatTime, formatValue } from "@/lib/format";
import { cn } from "@/lib/cn";

const AVAILABILITY: Record<string, string> = {
  near_real_time_model: "model, refreshed hourly",
  near_real_time_observation: "near-real-time observation",
  periodic: "republished periodically",
  historical_record: "historical record",
  forecast: "forecast",
};

function periodText(o: NonNullable<AnalysisSummary["currentObservation"]>, timeZone?: string) {
  if (o.temporalResolution === "P1Y") return o.validFrom.slice(0, 4);
  if (o.temporalResolution === "P1M") return new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(o.validFrom));
  if (o.temporalResolution === "P1D") return `${o.validFrom.slice(0, 10)} (UTC day)`;
  return formatTime(o.validFrom, timeZone);
}

/** Signed change with a direction glyph in text ink: an increase is not shown as good or bad. */
function Delta({ abs, pct, unit }: { abs: number | null; pct: number | null; unit: string }) {
  if (abs === null) return null;
  const glyph = abs > 0 ? "▲" : abs < 0 ? "▼" : "■";
  return (
    <span className="whitespace-nowrap">
      <span aria-hidden="true" className="mr-0.5 text-[9px] text-ink-3">
        {glyph}
      </span>
      {abs > 0 ? "+" : abs < 0 ? "−" : "±"}
      {formatValue(Math.abs(abs))} {unit}
      {pct !== null && <span className="text-ink-3"> ({pct > 0 ? "+" : pct < 0 ? "−" : ""}{formatValue(Math.abs(pct), 1)}%)</span>}
    </span>
  );
}

const TREND_TEXT: Record<AnalysisSummary["trend"]["direction"], string> = {
  rising: "Rising",
  falling: "Falling",
  no_clear_trend: "No clear trend",
  not_assessed: "Not assessed",
};

/**
 * The metric system: one row per indicator inside one table, not a wall of cards. Each row has
 * the value, unit, kind, valid period, a compatible comparison, the trend verdict, a sparkline,
 * coverage, source and retrieval time; expanding it shows every comparison, the findings, the
 * methods and the limitations.
 */
export function IndicatorTable({ items, timeZone, caption }: { items: OverviewItem[]; timeZone?: string; caption: string }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="relative -mx-4 overflow-x-auto">
      <table className="w-full min-w-[60rem] border-collapse text-small">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-y border-line bg-surface-2 text-left text-micro text-ink-3">
            <th scope="col" className="px-4 py-2 font-medium">Indicator</th>
            <th scope="col" className="px-2 py-2 text-right font-medium">Latest</th>
            <th scope="col" className="px-2 py-2 font-medium">Kind and period</th>
            <th scope="col" className="px-2 py-2 font-medium">Compared with</th>
            <th scope="col" className="px-2 py-2 font-medium">Trend</th>
            <th scope="col" className="px-2 py-2 font-medium">
              <span className="sr-only">Recent values</span>
            </th>
            <th scope="col" className="px-4 py-2 font-medium">Coverage and source</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it) => {
            const s = it.summary;
            const o = s?.currentObservation ?? null;
            const kind: DisplayKind = o ? (o.kind as DisplayKind) : "unavailable";
            const cmp = s?.historicalComparisons.find((c) => c.status === "ok");
            const src = s?.sources[0] ?? (it.indicator.sources[0] ? { name: getSource(it.indicator.sources[0])?.name ?? "", attribution: getSource(it.indicator.sources[0])?.attribution ?? "", url: getSource(it.indicator.sources[0])?.attributionUrl ?? "#" } : null);
            const isOpen = open === it.indicator.code;
            const detailsId = `row-${it.indicator.code}`;
            return (
              <Fragment key={it.indicator.code}>
                <tr className={cn("border-b border-line align-top", isOpen && "bg-surface-2/50")}>
                  <th scope="row" className="px-4 py-2.5 text-left font-normal">
                    <div className="flex items-start gap-1.5">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={detailsId}
                        onClick={() => setOpen(isOpen ? null : it.indicator.code)}
                        className="mt-0.5 rounded-control text-ink-3 hover:text-ink"
                        aria-label={`${isOpen ? "Hide" : "Show"} details for ${it.indicator.name}`}
                      >
                        <ChevronRight className={cn("size-4 transition-transform", isOpen && "rotate-90")} aria-hidden="true" />
                      </button>
                      <span className="min-w-0">
                        <span className="flex items-center gap-1 font-medium text-ink">
                          {it.indicator.name}
                          <InfoTip label={`About ${it.indicator.name}`}>{it.indicator.explanation}</InfoTip>
                        </span>
                        <span className="block font-mono text-micro text-ink-3">
                          {it.view} · {it.indicator.availability.map((a) => AVAILABILITY[a]).join(", ")}
                        </span>
                      </span>
                    </div>
                  </th>
                  <td className="px-2 py-2.5 text-right">
                    {o ? (
                      <span className="whitespace-nowrap">
                        <span className="tabular font-mono text-body font-medium text-ink">{formatValue(o.value)}</span>{" "}
                        <span className="font-mono text-micro text-ink-2">{o.unitLabel}</span>
                      </span>
                    ) : (
                      <span className="font-mono text-ink-3" aria-label="No value">
                        —
                      </span>
                    )}
                  </td>
                  <td className="px-2 py-2.5">
                    <div className="flex flex-wrap items-center gap-1">
                      <KindBadge kind={it.status === "ok" ? kind : "unavailable"} compact />
                      {s?.freshness.stale && <span className="rounded-badge border border-warning/40 bg-warning-soft px-1 font-mono text-micro text-warning">Stale</span>}
                    </div>
                    <span className="mt-0.5 block font-mono text-micro text-ink-3">
                      {o ? periodText(o, timeZone) : it.status === "pending" ? "not connected" : it.status === "needs_place" ? "needs a place" : "unavailable"}
                    </span>
                  </td>
                  <td className="px-2 py-2.5 font-mono text-micro text-ink-2">
                    {cmp ? (
                      <>
                        <Delta abs={cmp.absolute} pct={cmp.percent} unit={it.indicator.unitLabel} />
                        <span className="block text-ink-3">{cmp.label}</span>
                      </>
                    ) : o ? (
                      <span className="text-ink-3">{s?.historicalComparisons[0]?.reason ?? "No compatible earlier value"}</span>
                    ) : null}
                  </td>
                  <td className="px-2 py-2.5 font-mono text-micro">
                    {s && s.status === "ok" ? (
                      <>
                        <span className="text-ink">{TREND_TEXT[s.trend.direction]}</span>
                        {s.trend.perDecade !== null && (
                          <span className="block text-ink-3">
                            {s.trend.perDecade > 0 ? "+" : "−"}
                            {formatValue(Math.abs(s.trend.perDecade))} {it.indicator.unitLabel}/decade
                          </span>
                        )}
                      </>
                    ) : null}
                  </td>
                  <td className="px-2 py-2.5">{it.spark.length > 1 && <Sparkline points={it.spark} label={`${it.indicator.name}, last ${it.spark.length} periods`} />}</td>
                  <td className="px-4 py-2.5 font-mono text-micro text-ink-3">
                    {it.status === "ok" && s ? (
                      <>
                        <span className="block text-ink-2">
                          {s.geographicScope.name ?? s.geographicScope.type}
                          {s.geographicScope.spatialResolution ? ` · ${s.geographicScope.spatialResolution}` : ""}
                        </span>
                        {src && (
                          <a href={src.url} target="_blank" rel="noreferrer" className="underline decoration-line-strong underline-offset-2 hover:text-accent">
                            {src.attribution}
                          </a>
                        )}
                        {s.timestamps.retrievedAt && <span className="block">Retrieved {formatTime(s.timestamps.retrievedAt, timeZone)}</span>}
                      </>
                    ) : (
                      <span className="block max-w-[22rem] text-ink-3">{it.reason}</span>
                    )}
                  </td>
                </tr>
                {isOpen && (
                  <tr id={detailsId} className="border-b border-line bg-surface-2/50">
                    <td colSpan={7} className="px-4 pt-1 pb-4">
                      <RowDetails item={it} />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function RowDetails({ item }: { item: OverviewItem }) {
  const s = item.summary;
  if (!s || s.status !== "ok") {
    return (
      <div className="max-w-[70ch] text-small text-ink-2">
        <p>{item.reason ?? "No data."}</p>
        <p className="mt-1 text-ink-3">Expected sources: {item.indicator.sources.map((id) => getSource(id)?.name ?? id).join(", ") || "none chosen yet"}.</p>
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-4 text-small lg:grid-cols-3">
      <div>
        <h4 className="mb-1 text-micro font-medium text-ink-2">Comparisons</h4>
        <ul className="space-y-1 font-mono text-micro text-ink-2">
          {s.historicalComparisons.map((c) => (
            <li key={c.label}>
              <span className="text-ink-3">{c.label}: </span>
              {c.status === "ok" ? <Delta abs={c.absolute} pct={c.percent} unit={item.indicator.unitLabel} /> : <span className="text-ink-3">{c.reason}</span>}
            </li>
          ))}
          {!s.historicalComparisons.length && <li className="text-ink-3">No compatible comparison for a single current value.</li>}
        </ul>
      </div>
      <div>
        <h4 className="mb-1 text-micro font-medium text-ink-2">Findings (generated from the numbers, not by AI)</h4>
        <ul className="list-disc space-y-1 pl-4 text-ink-2">
          {s.findings.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      </div>
      <div>
        <h4 className="mb-1 text-micro font-medium text-ink-2">Methods and limitations</h4>
        <p className="text-ink-3">{s.methodology.map((m) => m.name).join(" · ")}</p>
        <ul className="mt-1 list-disc space-y-1 pl-4 text-ink-3">
          {s.limitations.slice(0, 4).map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <p className="mt-2 font-mono text-micro text-ink-3">
          Freshness: {s.freshness.note}
          {s.substitution ? ` Substitute source: ${s.substitution}` : ""}
        </p>
        <Link href={`/analytics?indicator=${item.indicator.code}`} className="mt-2 inline-block text-small font-medium text-accent hover:underline">
          Investigate in the analytics workspace
        </Link>
        {layersForIndicator(item.indicator.code)[0] && (
          <Link href={`/geographic?layer=${layersForIndicator(item.indicator.code)[0].id}`} className="mt-2 ml-4 inline-block text-small font-medium text-accent hover:underline">
            Show on the map
          </Link>
        )}
      </div>
    </div>
  );
}
