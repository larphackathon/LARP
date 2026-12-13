"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { BarChart3, Lightbulb, Scale } from "lucide-react";
import { AskAssistantButton } from "@/components/ui/ask-assistant";
import { useApi } from "@/lib/use-api";
import { formatTime, formatValue } from "@/lib/format";
import { KindBadge } from "@/components/ui/kind-badge";
import { MetricCard, MetricStrip } from "@/components/ui/metric-card";
import { ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { getIndicator } from "@/core/indicators";
import { useWorkspace } from "@/components/workspace/workspace-context";
import type { ConditionsResponse } from "@/lib/api-types";
import type { DataKind } from "@/core/data-kinds";
import type { RegionContext, Selection } from "./map-types";

function Row({ name, value, unit, kind, when, note, source }: { name: string; value: number | null; unit: string; kind: string; when: string; note?: string; source: string }) {
  return (
    <li className="py-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-small text-ink-2">{name}</span>
        <span className="tabular font-mono text-small font-semibold text-ink">{value === null ? "No data" : `${formatValue(value)} ${unit}`}</span>
      </div>
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-micro text-ink-3">
        <KindBadge kind={(value === null ? "unavailable" : kind) as DataKind} compact />
        <span>{when}</span>
        <span>{source}</span>
      </div>
      {note && <p className="mt-0.5 text-micro text-ink-3">{note}</p>}
    </li>
  );
}

const UNIT_LABEL: Record<string, string> = { Cel: "°C", "%": "%", "m/s": "m/s", "ug/m3": "µg/m³", "t/{person}": "t per person", "g/(kW.h)": "g/kWh", t: "t" };

/** Regional investigation: what the platform knows at the selected place, every value with its kind, time and source. */
export function RegionPanel({ selection }: { selection: Selection }) {
  const router = useRouter();
  const { setLocation, setFilters, filters } = useWorkspace();
  const q = selection.mode === "country" && selection.iso3 ? `country=${selection.iso3}` : `lat=${selection.lat}&lon=${selection.lon}`;
  const region = useApi<RegionContext>(`/api/map/region?${q}`);
  const conditions = useApi<ConditionsResponse>(selection.mode === "point" ? `/api/conditions?lat=${selection.lat}&lon=${selection.lon}` : null);
  const ctx = region.data;
  const name = ctx?.region.name ?? selection.name ?? `${selection.lat.toFixed(2)}°, ${selection.lon.toFixed(2)}°`;

  const openIn = (path: string) => {
    setLocation({ name: selection.name ?? name, lat: selection.lat, lon: selection.lon, country: ctx?.region.iso3 ?? undefined });
    if (ctx?.region.iso3) setFilters({ countries: [...new Set([ctx.region.iso3, ...filters.countries.filter((c) => c !== "OWID_WRL")])] });
    router.push(path);
  };

  return (
    <div className="space-y-4">
      <div>
        <p className="text-h3 font-semibold text-ink">{name}</p>
        <p className="font-mono text-micro text-ink-3">
          {selection.mode === "country" ? "Country · centre of extent " : ""}
          {selection.lat.toFixed(2)}°, {selection.lon.toFixed(2)}°{ctx?.region.iso3 ? ` · ${ctx.region.iso3}` : ""}
          {ctx?.region.continent ? ` · ${ctx.region.continent}` : ""}
        </p>
      </div>

      {selection.mode === "point" && (
        <section aria-labelledby="rp-now">
          <h3 id="rp-now" className="mb-1 text-small font-semibold text-ink">Model conditions at this point now</h3>
          {conditions.status === "loading" && <Skeleton className="h-24" />}
          {conditions.status === "error" && <ErrorState compact title="Conditions unavailable" onRetry={conditions.retry}>{conditions.error}</ErrorState>}
          {conditions.data && (
            <MetricStrip className="grid-cols-2">
              {conditions.data.results.slice(0, 4).map((r) => {
                const def = getIndicator(r.indicator);
                return def ? <MetricCard key={r.indicator} indicator={def} record={r.records[0] ?? null} unavailableReason={r.unavailableReason} className="p-2.5" /> : null;
              })}
            </MetricStrip>
          )}
        </section>
      )}

      {region.status === "error" && <ErrorState compact title="Regional summary unavailable" onRetry={region.retry}>{region.error}</ErrorState>}
      {!ctx && region.status === "loading" && <Skeleton className="h-40" />}
      {ctx && (
        <>
          <section aria-labelledby="rp-country">
            <h3 id="rp-country" className="text-small font-semibold text-ink">Country statistics (latest year)</h3>
            {!ctx.region.iso3 ? (
              <p className="text-small text-ink-3">No country here, so no national statistics.</p>
            ) : (
              <ul className="divide-y divide-line">
                {ctx.countryIndicators.map((r) => (
                  <Row key={r.recordId} name={r.name} value={r.value} unit={UNIT_LABEL[r.unit] ?? r.unit} kind={r.kind} when={r.year} source="Our World in Data" />
                ))}
                {ctx.countryIndicatorsMissing.map((m) => (
                  <li key={m.indicator} className="py-2 text-small text-ink-3">
                    {getIndicator(m.indicator)?.name ?? m.indicator}: unavailable. {m.reason}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="rp-grid">
            <h3 id="rp-grid" className="text-small font-semibold text-ink">From the global sample grid</h3>
            {ctx.gridSummary.length === 0 ? (
              <p className="text-small text-ink-3">No sample point within 1,200 km, or the grid is unavailable.</p>
            ) : (
              <ul className="divide-y divide-line">
                {ctx.gridSummary.map((g) => (
                  <Row key={g.indicator} name={g.name} value={g.value} unit={UNIT_LABEL[g.unit] ?? g.unit} kind={g.kind} when={g.retrievedAt ? `retrieved ${formatTime(g.retrievedAt)}` : ""} note={g.method} source="Open-Meteo" />
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="rp-hs">
            <h3 id="rp-hs" className="text-small font-semibold text-ink">Screening flags nearby</h3>
            {ctx.hotspots.length === 0 ? (
              <p className="text-small text-ink-3">No hotspot rule flagged a sample point in or within 1,500 km of this place.</p>
            ) : (
              <ul className="space-y-1">
                {ctx.hotspots.map((h) => (
                  <li key={h.id} className="text-small text-ink-2">
                    <span className="font-medium text-ink">{h.rule}</span>: peak {formatValue(h.peak)} {UNIT_LABEL[h.unit] ?? h.unit}
                    {h.level ? ` (${h.level})` : ""}, {h.distanceKm === 0 ? "in this country" : `${h.distanceKm} km away`}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {ctx.notes.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-4 text-micro text-ink-3">
              {ctx.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
          <p className="text-micro text-ink-3">{ctx.region.boundarySource}</p>
        </>
      )}

      <div className="flex flex-wrap gap-2 border-t border-line pt-3">
        <Button size="sm" variant="secondary" onClick={() => openIn("/analytics")}>
          <BarChart3 className="size-3.5" aria-hidden="true" /> Trends for this place
        </Button>
        <Button size="sm" variant="secondary" onClick={() => openIn("/overview")}>
          <Scale className="size-3.5" aria-hidden="true" /> Compare countries
        </Button>
        <Button size="sm" variant="secondary" onClick={() => openIn("/insights")}>
          <Lightbulb className="size-3.5" aria-hidden="true" /> Insights
        </Button>
        {ctx && (
          <AskAssistantButton
            variant="primary"
            label="Ask about this region"
            question={`Investigate ${ctx.region.name}: what does the platform's data show here, and what are the limits of that evidence?`}
            context={() => ({
              type: "region",
              page: "/geographic",
              title: ctx.region.name,
              data: {
                region: ctx.region,
                countryIndicators: ctx.countryIndicators.map((r) => ({ indicator: r.indicator, name: r.name, value: r.value, unit: r.unit, year: r.year, kind: r.kind, source: r.attribution, recordId: r.recordId })),
                countryIndicatorsMissing: ctx.countryIndicatorsMissing,
                gridSummary: ctx.gridSummary.map(({ evidence, ...g }) => ({ ...g, evidence: evidence.slice(0, 3) })),
                hotspots: ctx.hotspots,
                notes: ctx.notes,
              },
            })}
          />
        )}
      </div>
      <p className="text-micro text-ink-3">
        The same summary is available to tools as <Link className="underline" href={`/api/map/region?${q}`}>/api/map/region</Link>.
      </p>
    </div>
  );
}
