import Link from "next/link";
import { MapPin } from "lucide-react";
import { ALERT_STATE_LABEL, ESTIMATE_NOTICE, HAZARD_LABEL, REPORT_CATEGORY_LABEL, RISK_LEVEL_META, TIER_LABEL } from "@/core/sachet";
import { KindBadge } from "@/components/ui/kind-badge";
import { DemoBadge, AlertDemoNotice } from "@/components/sachet/demo";
import { RiskBadge } from "@/components/sachet/risk-badge";
import { StatusIndicator, VerificationBadge } from "@/components/sachet/status";
import { Timestamp } from "@/components/sachet/timestamp";
import { formatValue } from "@/lib/format";
import type { AlertView, AssessmentView, EvidenceView, IncidentView, SourceView } from "@/lib/sachet-types";
import type { DisplayKind } from "@/core/data-kinds";

/** Presentational pieces shared by the Sachet pages. Every one shows source, time and DEMO status. */

export function IncidentItem({ i }: { i: IncidentView }) {
  return (
    <li className="border-b border-line py-3 last:border-b-0">
      <div className="flex flex-wrap items-center gap-2">
        <VerificationBadge status={i.verificationStatus} />
        <span className="font-mono text-micro text-ink-2">{REPORT_CATEGORY_LABEL[i.type] ?? i.type}</span>
        {i.isDemo && <DemoBadge />}
      </div>
      <p className="mt-1.5 text-body font-medium text-ink">{i.title}</p>
      <p className="mt-0.5 max-w-[75ch] text-small text-ink-2">{i.description}</p>
      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5">
        <Timestamp label="Occurred" iso={i.occurredAt} />
        <Timestamp label="Reported" iso={i.reportedAt} />
        {i.area && (
          <span className="inline-flex items-center gap-1 font-mono text-micro text-ink-3">
            <MapPin className="size-3" aria-hidden="true" />
            {i.area.name}
            {i.location.lat !== null && i.location.lon !== null && (
              <span title="Rounded to about 100 m for public view">
                {" "}
                · {i.location.lat.toFixed(3)}, {i.location.lon.toFixed(3)} (±{i.location.precisionM ?? "?"} m)
              </span>
            )}
          </span>
        )}
      </div>
      <p className="mt-1 font-mono text-micro text-ink-3">
        <span className="text-ink-2">Source</span> {i.source.name}
        {i.verification && (
          <>
            {" · "}
            <span className="text-ink-2">Verified by</span> {i.verification.verifier}
          </>
        )}
      </p>
    </li>
  );
}

export function AlertItem({ a }: { a: AlertView }) {
  return (
    <article className="rounded-control border border-line bg-surface-2/50 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-badge border border-line bg-surface px-1.5 py-0.5 text-micro font-medium text-ink">{TIER_LABEL[a.tier] ?? a.tier}</span>
        <span className="font-mono text-micro text-ink-2">State: {ALERT_STATE_LABEL[a.state] ?? a.state}</span>
        <DemoBadge />
      </div>
      <h3 className="mt-1.5 text-body font-semibold text-ink">{a.title}</h3>
      <p className="mt-0.5 max-w-[75ch] text-small text-ink-2">{a.message}</p>
      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5">
        <span className="font-mono text-micro text-ink-3">
          <span className="text-ink-2">Hazard</span> {HAZARD_LABEL[a.hazardType] ?? a.hazardType}
        </span>
        <span className="font-mono text-micro text-ink-3">
          <span className="text-ink-2">Targets</span> {a.targets.map((t) => t.name).join(", ") || "none"}
        </span>
        <span className="font-mono text-micro text-ink-3">
          <span className="text-ink-2">Author</span> {a.author}
        </span>
        <Timestamp label="Expires" iso={a.expiresAt} />
      </div>
      <AlertDemoNotice className="mt-2" />
    </article>
  );
}

