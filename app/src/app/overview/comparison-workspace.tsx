"use client";

import { useId, useState } from "react";
import { MapPin } from "lucide-react";
import { getIndicator } from "@/core/indicators";
import type { ProvenanceRecord } from "@/core/provenance";
import { ScatterChart } from "@/components/charts/scatter-chart";
import { ChartContainer } from "@/components/ui/chart-container";
import { Label, Select } from "@/components/ui/controls";
import { EvidencePanel } from "@/components/ui/evidence-panel";
import { PlaceSearch } from "@/components/ui/geo-panel";
import { KindBadge } from "@/components/ui/kind-badge";
import { Panel } from "@/components/ui/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { SourceAttribution } from "@/components/ui/source-attribution";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { useCountryNames } from "@/components/workspace/filter-bar";
import { useWorkspace, type WorkspaceLocation } from "@/components/workspace/workspace-context";
import { CONDITION_INDICATORS } from "@/config/dashboard";
import { useApi, useApiMany } from "@/lib/use-api";
import type { CompareResponse, ConditionsResponse, CrossSectionResponse } from "@/lib/api-types";
import { formatTime, formatValidTime, formatValue } from "@/lib/format";
import { CountrySeriesPanel } from "@/modules/series-panel";
import { countKinds, useLedgerReport } from "@/modules/evidence-ledger";

/** OWID indicators the compare and cross-section routes accept (mirrors COUNTRY_INDICATORS on the server). */
export const COUNTRY_INDICATOR_CODES = ["co2_emissions_per_capita", "renewable_share_electricity", "carbon_intensity_electricity", "co2_emissions_total"] as const;
type CountryIndicator = (typeof COUNTRY_INDICATOR_CODES)[number];

function IndicatorSelect({ value, onChange, label, exclude }: { value: string; onChange: (v: CountryIndicator) => void; label: string; exclude?: string }) {
  const id = useId();
  return (
    <div className="w-[min(18rem,calc(100vw-5rem))] min-w-0">
      <Label htmlFor={id}>{label}</Label>
      <Select id={id} value={value} onChange={(e) => onChange(e.target.value as CountryIndicator)}>
        {COUNTRY_INDICATOR_CODES.filter((c) => c !== exclude).map((c) => (
          <option key={c} value={c}>
            {getIndicator(c)?.name} ({getIndicator(c)?.unitLabel})
          </option>
        ))}
      </Select>
    </div>
  );
}


/** Source line for OWID panels: annual national figures, with the years shown and the retrieval time. */
function OwidFooter({ records, years }: { records: ProvenanceRecord[]; years?: string }) {
  const ys = years ?? [...new Set(records.map((r) => r.time.validFrom.slice(0, 4)))].sort().join(", ");
  const retrieved = records.map((r) => r.time.retrievedAt).sort().at(-1);
  return (
    <SourceAttribution
      sources={["owid"]}
      note={`Our World in Data (CC BY 4.0) · Historical, annual national figures${ys ? ` · year ${ys}` : ""}${retrieved ? ` · retrieved ${formatTime(retrieved)}` : ""}`}
    />
  );
}

