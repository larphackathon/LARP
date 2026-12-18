"use client";

import Link from "next/link";
import { Bell, Gauge, Radio, ScrollText } from "lucide-react";
import { HAZARD_LABEL, RISK_LEVEL_META } from "@/core/sachet";
import { useApi } from "@/lib/use-api";
import type { SummaryView } from "@/lib/sachet-types";
import { Panel } from "@/components/ui/panel";
import { PanelSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { DemoBadge, DemoNote } from "@/components/sachet/demo";
import { RiskBadge } from "@/components/sachet/risk-badge";
import { Timestamp } from "@/components/sachet/timestamp";
import { AlertItem, AssessmentItem, EvidenceItem, IncidentItem } from "@/modules/sachet/records";
import { GeographicSituation, SourceHealth } from "@/modules/sachet/dashboard-panels";

const LINK = "text-small font-medium text-accent hover:underline";

/** The Sachet dashboard. Everything on it comes from /api/sachet/summary, which reads the database. */
export function SachetDashboard() {
  const s = useApi<SummaryView>("/api/sachet/summary");

  if (s.status === "error")
    return (
      <ErrorState title="The dashboard could not load" onRetry={s.retry}>
        {s.error} The rest of the app still works; the database may be starting.
      </ErrorState>
    );
  if (!s.data)
    return (
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12" aria-busy="true">
        <PanelSkeleton className="xl:col-span-12" lines={2} />
        <PanelSkeleton className="xl:col-span-7" lines={5} />
        <PanelSkeleton className="xl:col-span-5" lines={5} />
      </div>
    );
  const d = s.data;

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      <section aria-labelledby="coverage-title" className="rounded-panel border border-line bg-surface xl:col-span-12">
        <h2 id="coverage-title" className="sr-only">Coverage</h2>
        <dl className="grid grid-cols-2 divide-line sm:grid-cols-4 sm:divide-x">
          <div className="px-4 py-3">
            <dt className="font-mono text-micro text-ink-3">Coverage</dt>
            <dd className="mt-0.5 text-h2 font-semibold text-ink">All of {d.coverage.country}</dd>
          </div>
          <div className="px-4 py-3">
            <dt className="font-mono text-micro text-ink-3">Areas loaded</dt>
            <dd className="mt-0.5 text-body text-ink">
              <span className="font-mono tabular">{d.coverage.provinces}</span> provinces · <span className="font-mono tabular">{d.coverage.districts}</span> districts
            </dd>
            <dd className="text-micro text-ink-3">{d.coverage.localLevels ? `${d.coverage.localLevels} local levels` : "Local levels: not loaded yet (need licensed boundaries)"}</dd>
          </div>
          <div className="px-4 py-3">
            <dt className="font-mono text-micro text-ink-3">Worked example</dt>
            <dd className="mt-0.5 text-body text-ink">{d.coverage.example?.name ?? "—"}</dd>
            <dd className="text-micro text-ink-3">An example, not a limit</dd>
          </div>
          <div className="px-4 py-3">
            <dt className="font-mono text-micro text-ink-3">Highest current level</dt>
            <dd className="mt-1">
              {d.assessments.highest ? (
                <span className="flex flex-wrap items-center gap-2">
                  <RiskBadge level={d.assessments.highest.level} short />
                  <span className="text-small text-ink-2">
                    driven by {HAZARD_LABEL[d.assessments.highest.hazardType] ?? d.assessments.highest.hazardType}
                    {d.assessments.highest.area ? `, ${d.assessments.highest.area}` : ""}
                  </span>
                  {d.assessments.highest.isDemo && <DemoBadge />}
                </span>
              ) : (
                <RiskBadge level="insufficient_data" />
              )}
            </dd>
            {!d.assessments.highest && <dd className="text-micro text-ink-3">{RISK_LEVEL_META.insufficient_data.meaning}</dd>}
          </div>
        </dl>
      </section>

      {d.demo.records > 0 && (
        <DemoNote className="xl:col-span-12">
          This prototype holds {d.demo.records} fictional records so the workflow can be shown. They are marked DEMO wherever they appear and never describe a real event,
          measurement or warning. Values fetched from real providers are shown separately, each with its kind, time and freshness.
        </DemoNote>
      )}

      <Panel
        id="hazards"
        title="Hazard assessments"
        description="Latest assessment per place and hazard from the rule-based engine, never averaged. Expired assessments are marked and do not count as current."
        className="xl:col-span-7"
      >
        {d.assessments.latest.length ? (
          <ul>{d.assessments.latest.map((a) => <AssessmentItem key={a.id} a={a} />)}</ul>
        ) : (
          <EmptyState title="No assessments yet" icon={Gauge}>
            No hazard has been assessed. That means no level is given, not that conditions are safe.
          </EmptyState>
        )}
      </Panel>

      <div className="flex min-w-0 flex-col gap-6 xl:col-span-5">
        <Panel id="observations" title="Observations and model values" description="What was measured or modelled for a past or present time. Never mixed with forecasts.">
          {d.evidence.filter((e) => e.kind !== "forecast").length ? (
            <ul>{d.evidence.filter((e) => e.kind !== "forecast").map((e) => <EvidenceItem key={e.id} e={e} />)}</ul>
          ) : (
            <EmptyState title="No observations or model values stored" icon={Radio} compact>
              A place check or an ingestion run stores them.
            </EmptyState>
          )}
        </Panel>
        <Panel id="forecasts" title="Forecasts" description="Model forecasts for future times, with their issue time. A forecast is not an observation.">
          {d.evidence.filter((e) => e.kind === "forecast").length ? (
            <ul>{d.evidence.filter((e) => e.kind === "forecast").map((e) => <EvidenceItem key={e.id} e={e} />)}</ul>
          ) : (
            <EmptyState title="No forecasts stored" icon={Radio} compact>
              A place check or an ingestion run stores them.
            </EmptyState>
          )}
        </Panel>
      </div>

      <GeographicSituation />
      <SourceHealth />

      <Panel
        id="incidents"
        title="Latest incidents"
        description={`${d.incidents.verified} verified · ${d.incidents.unverifiedDemo} unverified demo report${d.incidents.unverifiedDemo === 1 ? "" : "s"}${d.incidents.unverifiedHidden ? ` · ${d.incidents.unverifiedHidden} real reports awaiting review (not shown publicly)` : ""}`}
        className="xl:col-span-7"
        actions={
          <Link href="/incidents" className={LINK}>
            All incidents
          </Link>
        }
      >
        {d.incidents.latest.length ? (
          <ul>{d.incidents.latest.map((i) => <IncidentItem key={i.id} i={i} />)}</ul>
        ) : (
          <EmptyState title="No incidents in our sources" icon={ScrollText}>
            No records in our sources. That is not the same as no incidents.
          </EmptyState>
        )}
      </Panel>

      <Panel
        id="alerts"
        title="Alert centre"
        description={Object.entries(d.alerts.byState).map(([k, n]) => `${n} ${k.replace("_", " ")}`).join(" · ") || "No alerts"}
        className="xl:col-span-5"
        actions={
          <Link href="/alerts" className={LINK}>
            Open alert centre
          </Link>
        }
      >
        {d.alerts.latest.length ? (
          <div className="flex flex-col gap-3">{d.alerts.latest.map((a) => <AlertItem key={a.id} a={a} />)}</div>
        ) : (
          <EmptyState title="No alerts" icon={Bell} />
        )}
      </Panel>

      <p className="flex flex-wrap gap-x-3 xl:col-span-12">
        <Timestamp label="Generated" iso={d.generatedAt} />
        <span className="font-mono text-micro text-ink-3">
          {d.sources.total} sources registered ·{" "}
          <Link href="/about#sources" className="underline underline-offset-2 hover:text-accent">
            source status
          </Link>
        </span>
      </p>
    </div>
  );
}