export function EvidenceItem({ e }: { e: EvidenceView }) {
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line py-2.5 last:border-b-0">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-body text-ink">{e.record.indicator.name}</span>
          <KindBadge kind={e.kind as DisplayKind} compact />
          {e.isDemo && <DemoBadge />}
          {e.stale && (
            <span className="rounded-badge border border-warning/40 px-1 font-mono text-micro text-warning" title="Older than the source's update cycle allows">
              Stale
            </span>
          )}
        </div>
        <p className="mt-0.5 font-mono text-micro text-ink-3">
          <span className="text-ink-2">Source</span> {e.record.source.attribution}
        </p>
        <div className="flex flex-wrap gap-x-3">
          <Timestamp label={e.kind === "forecast" ? "Valid from" : "Valid"} iso={e.validFrom} />
          {e.issuedAt && <Timestamp label="Issued" iso={e.issuedAt} />}
          <Timestamp label="Retrieved" iso={e.retrievedAt} />
        </div>
      </div>
      <p className="font-mono text-value tabular text-ink">
        {formatValue(e.value)} <span className="text-small text-ink-2">{e.unit}</span>
      </p>
    </li>
  );
}

export function AssessmentItem({ a }: { a: AssessmentView }) {
  return (
    <li className="border-b border-line py-3 last:border-b-0">
      <div className="flex flex-wrap items-center gap-2">
        <RiskBadge level={a.level} />
        <span className="text-body font-medium text-ink">{HAZARD_LABEL[a.hazardType] ?? a.hazardType}</span>
        {a.area && <span className="font-mono text-micro text-ink-3">{a.area.name}</span>}
        {a.isDemo && <DemoBadge />}
        {a.expired && <span className="rounded-badge border border-warning/40 px-1 font-mono text-micro text-warning">Expired</span>}
      </div>
      <p className="mt-1 text-small text-ink-2">{RISK_LEVEL_META[a.level].meaning}</p>
      {/* The full explanation repeats the fields below in one paragraph; folded so the list stays scannable */}
      <details className="group mt-1 max-w-[75ch]">
        <summary className="cursor-pointer text-small text-accent underline-offset-2 hover:underline">Why this level?</summary>
        <p className="mt-1 text-small text-ink-2">{a.explanation}</p>
      </details>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 font-mono text-micro text-ink-3">
        <span>
          <span className="text-ink-2">Confidence</span> {a.confidence}: {a.confidenceReason}
        </span>
      </div>
      {a.missingInputs.length > 0 && (
        <p className="mt-1 font-mono text-micro text-ink-3">
          <span className="text-ink-2">Missing</span> {a.missingInputs.join("; ")}
        </p>
      )}
      <div className="mt-1 flex flex-wrap gap-x-4">
        <Timestamp label="Assessed" iso={a.assessedAt} />
        <Timestamp label="Valid until" iso={a.validUntil} />
        <span className="font-mono text-micro text-ink-3">
          Rules {a.ruleSet} v{a.ruleVersion} · {ESTIMATE_NOTICE}
        </span>
      </div>
    </li>
  );
}

const CONNECTION_LABEL: Record<string, string> = { live: "Live adapter", curated: "Curated file", placeholder: "Not connected", demo: "Demo records" };

export function SourcesTable({ sources }: { sources: SourceView[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[40rem] text-left text-small">
        <caption className="sr-only">Data sources, their connection and feed state</caption>
        <thead className="border-b border-line font-mono text-micro text-ink-3">
          <tr>
            <th scope="col" className="py-2 pr-3 font-normal">Source</th>
            <th scope="col" className="py-2 pr-3 font-normal">Connection</th>
            <th scope="col" className="py-2 pr-3 font-normal">Feed</th>
            <th scope="col" className="py-2 pr-3 font-normal">Licence</th>
          </tr>
        </thead>
        <tbody>
          {sources.map((s) => (
            <tr key={s.id} className="border-b border-line align-top last:border-b-0">
              <td className="py-2 pr-3">
                {s.sourceUrl ? (
                  <Link href={s.sourceUrl} className="font-medium text-ink underline decoration-line-strong underline-offset-2 hover:text-accent" rel="noreferrer" target="_blank">
                    {s.name}
                  </Link>
                ) : (
                  <span className="font-medium text-ink">{s.name}</span>
                )}
                <p className="text-micro text-ink-3">{s.description}</p>
              </td>
              <td className="py-2 pr-3 whitespace-nowrap text-ink-2">{CONNECTION_LABEL[s.connection] ?? s.connection}</td>
              <td className="py-2 pr-3">
                <StatusIndicator state={s.feed.state} title={s.feed.explanation} />
                <p className="text-micro text-ink-3">{s.feed.explanation}</p>
              </td>
              <td className="py-2 pr-3 text-micro text-ink-2">{s.licence}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
