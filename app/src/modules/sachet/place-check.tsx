"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronDown, Gauge, Sprout } from "lucide-react";
import { ESTIMATE_NOTICE, HAZARD_LABEL, RISK_LEVEL_META } from "@/core/sachet";
import { FRESHNESS_LABEL } from "@/core/sachet-map";
import { useApi } from "@/lib/use-api";
import type { AssessResponse, HazardAssessment, SourceOutcome, TimelineResponse } from "@/lib/sachet-map-types";
import { KindBadge } from "@/components/ui/kind-badge";
import { PanelSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { DemoBadge, DemoNote } from "@/components/sachet/demo";
import { RiskBadge } from "@/components/sachet/risk-badge";
import { Timestamp } from "@/components/sachet/timestamp";
import type { DisplayKind } from "@/core/data-kinds";

export type PlaceQuery = { area: string } | { lat: number; lon: number };

export const placeParams = (q: PlaceQuery) => ("area" in q ? `area=${q.area}` : `lat=${q.lat.toFixed(4)}&lon=${q.lon.toFixed(4)}`);

const INPUT_STATUS: Record<SourceOutcome["status"], string> = {
  live: "Retrieved from the provider for this check",
  cached: "Provider did not answer: last stored real values used",
  unavailable: "Unavailable: no value from the provider and none stored",
};
const SOURCE_NAME: Record<string, string> = {
  "open-meteo": "Open-Meteo forecast",
  "open-meteo-flood": "Open-Meteo Flood (GloFAS)",
  "open-meteo-air-quality": "Open-Meteo Air Quality (CAMS)",
};

/** Place check: per-hazard assessments with a "Why this level?" panel built only from the backend's factors. */
export function PlaceCheck({ query, periodFrom, periodLabel, onStored }: { query: PlaceQuery; periodFrom?: string; periodLabel?: string; onStored?: () => void }) {
  const r = useApi<AssessResponse>(`/api/sachet/assess?${placeParams(query)}`);
  const [now] = useState(() => Date.now());
  const stored = r.data?.stored ?? false;
  // A stored district check changes the map's district layer: tell the page so it can refresh it
  useEffect(() => {
    if (stored) onStored?.();
  }, [stored, onStored]);
  const areaId = r.data?.place.areaId ?? ("area" in query ? query.area : null);
  const inc = useApi<TimelineResponse>(areaId ? `/api/sachet/timeline?family=incident&area=${areaId}&limit=5${periodFrom ? `&from=${periodFrom}` : ""}` : null);

  if (r.status === "error")
    return (
      <ErrorState title="The place check could not run" onRetry={r.retry} compact>
        {r.error}
      </ErrorState>
    );
  if (!r.data || r.status === "loading")
    return (
      <div aria-busy="true">
        <p className="mb-2 text-small text-ink-3" role="status">
          Gathering inputs from the providers and running the rules. This can take a few seconds.
        </p>
        <PanelSkeleton lines={5} />
      </div>
    );
  const d = r.data;
  const hasDemo = d.assessments.some((a) => a.isDemo);
  return (
    <div className="flex flex-col gap-3" aria-live="polite">
      <div>
        <h3 className="text-h3 font-semibold text-ink">{d.place.areaName}</h3>
        <p className="text-small text-ink-2">
          District · boundaries indicative (nepal-geojson, MIT), not an official survey.{" "}
          {d.place.pointKind === "point" ? (
            <>
              Checked at the point {d.place.point.lat.toFixed(3)}, {d.place.point.lon.toFixed(3)} (approximate: model inputs describe grid cells kilometres wide).
            </>
          ) : (
            <>Checked at one representative point inside the district ({d.place.point.lat.toFixed(3)}, {d.place.point.lon.toFixed(3)}). Conditions differ across a district.</>
          )}
        </p>
        <p className="mt-1 text-micro text-ink-3">Local-level (palika) and ward boundaries are not loaded: a licensed source is needed.</p>
      </div>

      <div className="rounded-control border border-line bg-surface-2/50 p-3">
        <div className="flex flex-wrap items-center gap-2">
          {d.summary.highest ? <RiskBadge level={d.summary.highest} /> : <RiskBadge level="insufficient_data" />}
          {d.summary.drivers.length > 0 && <span className="text-small text-ink-2">driven by {d.summary.drivers.map((h) => HAZARD_LABEL[h] ?? h).join(" and ")}</span>}
          {hasDemo && <DemoBadge />}
        </div>
        <p className="mt-1.5 text-small text-ink-2">{d.summary.text}</p>
        <div className="mt-1 flex flex-wrap gap-x-3">
          <Timestamp label="Assessed" iso={d.assessments[0]?.assessedAt ?? null} />
          <span className="font-mono text-micro text-ink-3">{ESTIMATE_NOTICE}</span>
        </div>
      </div>

      <section aria-labelledby="pc-inputs">
        <h4 id="pc-inputs" className="text-small font-semibold text-ink">
          Data availability
        </h4>
        <ul className="mt-1 flex flex-col gap-1">
          {d.inputs.map((i) => (
            <li key={`${i.sourceId}-${i.indicator}`} className="text-micro text-ink-2">
              <span className="font-mono text-ink">{SOURCE_NAME[i.sourceId] ?? i.sourceId}</span> · {i.indicator} · <span className={i.status === "live" ? "" : "text-warning"}>{INPUT_STATUS[i.status]}</span>
              {i.records > 0 && <span className="text-ink-3"> ({i.records} values)</span>}
            </li>
          ))}
        </ul>
        <p className="mt-1 text-micro text-ink-3">One source per hazard is connected, so Sachet cannot cross-check sources or detect conflicting records yet.</p>
      </section>

      <section aria-labelledby="pc-incidents">
        <h4 id="pc-incidents" className="text-small font-semibold text-ink">
          Recorded incidents{periodLabel ? `, ${periodLabel}` : ""}
        </h4>
        {inc.status === "error" ? (
          <p className="text-micro text-danger">Incident count unavailable: {inc.error}</p>
        ) : !inc.data ? (
          <p className="text-micro text-ink-3">Counting…</p>
        ) : (
          <p className="text-small text-ink-2">
            {inc.data.total === 0
              ? "No records in Sachet's sources for this district in this period. That is not the same as no incidents."
              : `${inc.data.total} record${inc.data.total === 1 ? "" : "s"} in Sachet's sources (verified, historical and labelled demo reports).`}{" "}
            <Link className="text-accent underline-offset-2 hover:underline" href={`/incidents?area=${d.place.areaId}#timeline`}>
              Open the timeline
            </Link>
          </p>
        )}
      </section>

      <section aria-labelledby="pc-hazards">
        <h4 id="pc-hazards" className="text-small font-semibold text-ink">
          Each hazard on its own
        </h4>
        <ul className="mt-1 flex flex-col gap-2">
          {d.assessments.map((a) => (
            <HazardSection key={a.hazard} a={a} now={now} />
          ))}
        </ul>
      </section>
      {hasDemo && <DemoNote>At least one assessment above uses fictional DEMO records and describes no real conditions.</DemoNote>}
      <Link href={`/field?${"area" in query ? `area=${d.place.areaId}` : `lat=${d.place.point.lat.toFixed(3)}&lon=${d.place.point.lon.toFixed(3)}`}`} className="inline-flex items-center gap-1.5 text-small font-medium text-accent hover:underline">
        <Sprout className="size-4" aria-hidden="true" /> Open this place in Field Safety
      </Link>
    </div>
  );
}

const KINDS = new Set(["observed", "historical", "modelled", "forecast"]);

/** One hazard: badge and reason up front; the full "Why this level?" detail on demand. */
export function HazardSection({ a, now }: { a: HazardAssessment & { id?: string | null }; now: number }) {
  const expired = Date.parse(a.validUntil) < now;
  return (
    <li className="rounded-control border border-line">
      <details className="group">
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 px-3 py-2 [&::-webkit-details-marker]:hidden">
          <RiskBadge level={a.level} short />
          <span className="text-small font-medium text-ink">{HAZARD_LABEL[a.hazard] ?? a.hazard}</span>
          {a.isDemo && <DemoBadge />}
          {expired && <span className="rounded-badge border border-warning/40 px-1 font-mono text-micro text-warning">Assessment expired</span>}
          <span className="ml-auto inline-flex items-center gap-1 text-micro text-accent">
            Why this level?
            <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" aria-hidden="true" />
          </span>
        </summary>
        <div className="flex flex-col gap-2 border-t border-line px-3 py-2.5 text-small text-ink-2">
          <p className="text-ink">{a.reason}</p>
          <p className="text-micro text-ink-3">{RISK_LEVEL_META[a.level].meaning}</p>
          <div>
            <p className="font-mono text-micro text-ink-2">Rule</p>
            <p className="text-micro">
              {a.ruleSet} v{a.ruleVersion}: indicative, not validated.
            </p>
            <ul className="mt-0.5 list-disc pl-4 text-micro">
              {a.basis.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          </div>
          <div>
            <p className="font-mono text-micro text-ink-2">Evidence used</p>
            {a.factors.length ? (
              <ul className="mt-0.5 flex flex-col gap-1">
                {a.factors.map((f, i) => (
                  <li key={`${f.ref ?? f.label}-${i}`} className="text-micro">
                    <span className="text-ink">{f.label}</span>
                    {f.value !== null && f.value !== undefined && (
                      <span className="font-mono">
                        {" "}
                        · {typeof f.value === "number" ? Math.round(f.value * 100) / 100 : f.value} {f.unit ?? ""}
                      </span>
                    )}
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      {f.kind && KINDS.has(f.kind) && <KindBadge kind={f.kind as DisplayKind} compact />}
                      {f.time && <Timestamp label={f.kind === "forecast" ? "For" : f.kind === "historical" ? "Event" : "Valid"} iso={f.time} />}
                      {f.freshness && <span className="font-mono text-micro text-ink-3">{FRESHNESS_LABEL[f.freshness] ?? f.freshness}</span>}
                    </span>
                    {f.source && <span className="block font-mono text-micro text-ink-3">Source: {f.source}</span>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-micro">No evidence was available to this rule.</p>
            )}
          </div>
          {a.missing.length > 0 && (
            <div>
              <p className="font-mono text-micro text-ink-2">Missing</p>
              <ul className="list-disc pl-4 text-micro">
                {a.missing.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-micro">
            <span className="font-mono text-ink-2">Confidence</span> {a.confidence}: {a.confidenceReason}
          </p>
          {a.limitations.length > 0 && (
            <ul className="list-disc pl-4 text-micro text-ink-3">
              {a.limitations.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-x-3">
            <Timestamp label="Assessed" iso={a.assessedAt} />
            <Timestamp label={expired ? "Expired" : "Valid until (next refresh due)"} iso={a.validUntil} />
          </div>
          <p className="font-mono text-micro text-ink-3">{a.notice}</p>
        </div>
      </details>
    </li>
  );
}

export function PlaceCheckEmpty() {
  return (
    <EmptyState title="Choose a place" icon={Gauge} compact>
      Click a district on the map, search for a district or type coordinates such as 27.68, 84.43. Sachet covers all of Nepal.
    </EmptyState>
  );
}
