import type { IndicatorDefinition } from "@/core/indicators";
import type { ProvenanceRecord } from "@/core/provenance";
import { getSource } from "@/core/sources";
import { worstStatus } from "@/core/validation";
import { cn } from "@/lib/cn";
import { formatValidTime, formatValue } from "@/lib/format";
import { KindBadge } from "./kind-badge";
import { InfoTip } from "./info-tip";

export interface MetricCardProps {
  indicator: IndicatorDefinition;
  /** null renders the unavailable state. A value can only be shown with its record. */
  record: ProvenanceRecord | null;
  /** Why there is no record, written for the person reading it */
  unavailableReason?: string;
  /** Shown when a fallback source answered instead of the preferred one */
  substitutionNote?: string;
  /** IANA zone of the selected place, for display */
  timeZone?: string;
  loading?: boolean;
  className?: string;
}

/**
 * One indicator at one place and time. Renders as a cell, so a row of metrics shares one
 * panel border instead of becoming a row of identical floating cards. Always shows kind,
 * valid time, source attribution and freshness next to the value.
 */
export function MetricCard({ indicator, record, unavailableReason, substitutionNote, timeZone, loading, className }: MetricCardProps) {
  const hasValue = record !== null && record.value !== null;
  const source = record ? getSource(record.source.providerId) : undefined;
  const expected = indicator.sources.map((id) => getSource(id)?.name ?? id).join(" or ");
  const check = record ? worstStatus(record.quality.validation) : "pass";

  return (
    <div className={cn("flex min-w-0 flex-col gap-2 p-4", className)} aria-busy={loading || undefined}>
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-small font-medium text-ink-2">{indicator.name}</h3>
        <InfoTip label={`About ${indicator.name}`}>{indicator.explanation}</InfoTip>
      </div>
      <p className="flex items-baseline gap-1.5">
        {loading ? (
          <span className="h-7 w-20 animate-pulse rounded-control bg-surface-2" role="status" aria-label="Loading value" />
        ) : hasValue ? (
          <>
            <span className="tabular font-mono text-value font-medium text-ink">{formatValue(record.value)}</span>
            <span className="font-mono text-small text-ink-2">{indicator.unitLabel}</span>
          </>
        ) : (
          <>
            <span className="font-mono text-value font-medium text-ink-3" aria-hidden="true">
              —
            </span>
            <span className="sr-only">No value.</span>
            <span className="font-mono text-small text-ink-3">{indicator.unitLabel}</span>
          </>
        )}
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        {!loading && <KindBadge kind={hasValue ? record.kind : "unavailable"} />}
        {hasValue && record.quality.stale && (
          <span className="rounded-badge border border-warning/40 bg-warning-soft px-1.5 py-0.5 font-mono text-micro font-medium text-warning">Stale</span>
        )}
        {hasValue && check !== "pass" && (
          <span className="rounded-badge border border-line px-1.5 py-0.5 font-mono text-micro text-ink-2" title={record.quality.validation.filter((v) => v.status !== "pass").map((v) => v.detail).join(" ")}>
            Check: {check === "fail" ? "failed" : "warning"}
          </span>
        )}
      </div>
      {loading ? null : hasValue ? (
        <div className="space-y-0.5 font-mono text-micro text-ink-3">
          <p>Valid {formatValidTime(record, timeZone)}</p>
          <p>
            {source ? (
              <a href={source.attributionUrl} className="underline decoration-line-strong underline-offset-2 hover:text-accent" target="_blank" rel="noreferrer">
                {source.attribution}
              </a>
            ) : (
              record.source.attribution
            )}
          </p>
          {record.location.spatialResolution && <p>Resolution: {record.location.spatialResolution}</p>}
          {substitutionNote && <p className="text-ink-2">Substitute source: {substitutionNote}</p>}
        </div>
      ) : (
        <p className="font-mono text-micro text-ink-3">
          {withStop(unavailableReason ?? "No data")} {record === null && `Expected from ${expected}.`}
        </p>
      )}
    </div>
  );
}

function withStop(s: string) {
  return /[.!?]$/.test(s.trim()) ? s : `${s}.`;
}

/** Lays out MetricCards inside one bordered strip with hairline dividers. */
export function MetricStrip({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("grid grid-cols-1 gap-px rounded-panel border border-line bg-line sm:grid-cols-2 xl:grid-cols-4 [&>*]:bg-surface", className)}>
      {children}
    </div>
  );
}
