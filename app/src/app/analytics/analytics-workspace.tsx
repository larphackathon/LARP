"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { getIndicator } from "@/core/indicators";
import type { ProvenanceRecord } from "@/core/provenance";
import { getSource } from "@/core/sources";
import { ANALYTICS_DATASETS, RESOLUTION_TO_AGGREGATE, type AnalysisResolution } from "@/config/analytics";
import { CATEGORICAL, ChartLegend, type LegendItem } from "@/components/charts/chart-kit";
import { YearMonthHeatmap } from "@/components/charts/heatmap";
import { HistogramChart } from "@/components/charts/histogram-chart";
import { LineChart, type ChartSeries } from "@/components/charts/line-chart";
import { ColumnChart } from "@/components/charts/bar-chart";
import { SeasonalChart } from "@/components/charts/seasonal-chart";
import { ChartContainer } from "@/components/ui/chart-container";
import { Label, Select, TextInput } from "@/components/ui/controls";
import { EvidencePanel } from "@/components/ui/evidence-panel";
import { AskAssistantButton } from "@/components/ui/ask-assistant";
import { KindBadge } from "@/components/ui/kind-badge";
import { thin } from "@/ai/context";
import { Panel } from "@/components/ui/panel";
import { useCountryNames } from "@/components/workspace/filter-bar";
import { describeRange, rangeFor, useWorkspace } from "@/components/workspace/workspace-context";
import { useApiMany } from "@/lib/use-api";
import type { AnalysisApi, SeriesAnalysis } from "@/lib/api-types";
import { formatValidTime, formatValue } from "@/lib/format";
import { compatibility } from "@/services/analysis";
import { firstDifferences, pearson, type Point } from "@/services/stats";
import { trendPoints, trendSentence } from "@/modules/series-panel";

const RES_LABEL: Record<AnalysisResolution, string> = { daily: "Daily", monthly: "Monthly", seasonal: "Seasonal (DJF, MAM, JJA, SON)", annual: "Annual" };

interface Loaded {
  key: string;
  label: string;
  color: string;
  records: ProvenanceRecord[];
  analysis: SeriesAnalysis | null;
  error?: string;
  substitution?: string;
}

/**
 * Historical analytics workspace. The person chooses a dataset, resolution, period and options;
 * the server returns records and analysis per series; this component draws them and lays the
 * evidence out. Multiple series appear on one axis only when they are compatible.
 */
