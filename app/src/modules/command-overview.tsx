"use client";

import { type IndicatorFamily } from "@/core/indicators";
import type { DisplayKind } from "@/core/data-kinds";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { useCountryNames } from "@/components/workspace/filter-bar";
import { Panel } from "@/components/ui/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";
import { useApi } from "@/lib/use-api";
import type { OverviewItem, OverviewResponse } from "@/lib/api-types";
import { IndicatorTable } from "./indicator-table";
import { useLedgerReport } from "./evidence-ledger";

export const FAMILY_NOTES: Record<IndicatorFamily, string> = {
  atmospheric: "Conditions at the selected place: model values refreshed hourly, reanalysis for the recent past. Air quality is a CAMS model estimate unless labelled Observed.",
  climate_change: "Long records published monthly or yearly by NASA, NOAA and the Global Carbon Project. Not real-time: each row states its period.",
  environmental: "Water, land, forest, fire and biodiversity. Most of these need API keys or batch jobs that are not connected yet, and say so.",
  energy: "Annual national electricity statistics (Ember via Our World in Data). Published once a year, so the latest value is from last year or earlier.",
};

/** Applies the shared filters to overview rows: provider and availability. */
export function filterItems(items: OverviewItem[], providers: string[], availability: "all" | "operational" | "pending"): OverviewItem[] {
  return items.filter((it) => {
    if (availability === "operational" && (it.status === "pending")) return false;
    if (availability === "pending" && it.status !== "pending") return false;
    if (providers.length && !it.indicator.sources.some((s) => providers.includes(s))) return false;
    return true;
  });
}

/** Fetches the server-side overview once and hands each family's rows to its section. */
export function useOverview() {
  const { location, filters } = useWorkspace();
  const country = filters.countries[0] ?? "OWID_WRL";
  const url = `/api/overview?country=${encodeURIComponent(country)}${location ? `&lat=${location.lat}&lon=${location.lon}` : ""}`;
  const state = useApi<OverviewResponse>(url);
  const counts: Partial<Record<DisplayKind, number>> = {};
  if (state.status === "ready") {
    for (const f of state.data.families)
      for (const it of f.items) {
        if (it.status === "pending" || it.status === "needs_place") continue;
        const k: DisplayKind = it.summary?.currentObservation ? (it.summary.currentObservation.kind as DisplayKind) : "unavailable";
        counts[k] = (counts[k] ?? 0) + 1;
      }
  }
  useLedgerReport("overview", counts);
  return { ...state, country };
}

/** One family's metric table, filtered. */
export function FamilyTable({ family, overview }: { family: IndicatorFamily; overview: ReturnType<typeof useOverview> }) {
  const { filters, location } = useWorkspace();
  const names = useCountryNames();
  const fam = overview.status === "ready" ? overview.data.families.find((f) => f.family === family) : undefined;
  const items = fam ? filterItems(fam.items, filters.providers, filters.availability) : [];
  const scope = family === "atmospheric" || family === "environmental" ? (location ? location.name : "no place selected") : family === "energy" || family === "climate_change" ? `global records and ${names.get(overview.country) ?? overview.country}` : "";
  return (
    <Panel id={`table-${family}`} title={`${fam?.label ?? ""} indicators`} description={`${FAMILY_NOTES[family]} Scope: ${scope}.`} className="xl:col-span-12" bodyClassName="pb-0">
      {overview.status === "error" ? (
        <ErrorState title="The overview did not load" onRetry={overview.retry}>
          {overview.error}
        </ErrorState>
      ) : overview.status !== "ready" ? (
        <div className="space-y-2 pb-4" role="status" aria-label="Loading indicators">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      ) : items.length ? (
        <IndicatorTable items={items} timeZone={location?.timezone} caption={`${fam?.label} indicators`} />
      ) : (
        <p className="pb-4 text-small text-ink-3">No indicators in this category match the current filters.</p>
      )}
    </Panel>
  );
}
