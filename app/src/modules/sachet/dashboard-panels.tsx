"use client";

import Link from "next/link";
import { Map as MapIcon, Radio } from "lucide-react";
import { HAZARD_LABEL, RISK_LEVEL_META, RISK_ORDER, type RiskLevel } from "@/core/sachet";
import { useApi } from "@/lib/use-api";
import type { SourcesResponse } from "@/lib/sachet-types";
import type { DistrictRiskLayer } from "@/lib/sachet-map-types";
import { Panel } from "@/components/ui/panel";
import { PanelSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { RiskBadge } from "@/components/sachet/risk-badge";
import { StatusIndicator } from "@/components/sachet/status";
import { Timestamp } from "@/components/sachet/timestamp";
import { RiskSwatch } from "./map-symbols";

const LINK = "text-small font-medium text-accent hover:underline";
const CONNECTION: Record<string, string> = { live: "Live adapter", curated: "Curated file", placeholder: "Not connected", demo: "Demo records" };

/** Dashboard: district-level situation from /api/sachet/map/risk, as text (the map has the same data). */
export function GeographicSituation() {
  const r = useApi<DistrictRiskLayer>("/api/sachet/map/risk");
  const assessed = (r.data?.districts ?? []).filter((d) => d.state === "assessed").sort((a, b) => RISK_ORDER.indexOf(a.highest ?? "insufficient_data") - RISK_ORDER.indexOf(b.highest ?? "insufficient_data"));
  return (
    <Panel
      id="geography"
      title="Geographic situation"
      description="Sachet's latest estimate for each district's representative point. Districts nobody has checked are not assessed, which is not low concern."
      className="xl:col-span-7"
      actions={
        <Link href="/map" className={LINK}>
          <MapIcon className="mr-1 inline size-3.5" aria-hidden="true" />
          Open the map
        </Link>
      }
    >
      {r.status === "error" ? (
        <ErrorState title="District estimates could not load" onRetry={r.retry} compact>
          {r.error}
        </ErrorState>
      ) : !r.data ? (
        <PanelSkeleton lines={3} />
      ) : (
        <>
          <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-small text-ink-2">
            {(["critical", "high", "moderate", "low", "insufficient_data"] as RiskLevel[]).map((l) => (
              <li key={l} className="flex items-center gap-1.5">
                <RiskSwatch level={l} size={14} />
                {RISK_LEVEL_META[l].label}: <span className="font-mono tabular text-ink">{r.data!.counts.byLevel[l] ?? 0}</span>
              </li>
            ))}
            <li className="flex items-center gap-1.5">
              <RiskSwatch level="not_assessed" size={14} />
              Not assessed or expired: <span className="font-mono tabular text-ink">{r.data.counts.not_assessed + r.data.counts.expired}</span>
            </li>
          </ul>
          {assessed.length ? (
            <ul className="mt-3">
              {assessed.slice(0, 8).map((d) => (
                <li key={d.areaId} className="flex flex-wrap items-center gap-2 border-b border-line py-2 last:border-b-0">
                  <RiskBadge level={d.highest ?? "insufficient_data"} short />
                  <Link href={`/map?area=${d.areaId}`} className="text-small font-medium text-ink hover:text-accent hover:underline">
                    {d.name}
                  </Link>
                  {d.drivers.length > 0 && <span className="text-micro text-ink-3">driven by {d.drivers.map((h) => HAZARD_LABEL[h] ?? h).join(", ")}</span>}
                  <Timestamp label="Assessed" iso={d.assessedAt} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No district has a current assessment" compact className="mt-3">
              Run a place check on the map, or an ingestion run, to assess districts. Until then no level is shown, which is not the same as low concern.
            </EmptyState>
          )}
          <p className="mt-2 text-micro text-ink-3">{r.data.notice}</p>
        </>
      )}
    </Panel>
  );
}

/** Dashboard: last successful update, failures and placeholders per source, from /api/sachet/sources. */
export function SourceHealth() {
  const r = useApi<SourcesResponse>("/api/sachet/sources");
  const list = r.data?.sources ?? [];
  const problems = list.filter((s) => s.feed.state !== "healthy").length;
  return (
    <Panel
      id="source-health"
      title="Data quality and source health"
      description={r.data ? `${list.length} sources · ${problems} not healthy. A healthy feed never means there is no hazard.` : "Feed state per source."}
      className="xl:col-span-5"
      actions={
        <Link href="/about#sources" className={LINK}>
          All sources
        </Link>
      }
    >
      {r.status === "error" ? (
        <ErrorState title="Source status could not load" onRetry={r.retry} compact>
          {r.error}
        </ErrorState>
      ) : !r.data ? (
        <PanelSkeleton lines={4} />
      ) : !list.length ? (
        <EmptyState title="No sources registered" icon={Radio} compact />
      ) : (
        <ul>
          {list.map((s) => (
            <li key={s.id} className="border-b border-line py-2 last:border-b-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <StatusIndicator state={s.feed.state} />
                <span className="text-small font-medium text-ink">{s.name}</span>
                <span className="font-mono text-micro text-ink-3">{CONNECTION[s.connection] ?? s.connection}</span>
              </div>
              <p className="text-micro text-ink-3">{s.feed.explanation}</p>
              {s.connection === "live" && (
                <div className="flex flex-wrap gap-x-3">
                  <Timestamp label="Last success" iso={s.feed.lastSuccessAt} />
                  {s.feed.errorSummary && <span className="font-mono text-micro text-danger">Last error: {s.feed.errorSummary.slice(0, 140)}</span>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