export function AnalyticsWorkspace() {
  const id = useId();
  const { location, range, filters, setFilters } = useWorkspace();
  const names = useCountryNames();
  const [datasetId, setDatasetId] = useState("gistemp");
  const [maWindow, setMaWindow] = useState<string>("default");
  const [showTrend, setShowTrend] = useState(true);
  const [baseline, setBaseline] = useState<{ from: string; to: string }>({ from: "", to: "" });

  // Deep link from the command center: /analytics?indicator=co2_concentration
  useEffect(() => {
    const ind = new URLSearchParams(window.location.search).get("indicator");
    const d = ANALYTICS_DATASETS.find((x) => x.indicator === ind);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading the URL once after hydration
    if (d) setDatasetId(d.id);
  }, []);

  const ds = ANALYTICS_DATASETS.find((d) => d.id === datasetId)!;
  const ind = getIndicator(ds.indicator)!;
  const wanted = filters.resolution === "auto" ? ds.native : (filters.resolution as AnalysisResolution);
  const res: AnalysisResolution = ds.resolutions.includes(wanted) ? wanted : ds.native;
  const resNote = filters.resolution !== "auto" && !ds.resolutions.includes(wanted) ? `${RES_LABEL[wanted]} is not available for this dataset; showing ${RES_LABEL[res].toLowerCase()}.` : null;
  const period = rangeFor(range, ds.scope === "point" ? "point" : "record");
  const aggregate = res === ds.native ? "none" : RESOLUTION_TO_AGGREGATE[res];
  const by0 = Number(baseline.from);
  const by1 = Number(baseline.to);
  const baselineOk = ds.allowBaseline && baseline.from.length === 4 && baseline.to.length === 4 && by0 <= by1 && res !== "daily";

  const targets = useMemo(() => {
    const common = `indicator=${ds.indicator}&mode=series&aggregate=${aggregate}${period.from ? `&from=${period.from}` : ""}${period.to ? `&to=${period.to}` : ""}${maWindow !== "default" ? `&window=${maWindow}` : ""}${baselineOk ? `&baselineFrom=${by0}&baselineTo=${by1}` : ""}`;
    if (ds.scope === "global") return [{ key: ds.id, label: ind.name, url: `/api/analysis?${common}` }];
    if (ds.scope === "country") return filters.countries.map((c) => ({ key: c, label: names.get(c) ?? c, url: `/api/analysis?${common}&country=${encodeURIComponent(c)}` }));
    return location ? [{ key: "place", label: location.name, url: `/api/analysis?${common}&lat=${location.lat}&lon=${location.lon}` }] : [];
  }, [ds, ind.name, aggregate, period.from, period.to, maWindow, baselineOk, by0, by1, filters.countries, names, location]);

  const { loading, results } = useApiMany<AnalysisApi>(targets.map((t) => t.url));
  const loaded: Loaded[] = targets.map((t, i) => {
    const r = results[i];
    const base = { key: t.key, label: t.label, color: CATEGORICAL[i] };
    if (!r) return { ...base, records: [], analysis: null };
    if (!r.ok) return { ...base, records: [], analysis: null, error: r.error };
    if (r.data.result.status !== "ok") return { ...base, records: [], analysis: null, error: r.data.result.unavailableReason };
    const sub = r.data.result.substitution;
    return {
      ...base,
      records: r.data.result.records.filter((x) => x.kind !== "forecast"),
      analysis: r.data.analysis,
      substitution: sub ? `${getSource(sub.used)?.name} answered instead of ${getSource(sub.preferred)?.name}. ${sub.note}` : undefined,
    };
  });
  const ok = loaded.filter((l) => l.records.length);
  const compat = ok.length > 1 ? ok.slice(1).map((l) => compatibility(ok[0].records, l.records)) : [];
  const blocked = compat.some((c) => !c.comparable);
  const unit = ind.unitLabel;
  const resolution = ok[0]?.records[0]?.temporalResolution ?? "P1Y";
  const single = ok.length === 1 ? ok[0] : null;

  const series: ChartSeries[] = [];
  const legend: LegendItem[] = [];
  for (const l of blocked ? ok.slice(0, 1) : ok) {
    series.push({ id: l.key, label: l.label, color: l.color, points: l.records.map((r) => ({ t: r.time.validFrom, v: r.value })) });
    legend.push({ label: l.label, color: l.color });
  }
  if (single?.analysis?.movingAverage && maWindow !== "off") {
    series.push({ id: "ma", label: `${single.analysis.movingAverage.label} moving average`, color: "var(--ink-2)", style: "smooth", points: single.analysis.movingAverage.points });
    legend.push({ label: `${single.analysis.movingAverage.label} moving average`, color: "var(--ink-2)", style: "smooth" });
  }
  if (single?.analysis && showTrend && single.analysis.trend.status === "ok") {
    series.push({ id: "trend", label: "Linear trend", color: "var(--ink-3)", style: "trend", points: trendPoints(single.analysis, single.records) });
    legend.push({ label: "Linear trend", color: "var(--ink-3)", style: "trend" });
  }
  const state = !targets.length ? "empty" : loading ? "loading" : ok.length ? "ready" : loaded.some((l) => l.error) ? "error" : "empty";
  const chartSummary = `${ind.name}, ${RES_LABEL[res].toLowerCase()}, ${ok.map((l) => `${l.label} (${l.records.length} values)`).join(", ")}.`;
  const precipBars = ds.indicator === "precipitation_sum" && single;

  return (
    <>
      <Panel id="setup" title="What to analyse" description="Choose a dataset; countries, place, period and resolution come from the shared filters above." className="xl:col-span-12">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <div className="md:col-span-2">
            <Label htmlFor={`${id}-ds`}>Dataset</Label>
            <Select id={`${id}-ds`} value={datasetId} onChange={(e) => setDatasetId(e.target.value)}>
              {(["global", "country", "point"] as const).map((scope) => (
                <optgroup key={scope} label={scope === "global" ? "Global records" : scope === "country" ? "Countries (from the filter)" : "Selected place"}>
                  {ANALYTICS_DATASETS.filter((d) => d.scope === scope).map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor={`${id}-ma`}>Moving average</Label>
            <Select id={`${id}-ma`} value={maWindow} onChange={(e) => setMaWindow(e.target.value)}>
              <option value="default">Default window ({res === "annual" ? "10 years" : res === "monthly" ? "12 months" : res === "daily" ? "7 days" : "4 seasons"})</option>
              <option value="off">Off</option>
              {[3, 5, 12, 24, 30].map((w) => (
                <option key={w} value={w}>
                  {w} periods
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor={`${id}-res`}>Resolution</Label>
            <Select id={`${id}-res`} value={res} onChange={(e) => setFilters({ resolution: e.target.value as AnalysisResolution })}>
              {ds.resolutions.map((r) => (
                <option key={r} value={r}>
                  {RES_LABEL[r]}
                  {r === ds.native ? " (as published)" : ""}
                </option>
              ))}
            </Select>
          </div>
          <fieldset className="md:col-span-2">
            <legend className="mb-1 text-small font-medium text-ink-2">Baseline period for comparison (years)</legend>
            {ds.allowBaseline ? (
              <div className="flex items-center gap-2">
                <TextInput aria-label="Baseline start year" inputMode="numeric" placeholder="e.g. 1991" value={baseline.from} onChange={(e) => setBaseline({ ...baseline, from: e.target.value.replace(/\D/g, "").slice(0, 4) })} className="w-28 font-mono" />
                <span className="text-ink-3">to</span>
                <TextInput aria-label="Baseline end year" inputMode="numeric" placeholder="e.g. 2020" value={baseline.to} onChange={(e) => setBaseline({ ...baseline, to: e.target.value.replace(/\D/g, "").slice(0, 4) })} className="w-28 font-mono" />
                <span className="font-mono text-micro text-ink-3">{res === "daily" ? "Not for daily data (needs a daily climatology)." : "Must lie inside the selected period; 80% coverage required."}</span>
              </div>
            ) : (
              <p className="text-small text-ink-3">Not offered: values are already anomalies against the provider&apos;s 1951–1980 baseline.</p>
            )}
          </fieldset>
          <label className="flex items-center gap-2 self-end text-small text-ink-2">
            <input type="checkbox" checked={showTrend} onChange={(e) => setShowTrend(e.target.checked)} className="size-4 accent-[var(--accent)]" />
            Show linear trend (single series)
          </label>
        </div>
        <p className="mt-4 max-w-[90ch] text-small text-ink-2">{ds.context}</p>
        <p className="mt-1 font-mono text-micro text-ink-3">
          Period: {describeRange(range)}
          {period.note ? ` · ${period.note}` : ""}
          {resNote ? ` · ${resNote}` : ""}
          {ds.scope === "country" && filters.countries.length === 0 ? " · Add countries in the filter bar." : ""}
        </p>
      </Panel>

      <Panel
        id="main-chart"
        title={`${ind.name}${ds.scope === "point" && location ? ` at ${location.name.split(",")[0]}` : ""}: ${RES_LABEL[res].toLowerCase()} values`}
        description={`${ind.explanation} Unit: ${unit}. Drag the handles under the chart to zoom into a period.`}
        className="xl:col-span-12"
        actions={
          ok[0] && (
            <div className="flex flex-wrap items-center gap-2">
              <KindBadge kind={ok[0].records[0].kind} />
              {state === "ready" && (
                <AskAssistantButton
                  label="Ask about this chart"
                  question="Explain what is happening in this chart, and what the data can and cannot tell us."
                  context={() => ({
                    type: "chart",
                    page: "/analytics",
                    title: `${ind.name}, ${RES_LABEL[res].toLowerCase()} values, ${describeRange(range)}`,
                    data: {
                      indicator: ind.code,
                      name: ind.name,
                      unit,
                      resolution: res,
                      period: describeRange(range),
                      series: ok.map((l) => ({
                        label: l.label,
                        kind: l.records[0]?.kind,
                        source: `${l.records[0]?.source.attribution ?? ""} (${l.records[0]?.source.datasetId ?? ""})`,
                        place: l.records[0]?.location.name ?? l.records[0]?.location.country ?? null,
                        values: thin(l.records.map((r) => ({ t: r.time.validFrom.slice(0, 10), v: r.value === null ? null : Math.round(r.value * 1000) / 1000 })), 60),
                        latest: l.analysis?.latest ?? null,
                        trend: l.analysis && "perDecade" in l.analysis.trend ? { perDecade: l.analysis.trend.perDecade, stdError: l.analysis.trend.perDecadeStdError, pValue: l.analysis.trend.pValue, significant: l.analysis.trend.significant } : (l.analysis?.trend ?? null),
                        summary: l.analysis ? { mean: l.analysis.summary.mean, min: l.analysis.summary.min, max: l.analysis.summary.max, n: l.analysis.summary.n } : null,
                        recordIds: thin(l.records.map((r) => r.id), 8),
                      })),
                      trendShown: showTrend,
                    },
                  })}
                />
              )}
            </div>
          )
        }
      >
        {state === "ready" && <ChartLegend items={legend} />}
        <div className="mt-2">
          <ChartContainer
            state={state}
            height={320}
            emptyTitle={ds.scope === "point" && !location ? "Choose a place first" : "No values for this selection"}
            emptyBody={ds.scope === "point" && !location ? "Use “Choose a place” on the command center or the geographic page." : loaded.find((l) => l.error)?.error}
            errorBody={loaded.map((l) => l.error && `${l.label}: ${l.error}`).filter(Boolean).join(" ")}
            summary={chartSummary}
          >
            {precipBars && res !== "daily" ? (
              <ColumnChart points={single.records.map((r) => ({ t: r.time.validFrom, v: r.value }))} resolution={resolution} unitLabel={unit} height={320} ariaLabel={chartSummary} />
            ) : (
              <LineChart series={series} resolution={resolution} unitLabel={unit} height={320} zoom ariaLabel={chartSummary} />
            )}
          </ChartContainer>
        </div>
        {state === "ready" && (
          <div className="mt-3 space-y-2">
            {blocked && <p className="text-small text-danger">Only the first series is drawn: {compat.flatMap((c) => c.blockers).join(" ")}</p>}
            {compat.flatMap((c) => c.notes).length > 0 && <p className="font-mono text-micro text-ink-2">{[...new Set(compat.flatMap((c) => c.notes))].join(" ")}</p>}
            {loaded.filter((l) => l.error).map((l) => (
              <p key={l.key} className="font-mono text-micro text-ink-2">
                {l.label}: {l.error}
              </p>
            ))}
            {loaded.filter((l) => l.substitution).map((l) => (
              <p key={l.key} className="font-mono text-micro text-ink-2">
                Substitute source for {l.label}: {l.substitution}
              </p>
            ))}
            {single && showTrend && <p className="text-small text-ink-2">{trendSentence(single.analysis)}</p>}
            <EvidencePanel records={ok.flatMap((l) => l.records)} methods={[...new Set(ok.flatMap((l) => l.analysis?.methods ?? []))]} fileStem={`${ds.indicator}-${res}`} />
          </div>
        )}
      </Panel>

      {ok.length > 0 && <StatsPanel loaded={ok} unit={unit} />}
      {ok.length > 0 && <ComparisonsPanel loaded={ok} unit={unit} />}
      {single?.analysis?.climatology && <SeasonalPanel l={single} unit={unit} />}
      {single && ds.indicator === "global_temperature_anomaly" && res === "monthly" && (
        <Panel id="heatmap" title="Every month since the start of the selection, against 1951–1980" description="Each cell is one month's global anomaly. Warm pole above the 1951–1980 average, cold pole below, grey near zero." className="xl:col-span-12">
          <YearMonthHeatmap points={single.records.map((r) => ({ t: r.time.validFrom, v: r.value }))} unitLabel={unit} baselineLabel="1951–1980" ariaLabel="Monthly global temperature anomalies by year and month" />
        </Panel>
      )}
      {single?.analysis?.histogram && (
        <Panel id="distribution" title="How the values in this selection are distributed" description="A description of the selected period, not a probability of future values. Values in a time series are not independent." className="xl:col-span-6">
          <HistogramChart bins={single.analysis.histogram.bins} unitLabel={unit} median={single.analysis.summary.median} p10={single.analysis.summary.p10} p90={single.analysis.summary.p90} ariaLabel={`Distribution of ${ind.name} values`} />
          <p className="mt-2 font-mono text-micro text-ink-3">{single.analysis.histogram.method}. Outliers screened with a robust z-score above 3.5: {single.analysis.outliers.length ? single.analysis.outliers.map((o) => `${o.t.slice(0, 10)} (${formatValue(o.v)} ${unit})`).join(", ") : "none"}.</p>
        </Panel>
      )}
      {ds.scope === "country" && ok.length > 0 && <CorrelationPanel first={ok[0]} indicator={ds.indicator} period={period} className={single?.analysis?.histogram ? "xl:col-span-6" : "xl:col-span-12"} />}
    </>
  );
}

function StatsPanel({ loaded, unit }: { loaded: Loaded[]; unit: string }) {
  return (
    <Panel id="stats" title="Statistical summary of the selection" description="Computed on the server from the records shown. Missing values are excluded and counted, never filled." className="xl:col-span-12">
      <div className="relative -mx-4 overflow-x-auto">
        <table className="w-full min-w-[56rem] border-collapse font-mono text-micro">
          <thead>
            <tr className="border-y border-line bg-surface-2 text-left text-ink-3">
              {["Series", "Values (gaps)", "Mean", "Median", "Min", "Max", "Std dev", "Trend per decade", "Test", "Verdict"].map((h) => (
                <th key={h} scope="col" className="px-2 py-1.5 font-medium first:pl-4">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loaded.map((l) => {
              const a = l.analysis;
              if (!a) return null;
              const s = a.summary;
              const t = a.trend;
              const rec = (iso: string | undefined) => (iso ? formatValidTime({ time: { validFrom: iso, retrievedAt: iso }, temporalResolution: a.temporalResolution }) : "");
              return (
                <tr key={l.key} className="border-b border-line">
                  <th scope="row" className="py-1.5 pr-2 pl-4 text-left font-normal text-ink">
                    <span className="mr-1.5 inline-block size-2 rounded-full" style={{ background: l.color }} aria-hidden="true" />
                    {l.label}
                  </th>
                  <td className="px-2 py-1.5 text-ink-2">
                    {s.n} ({s.missing})
                  </td>
                  <td className="px-2 py-1.5 text-ink">{formatValue(s.mean)}</td>
                  <td className="px-2 py-1.5 text-ink">{formatValue(s.median)}</td>
                  <td className="px-2 py-1.5 text-ink">
                    {formatValue(s.min?.v ?? null)} <span className="text-ink-3">{rec(s.min?.t)}</span>
                  </td>
                  <td className="px-2 py-1.5 text-ink">
                    {formatValue(s.max?.v ?? null)} <span className="text-ink-3">{rec(s.max?.t)}</span>
                  </td>
                  <td className="px-2 py-1.5 text-ink">{formatValue(s.stdDev)}</td>
                  <td className="px-2 py-1.5 text-ink">{t.status === "ok" ? `${t.perDecade > 0 ? "+" : "−"}${formatValue(Math.abs(t.perDecade))} ± ${formatValue(t.perDecadeStdError)}` : "—"}</td>
                  <td className="px-2 py-1.5 text-ink-2">{t.status === "ok" ? `p ${t.pValue < 0.001 ? "< 0.001" : `= ${t.pValue.toFixed(3)}`}, n_eff ${t.nEffective.toFixed(0)} of ${t.n}` : "—"}</td>
                  <td className="px-2 py-1.5 text-ink-2">{t.status === "ok" ? (t.significant ? (t.slopePerYear > 0 ? "Rising (significant at 5%)" : "Falling (significant at 5%)") : "No clear trend") : t.reason}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 font-mono text-micro text-ink-3">Unit: {unit}. Trend: ordinary least squares against time; significance from a two-sided t-test with the effective sample size adjusted for lag-1 autocorrelation (Santer et al. 2000). A significant trend is not a cause or a forecast.</p>
    </Panel>
  );
}

function ComparisonsPanel({ loaded, unit }: { loaded: Loaded[]; unit: string }) {
  return (
    <Panel id="comparisons" title="Period-over-period comparisons" description="Only like with like: the same dataset, place and resolution. When a fair comparison is not possible, the reason is given instead." className="xl:col-span-12">
      <div className="relative -mx-4 overflow-x-auto">
        <table className="w-full min-w-[44rem] border-collapse text-small">
          <thead>
            <tr className="border-y border-line bg-surface-2 text-left text-micro text-ink-3">
              <th scope="col" className="px-4 py-1.5 font-medium">Series</th>
              <th scope="col" className="px-2 py-1.5 font-medium">Latest</th>
              <th scope="col" className="px-2 py-1.5 font-medium">Comparison</th>
              <th scope="col" className="px-2 py-1.5 font-medium">Change</th>
              <th scope="col" className="px-4 py-1.5 font-medium">Reference</th>
            </tr>
          </thead>
          <tbody>
            {loaded.flatMap((l) =>
              (l.analysis?.comparisons ?? []).map((c, i) => (
                <tr key={`${l.key}-${c.kind}`} className="border-b border-line align-top">
                  <th scope="row" className="px-4 py-1.5 text-left font-normal text-ink">
                    {i === 0 ? l.label : ""}
                  </th>
                  <td className="px-2 py-1.5 font-mono text-micro text-ink">
                    {i === 0 && l.analysis?.latest ? `${formatValue(l.analysis.latest.value)} ${unit} · ${formatValidTime({ time: { validFrom: l.analysis.latest.t, retrievedAt: l.analysis.latest.t }, temporalResolution: l.analysis.temporalResolution })}` : ""}
                  </td>
                  <td className="px-2 py-1.5 text-ink-2">{c.label}</td>
                  <td className="px-2 py-1.5 font-mono text-micro text-ink">
                    {c.status === "ok" ? (
                      <>
                        {c.absolute > 0 ? "+" : c.absolute < 0 ? "−" : "±"}
                        {formatValue(Math.abs(c.absolute))} {unit}
                        {c.percent !== null && <span className="text-ink-3"> ({c.percent > 0 ? "+" : "−"}{formatValue(Math.abs(c.percent), 1)}%)</span>}
                      </>
                    ) : (
                      <span className="text-ink-3">not compared</span>
                    )}
                  </td>
                  <td className="px-4 py-1.5 text-micro text-ink-3">{c.status === "ok" ? `${formatValue(c.reference.value)} ${unit}, ${c.reference.label}` : c.reason}</td>
                </tr>
              )),
            )}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function SeasonalPanel({ l, unit }: { l: Loaded; unit: string }) {
  const a = l.analysis!;
  const clim = a.climatology!;
  const d = a.decomposition;
  return (
    <Panel
      id="seasonal"
      title="Seasonal pattern: recent years against the average month"
      description={`Monthly values of the most recent years against the mean for each calendar month over ${clim.fromYear}–${clim.toYear} (the selection, not a 30-year normal unless it spans one).`}
      className="xl:col-span-12"
    >
      <SeasonalChart points={l.records.map((r) => ({ t: r.time.validFrom, v: r.value }))} climatology={clim.months} climatologyLabel={`Mean ${clim.fromYear}–${clim.toYear}`} unitLabel={unit} ariaLabel="Monthly values by calendar month for recent years" />
      <p className="mt-2 text-small text-ink-2">
        {d?.status === "ok"
          ? `Classical decomposition of the last ${Math.min(360, l.records.length)} months: the seasonal cycle spans ${formatValue(d.seasonalAmplitude)} ${unit} from its lowest to its highest month (${d.seasonal.reduce((m, s) => (s.effect > m.effect ? s : m)).month === 5 ? "peak in May" : `peak in month ${d.seasonal.reduce((m, s) => (s.effect > m.effect ? s : m)).month}`}).`
          : d
            ? `No decomposition: ${d.reason}`
            : null}
      </p>
    </Panel>
  );
}

function CorrelationPanel({ first, indicator, period, className }: { first: Loaded; indicator: string; period: { from?: string; to?: string }; className: string }) {
  const id = useId();
  const options = ["co2_emissions_per_capita", "renewable_share_electricity", "carbon_intensity_electricity", "co2_emissions_total"].filter((c) => c !== indicator);
  const [other, setOther] = useState(options[0]);
  const country = first.records[0]?.location.country ?? first.key;
  const url = `/api/analysis?indicator=${other}&mode=series&country=${encodeURIComponent(country)}${period.from ? `&from=${period.from}` : ""}${period.to ? `&to=${period.to}` : ""}&records=1`;
  const { loading, results } = useApiMany<AnalysisApi>([url]);
  const r = results[0];
  const otherRecs = r?.ok && r.data.result.status === "ok" ? r.data.result.records : [];
  const byYear = new Map(otherRecs.map((x) => [x.time.validFrom.slice(0, 4), x.value]));
  const xs: Point[] = first.records.map((x) => ({ t: x.time.validFrom, v: x.value }));
  const ys: Point[] = first.records.map((x) => ({ t: x.time.validFrom, v: byYear.get(x.time.validFrom.slice(0, 4)) ?? null }));
  const level = pearson(xs.map((p, i) => [p.v, ys[i].v]));
  const dx = firstDifferences(xs);
  const dy = firstDifferences(ys);
  const diff = pearson(dx.map((p, i) => [p.v, dy[i].v]));
  const a = getIndicator(indicator)!;
  const b = getIndicator(other)!;
  const fmt = (c: typeof level) => (c.status === "ok" ? `r = ${c.r.toFixed(2)} (n = ${c.n}, p ${c.pValue < 0.001 ? "< 0.001" : `= ${c.pValue.toFixed(3)}`}${c.significant ? ", significant at 5%" : ", not significant at 5%"})` : c.reason);
  return (
    <Panel id="correlation" title={`Do ${a.name.toLowerCase()} and another indicator move together in ${first.label}?`} description="Pearson correlation over the years both series have values, for the first selected country." className={className}>
      <div className="mb-3 max-w-sm">
        <Label htmlFor={`${id}-o`}>Second indicator</Label>
        <Select id={`${id}-o`} value={other} onChange={(e) => setOther(e.target.value)}>
          {options.map((o) => (
            <option key={o} value={o}>
              {getIndicator(o)!.name}
            </option>
          ))}
        </Select>
      </div>
      {loading ? (
        <p className="text-small text-ink-3">Loading {b.name.toLowerCase()}…</p>
      ) : !otherRecs.length ? (
        <p className="text-small text-ink-3">No values for {b.name.toLowerCase()} in {first.label}: {r?.ok ? r.data.result.unavailableReason : r?.error}</p>
      ) : (
        <dl className="space-y-2 text-small">
          <div>
            <dt className="text-ink-3">Levels (values as published)</dt>
            <dd className="font-mono text-micro text-ink">{fmt(level)}</dd>
          </div>
          <div>
            <dt className="text-ink-3">Year-to-year changes (first differences, removes a shared trend)</dt>
            <dd className="font-mono text-micro text-ink">{fmt(diff)}</dd>
          </div>
          <dd className="text-ink-2">
            Correlation is not causation. Two series that both trend over time correlate strongly in levels even without any link; the year-to-year figure is the more cautious reading. Both
            come from Our World in Data for the same country and years.
          </dd>
        </dl>
      )}
      <p className="mt-3 font-mono text-micro text-ink-3">Computed in the browser with the platform&apos;s statistics engine (src/services/stats.ts) from the records returned by /api/analysis.</p>
    </Panel>
  );
}