/** Ranking of the selected countries for one indicator, ranked only within one shared year. */
function RankingPanel({ indicator, setIndicator }: { indicator: CountryIndicator; setIndicator: (v: CountryIndicator) => void }) {
  const { filters } = useWorkspace();
  const ind = getIndicator(indicator)!;
  const url = filters.countries.length ? `/api/compare?indicator=${indicator}&countries=${filters.countries.join(",")}` : null;
  const { status, data, error, retry } = useApi<CompareResponse>(url);
  const rows = status === "ready" ? [...data.rows].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99)) : [];
  const records = rows.flatMap((r) => (r.record ? [r.record] : []));
  useLedgerReport("compare-ranking", countKinds(records));
  const max = Math.max(0, ...records.map((r) => Math.abs(r.value ?? 0)));

  return (
    <Panel
      id="ranking"
      title="Country ranking, latest shared year"
      description="Latest value per selected country from one dataset. Countries are ranked only against others with a value for the same year."
      className="xl:col-span-7"
      actions={<IndicatorSelect value={indicator} onChange={setIndicator} label="Indicator" />}
      footer={<OwidFooter records={records} />}
    >
      {!filters.countries.length ? (
        <EmptyState title="No countries selected" compact>
          Add countries in the filter bar above.
        </EmptyState>
      ) : status === "error" ? (
        <ErrorState title="The comparison did not load" onRetry={retry}>
          {error}
        </ErrorState>
      ) : status !== "ready" ? (
        <Skeleton className="h-48" />
      ) : data.unavailableReason ? (
        <EmptyState title="Unavailable" compact>
          {data.unavailableReason}
        </EmptyState>
      ) : (
        <div className="space-y-3">
          <div className="relative -mx-4 overflow-x-auto">
            <table className="w-full min-w-[34rem] border-collapse text-small">
              <caption className="sr-only">
                {ind.name} by country, {ind.unitLabel}
              </caption>
              <thead>
                <tr className="border-y border-line bg-surface-2 text-left text-micro text-ink-3">
                  <th scope="col" className="px-4 py-2 font-medium">Rank</th>
                  <th scope="col" className="px-2 py-2 font-medium">Country</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">Value ({ind.unitLabel})</th>
                  <th scope="col" className="w-1/3 px-2 py-2 font-medium"><span className="sr-only">Bar</span></th>
                  <th scope="col" className="px-2 py-2 font-medium">Year</th>
                  <th scope="col" className="px-4 py-2 font-medium">Kind</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.code} className="border-b border-line">
                    <td className="tabular px-4 py-2 font-mono text-ink-2">{r.rank ?? "not ranked"}</td>
                    <th scope="row" className="px-2 py-2 text-left font-medium text-ink">
                      {r.name ?? r.code}
                      <span className="block font-mono text-micro font-normal text-ink-3">{r.code}</span>
                    </th>
                    <td className="tabular px-2 py-2 text-right font-mono text-ink">{r.record ? formatValue(r.record.value) : "unavailable"}</td>
                    <td className="px-2 py-2">
                      {r.record?.value != null && max > 0 && (
                        <span className="block h-2 rounded-r-[4px] bg-[var(--cat-1)]" style={{ width: `${(Math.abs(r.record.value) / max) * 100}%` }} aria-hidden="true" />
                      )}
                    </td>
                    <td className="tabular px-2 py-2 font-mono text-ink-2">{r.record ? formatValidTime(r.record) : "—"}</td>
                    <td className="px-4 py-2">{r.record ? <KindBadge kind={r.record.kind} compact /> : <span className="text-micro text-ink-3">{r.reason}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-small text-ink-2">{data.ranking.note}</p>
          <EvidencePanel
            records={records}
            methods={["latest_value", "ranking"]}
            fileStem={`${indicator}-ranking`}
            notes={[data.ranking.normalised ? "This indicator is already normalised (per person or per unit), so countries of different size can be compared." : "National totals are not normalised: large countries rank high because they are large. Use per-capita emissions to compare countries of different size."]}
          />
        </div>
      )}
    </Panel>
  );
}

