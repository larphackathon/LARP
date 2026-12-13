"use client";

import { getIndicator } from "@/core/indicators";
import type { ProvenanceRecord } from "@/core/provenance";
import { getSource } from "@/core/sources";
import { ColumnChart } from "@/components/charts/bar-chart";
import { CATEGORICAL, ChartLegend, type LegendItem } from "@/components/charts/chart-kit";
import { LineChart, type ChartSeries } from "@/components/charts/line-chart";
import { ChartContainer } from "@/components/ui/chart-container";
import { EvidencePanel } from "@/components/ui/evidence-panel";
import { Panel } from "@/components/ui/panel";
import { useApi, useApiMany } from "@/lib/use-api";
import type { AnalysisApi, SeriesAnalysis } from "@/lib/api-types";
import { formatTime, formatValue } from "@/lib/format";
import { decimalYear } from "@/services/stats";
import { countKinds, useLedgerReport } from "./evidence-ledger";

/** Fitted trend values at each period, for drawing the OLS line from the server's analysis. */
export function trendPoints(a: SeriesAnalysis, records: ProvenanceRecord[]): { t: string; v: number | null }[] {
  if (a.trend.status !== "ok") return [];
  const { slopePerYear, intercept, span } = a.trend;
  return records.map((r) => {
    const x = decimalYear({ t: r.time.validFrom, t2: r.time.validTo });
    return { t: r.time.validFrom, v: x >= span[0] - 1e-9 && x <= span[1] + 1e-9 ? intercept + slopePerYear * x : null };
  });
}

/** One sentence on the trend, with the test named, for chart footers. */
export function trendSentence(a: SeriesAnalysis | null): string | null {
  if (!a) return null;
  const u = a.indicator.unitLabel;
  if (a.trend.status === "ok") {
    const t = a.trend;
    const p = t.pValue < 0.001 ? "p < 0.001" : `p = ${t.pValue.toFixed(3)}`;
    return `Linear trend ${Math.floor(t.span[0])}–${Math.floor(t.span[1])}: ${t.perDecade > 0 ? "+" : "−"}${formatValue(Math.abs(t.perDecade))} ± ${formatValue(t.perDecadeStdError)} ${u} per decade (${p}, autocorrelation-adjusted; ${t.significant ? "different from zero at the 5% level" : "not different from zero at the 5% level"}).`;
  }
  return `No trend line: ${a.trend.reason}`;
}

export interface SeriesPanelProps {
  id: string;
  title: string;
  description: string;
  /** Query string for /api/analysis (without the leading ?) */
  query: string | null;
  chart: "line" | "area" | "columns" | "diverging";
  /** Shown when query is null */
  idleMessage?: string;
  baselineLabel?: string;
  showMovingAverage?: boolean;
  showTrend?: boolean;
  height?: number;
  className?: string;
  ledgerKey?: string;
}

/** A chart panel for one indicator, analysed on the server: chart, legend, trend sentence, evidence panel and attribution. */
export function SeriesPanel({ id, title, description, query, chart, idleMessage, baselineLabel, showMovingAverage = true, showTrend = true, height = 240, className, ledgerKey }: SeriesPanelProps) {
  const { status, data, error, retry } = useApi<AnalysisApi>(query ? `/api/analysis?${query}` : null);
  const ok = status === "ready" && data.result.status === "ok";
  const records = ok ? data.result.records.filter((r) => r.kind !== "forecast") : [];
  const a = ok ? data.analysis : null;
  useLedgerReport(ledgerKey ?? id, status === "ready" ? countKinds(records.slice(-1)) : {});
  const ind = a ? getIndicator(a.indicator.code) : undefined;
  const unit = a?.indicator.unitLabel ?? "";
  const res = records[0]?.temporalResolution ?? "P1Y";
  const pts = records.map((r) => ({ t: r.time.validFrom, v: r.value }));
  const series: ChartSeries[] = [{ id: "v", label: ind?.name ?? "Values", color: CATEGORICAL[0], points: pts, area: chart === "area" }];
  const legend: LegendItem[] = [{ label: chart === "columns" || chart === "diverging" ? (chart === "diverging" ? "Above / below baseline" : "Values") : "Values", color: CATEGORICAL[0], shape: chart === "columns" || chart === "diverging" ? "box" : "line" }];
  if (a?.movingAverage && showMovingAverage && (chart === "line" || chart === "area")) {
    series.push({ id: "ma", label: `${a.movingAverage.label} moving average`, color: "var(--ink-2)", style: "smooth", points: a.movingAverage.points.map((p) => ({ t: p.t, v: p.v })) });
    legend.push({ label: `${a.movingAverage.label} moving average`, color: "var(--ink-2)", style: "smooth" });
  }
  if (a && showTrend && a.trend.status === "ok" && (chart === "line" || chart === "area")) {
    series.push({ id: "trend", label: "Linear trend", color: "var(--ink-3)", style: "trend", points: trendPoints(a, records) });
    legend.push({ label: "Linear trend", color: "var(--ink-3)", style: "trend" });
  }
  const src = data?.result.sourceId ? getSource(data.result.sourceId) : undefined;
  const state = !query ? "empty" : status === "error" ? "error" : status !== "ready" ? "loading" : records.length ? "ready" : "empty";
  const summary = `${ind?.name ?? "Series"}: ${records.length} values${a?.latest ? `, latest ${formatValue(a.latest.value)} ${unit}` : ""}, from ${src?.name ?? "no source"}.`;

  return (
    <Panel
      id={id}
      title={title}
      description={description}
      className={className}
      footer={
        <p className="flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-micro text-ink-3">
          <span>
            <span className="text-ink-2">Source</span>{" "}
            {src ? (
              <a href={src.attributionUrl} target="_blank" rel="noreferrer" className="underline decoration-line-strong underline-offset-2 hover:text-accent">
                {src.attribution}
              </a>
            ) : (
              "none"
            )}
          </span>
          {a?.period && (
            <span>
              <span className="text-ink-2">Valid</span> {a.period.from.slice(0, 10)} to {a.period.to.slice(0, 10)} (UTC)
            </span>
          )}
          <span>
            <span className="text-ink-2">Retrieved</span> {a?.retrievedAt ? formatTime(a.retrievedAt) : "not fetched"}
          </span>
        </p>
      }
    >
      {state === "ready" && <ChartLegend items={legend} note={a && a.completeness.present < a.completeness.total ? `${a.completeness.total - a.completeness.present} gaps (no value in source)` : undefined} />}
      <div className="mt-2">
        <ChartContainer
          state={state}
          height={height}
          onRetry={retry}
          errorBody={error}
          emptyTitle={!query ? "Nothing selected" : "No values for this selection"}
          emptyBody={!query ? idleMessage : data?.result.unavailableReason ?? data?.summary.unavailableReason}
          summary={summary}
        >
          {chart === "columns" || chart === "diverging" ? (
            <ColumnChart points={pts} resolution={res} unitLabel={unit} height={height} mode={chart === "diverging" ? "diverging" : "single"} baselineLabel={baselineLabel} ariaLabel={summary} />
          ) : (
            <LineChart series={series} resolution={res} unitLabel={unit} height={height} ariaLabel={summary} />
          )}
        </ChartContainer>
      </div>
      {state === "ready" && (
        <div className="mt-3 space-y-2">
          {showTrend && trendSentence(a) && <p className="text-small text-ink-2">{trendSentence(a)}</p>}
          {data?.result.substitution && (
            <p className="font-mono text-micro text-ink-2">
              Substitute source: {getSource(data.result.substitution.used)?.name} instead of {getSource(data.result.substitution.preferred)?.name}. {data.result.substitution.note}
            </p>
          )}
          <EvidencePanel records={records} methods={a?.methods} fileStem={`${a?.indicator.code ?? "series"}`} />
        </div>
      )}
    </Panel>
  );
}

/** Same indicator for several countries on one axis (compatible by construction: one dataset, one unit). */
export function CountrySeriesPanel({
  id,
  indicator,
  countries,
  names,
  from,
  to,
  title,
  description,
  height = 260,
  className,
}: {
  id: string;
  indicator: string;
  countries: string[];
  names: Map<string, string>;
  from?: string;
  to?: string;
  title: string;
  description: string;
  height?: number;
  className?: string;
}) {
  const ind = getIndicator(indicator)!;
  const urls = countries.map((c) => `/api/analysis?indicator=${indicator}&mode=series&country=${encodeURIComponent(c)}${from ? `&from=${from}` : ""}${to ? `&to=${to}` : ""}`);
  const { loading, results } = useApiMany<AnalysisApi>(urls);
  const series: ChartSeries[] = [];
  const records: ProvenanceRecord[] = [];
  const failures: string[] = [];
  countries.forEach((c, i) => {
    const r = results[i];
    if (!r) return;
    if (!r.ok) return failures.push(`${names.get(c) ?? c}: ${r.error}`);
    if (r.data.result.status !== "ok") return failures.push(`${names.get(c) ?? c}: ${r.data.result.unavailableReason}`);
    const recs = r.data.result.records;
    records.push(...recs);
    series.push({ id: c, label: names.get(c) ?? recs[0]?.location.name ?? c, color: CATEGORICAL[i], points: recs.map((x) => ({ t: x.time.validFrom, v: x.value })) });
  });
  const state = !countries.length ? "empty" : loading ? "loading" : series.length ? "ready" : failures.length ? "error" : "empty";
  const summary = `${ind.name} for ${series.map((s) => s.label).join(", ")}, ${ind.unitLabel}.`;
  const src = getSource("owid")!;
  return (
    <Panel
      id={id}
      title={title}
      description={description}
      className={className}
      footer={
        <p className="font-mono text-micro text-ink-3">
          <span className="text-ink-2">Source</span>{" "}
          <a href={src.attributionUrl} target="_blank" rel="noreferrer" className="underline decoration-line-strong underline-offset-2 hover:text-accent">
            {src.attribution}
          </a>{" "}
          · Historical (annual national figures) · {records[0] ? `retrieved ${formatTime(records[0].time.retrievedAt)}` : "not fetched"}
        </p>
      }
    >
      {state === "ready" && <ChartLegend items={series.map((s) => ({ label: s.label, color: s.color }))} />}
      <div className="mt-2">
        <ChartContainer state={state} height={height} errorBody={failures.join(" ")} emptyTitle="No countries selected" emptyBody="Add countries in the filter bar." summary={summary}>
          <LineChart series={series} resolution="P1Y" unitLabel={ind.unitLabel} height={height} ariaLabel={summary} zoom />
        </ChartContainer>
      </div>
      {state === "ready" && (
        <div className="mt-3 space-y-2">
          {failures.length > 0 && <p className="font-mono text-micro text-ink-2">Not shown: {failures.join(" ")}</p>}
          <EvidencePanel records={records} methods={["latest_value"]} fileStem={`${indicator}-countries`} notes={["All lines come from the same dataset and definition, so they share one axis. Years without a value are gaps."]} />
        </div>
      )}
    </Panel>
  );
}