/** Every country indicator for the selected countries in one table: latest year per cell, printed. */
function CountryMatrix() {
  const { filters } = useWorkspace();
  const names = useCountryNames();
  const urls = filters.countries.length ? COUNTRY_INDICATOR_CODES.map((c) => `/api/compare?indicator=${c}&countries=${filters.countries.join(",")}`) : [];
  const { loading, results } = useApiMany<CompareResponse>(urls);
  const records: ProvenanceRecord[] = results.flatMap((r) => (r?.ok ? r.data.rows.flatMap((x) => (x.record ? [x.record] : [])) : []));
  useLedgerReport("compare-matrix", countKinds(records));
  const cell = (ci: number, code: string) => {
    const r = results[ci];
    if (!r) return <Skeleton className="h-4 w-16" />;
    if (!r.ok) return <span className="text-micro text-ink-3">unavailable</span>;
    const row = r.data.rows.find((x) => x.code === code);
    if (!row?.record) return <span className="text-micro text-ink-3">{row?.reason ?? "no value"}</span>;
    return (
      <span>
        <span className="tabular font-mono text-ink">{formatValue(row.record.value)}</span>
        <span className="block font-mono text-micro text-ink-3">{formatValidTime(row.record)}</span>
      </span>
    );
  };
  return (
    <Panel
      id="matrix"
      title="Side by side: every country indicator"
      description="One row per country, one column per indicator. Each cell prints the year it describes, because the latest year differs by dataset and country."
      className="xl:col-span-5"
      footer={<OwidFooter records={records} />}
    >
      {!filters.countries.length ? (
        <EmptyState title="No countries selected" compact>
          Add countries in the filter bar above.
        </EmptyState>
      ) : (
        <div className="relative -mx-4 overflow-x-auto" aria-busy={loading}>
          <table className="w-full min-w-[30rem] border-collapse text-small">
            <thead>
              <tr className="border-y border-line bg-surface-2 text-left text-micro text-ink-3">
                <th scope="col" className="px-4 py-2 font-medium">Country</th>
                {COUNTRY_INDICATOR_CODES.map((c) => (
                  <th key={c} scope="col" className="px-2 py-2 font-medium">
                    {getIndicator(c)?.name}
                    <span className="block font-mono font-normal">{getIndicator(c)?.unitLabel}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filters.countries.map((code) => (
                <tr key={code} className="border-b border-line align-top">
                  <th scope="row" className="px-4 py-2 text-left font-medium text-ink">
                    {names.get(code) ?? code}
                  </th>
                  {COUNTRY_INDICATOR_CODES.map((c, ci) => (
                    <td key={c} className="px-2 py-2">
                      {cell(ci, code)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

/** One point per country for two indicators in one year, with Pearson r and its caveats. */
function CrossSectionPanel() {
  const { filters } = useWorkspace();
  const [x, setX] = useState<CountryIndicator>("renewable_share_electricity");
  const [y, setY] = useState<CountryIndicator>("carbon_intensity_electricity");
  const { status, data, error, retry } = useApi<CrossSectionResponse>(`/api/cross-section?x=${x}&y=${y}`);
  const ix = getIndicator(x)!;
  const iy = getIndicator(y)!;
  const points = status === "ready" ? data.points.map((p) => ({ id: p.code, label: p.name, x: p.x, y: p.y, highlight: filters.countries.includes(p.code) })) : [];
  const corr = status === "ready" ? data.correlation : null;
  const summary = `${ix.name} against ${iy.name}, one point per country${status === "ready" && data.year ? ` in ${data.year}` : ""}.`;
  const state = status === "error" || (status === "ready" && data.unavailableReason) ? "error" : status !== "ready" ? "loading" : points.length ? "ready" : "empty";
  return (
    <Panel
      id="cross-section"
      title="Relationship between two indicators across countries"
      description="Each dot is one country in one year. Selected countries are larger and named in the tooltip."
      className="xl:col-span-7"
      footer={<OwidFooter records={[]} years={status === "ready" ? (data.year ?? "") : ""} />}
    >
      <div className="mb-3 flex flex-wrap gap-2">
        <IndicatorSelect value={x} onChange={(v) => (v === y ? (setY(x), setX(v)) : setX(v))} label="Horizontal axis" />
        <IndicatorSelect value={y} onChange={(v) => (v === x ? (setX(y), setY(v)) : setY(v))} label="Vertical axis" />
      </div>
      <ChartContainer state={state} height={300} summary={summary} onRetry={retry} errorBody={error ?? (status === "ready" ? data.unavailableReason : undefined)} emptyTitle="No pairs" emptyBody="No country has both values in the same year.">
        <ScatterChart points={points} xLabel={`${ix.name} (${ix.unitLabel})`} yLabel={`${iy.name} (${iy.unitLabel})`} height={300} ariaLabel={summary} />
      </ChartContainer>
      {status === "ready" && !data.unavailableReason && (
        <div className="mt-3 space-y-1.5 text-small text-ink-2">
          <p>
            <span className="font-medium text-ink">Year {data.year ?? "unknown"}, {data.points.length} countries.</span>{" "}
            {corr?.status === "ok"
              ? `Pearson r = ${corr.r.toFixed(2)} (n = ${corr.n}, two-sided t-test ${corr.pValue < 0.001 ? "p < 0.001" : `p = ${corr.pValue.toFixed(3)}`}; ${corr.significant ? "different from zero at the 5% level" : "not different from zero at the 5% level"}).`
              : `No correlation: ${corr?.reason}`}
          </p>
          <ul className="list-disc space-y-0.5 pl-5 text-micro">
            {data.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}

/** Current values at two places, row by row; differences only where both values share source, kind and unit. */
function PlaceComparison() {
  const { location } = useWorkspace();
  const [other, setOther] = useState<WorkspaceLocation | null>(null);
  const places = [location, other];
  const urls = places.filter((p): p is WorkspaceLocation => !!p).map((p) => `/api/conditions?lat=${p.lat}&lon=${p.lon}`);
  const { loading, results } = useApiMany<ConditionsResponse>(urls);
  const byPlace = places.map((p, i) => {
    if (!p) return null;
    const idx = places.slice(0, i + 1).filter(Boolean).length - 1;
    const r = results[idx];
    return r?.ok ? new Map(r.data.results.map((x) => [x.indicator, x])) : r ? "error" : null;
  });
  const recordsAll = byPlace.flatMap((m) => (m && m !== "error" ? [...m.values()].flatMap((x) => (x.records.at(-1) ? [x.records.at(-1)!] : [])) : []));
  useLedgerReport("compare-places", countKinds(recordsAll));

  return (
    <Panel
      id="places"
      title="Two places side by side"
      description="Current values at the selected place and one more. A difference is printed only when both values come from the same source, kind and unit."
      className="xl:col-span-5"
    >
      {!location ? (
        <EmptyState title="Choose a place first" icon={MapPin} compact>
          Use Choose a place at the top of the page, then pick a second place here.
        </EmptyState>
      ) : (
        <div className="space-y-3">
          <PlaceSearch label={other ? `Second place: ${other.name}` : "Second place"} onChoose={setOther} />
          {other && (
            <div className="relative -mx-4 overflow-x-auto" aria-busy={loading}>
              <table className="w-full min-w-[30rem] border-collapse text-small">
                <thead>
                  <tr className="border-y border-line bg-surface-2 text-left text-micro text-ink-3">
                    <th scope="col" className="px-4 py-2 font-medium">Indicator</th>
                    <th scope="col" className="px-2 py-2 font-medium">{location.name}<span className="block font-mono font-normal">{location.lat.toFixed(2)}, {location.lon.toFixed(2)}</span></th>
                    <th scope="col" className="px-2 py-2 font-medium">{other.name}<span className="block font-mono font-normal">{other.lat.toFixed(2)}, {other.lon.toFixed(2)}</span></th>
                    <th scope="col" className="px-4 py-2 font-medium">Second minus first</th>
                  </tr>
                </thead>
                <tbody>
                  {CONDITION_INDICATORS.map((code) => {
                    const ind = getIndicator(code)!;
                    const recs = byPlace.map((m) => (m && m !== "error" ? (m.get(code)?.records.at(-1) ?? null) : null));
                    const [a, b] = recs;
                    const same = a && b && a.value !== null && b.value !== null && a.source.providerId === b.source.providerId && a.kind === b.kind && a.unit === b.unit;
                    const cell = (r: ProvenanceRecord | null, i: number) =>
                      byPlace[i] === "error" ? (
                        <span className="text-micro text-ink-3">request failed</span>
                      ) : !byPlace[i] ? (
                        <Skeleton className="h-4 w-14" />
                      ) : r ? (
                        <span>
                          <span className="tabular font-mono text-ink">{formatValue(r.value)}</span> <KindBadge kind={r.kind} compact />
                          <span className="block font-mono text-micro text-ink-3">
                            {formatTime(r.time.validFrom, i === 0 ? location.timezone : other.timezone)}
                            {r.quality.stale ? " · stale" : ""}
                          </span>
                        </span>
                      ) : (
                        <span className="text-micro text-ink-3">unavailable</span>
                      );
                    return (
                      <tr key={code} className="border-b border-line align-top">
                        <th scope="row" className="px-4 py-2 text-left font-medium text-ink">
                          {ind.name}
                          <span className="block font-mono text-micro font-normal text-ink-3">{ind.unitLabel}</span>
                        </th>
                        <td className="px-2 py-2">{cell(a, 0)}</td>
                        <td className="px-2 py-2">{cell(b, 1)}</td>
                        <td className="tabular px-4 py-2 font-mono text-ink-2">{same ? `${b!.value! - a!.value! >= 0 ? "+" : "−"}${formatValue(Math.abs(b!.value! - a!.value!))}` : "not comparable"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {other && <EvidencePanel records={recordsAll} methods={["latest_value"]} fileStem="two-places" notes={["Values are each place's latest available value; valid times can differ by a few minutes to hours between places and sources."]} />}
        </div>
      )}
    </Panel>
  );
}

export function ComparisonWorkspace() {
  const { filters } = useWorkspace();
  const names = useCountryNames();
  const [indicator, setIndicator] = useState<CountryIndicator>("co2_emissions_per_capita");
  const ind = getIndicator(indicator)!;
  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
      <RankingPanel indicator={indicator} setIndicator={setIndicator} />
      <CountryMatrix />
      <CountrySeriesPanel
        id="regional-trends"
        className="xl:col-span-12"
        indicator={indicator}
        countries={filters.countries}
        names={names}
        from="1990-01-01"
        title={`${ind.name}: trends since 1990 for the selected countries`}
        description="The ranking indicator over time. One dataset and one unit, so the lines share an axis. Drag the handles under the chart to zoom."
        height={280}
      />
      <CrossSectionPanel />
      <PlaceComparison />
    </div>
  );
}
