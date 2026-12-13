import type { IndicatorDefinition } from "@/core/indicators";
import type { ProvenanceRecord } from "@/core/provenance";
import { getSource } from "@/core/sources";
import { cn } from "@/lib/cn";
import { KindBadge } from "./kind-badge";
import { InfoTip } from "./info-tip";

export interface MetricCardProps {
  indicator: IndicatorDefinition;
  /** null renders the unavailable state. A value can only be shown with its record. */
  record: ProvenanceRecord | null;
  /** Why there is no record, written for the person reading it */
  unavailableReason?: string;
  className?: string;
}

/**
 * One indicator at one place and time. Renders as a cell, so a row of metrics shares one
 * panel border instead of becoming a row of identical floating cards.
 */
export function MetricCard({ indicator, record, unavailableReason, className }: MetricCardProps) {
  const hasValue = record !== null && record.value !== null;
  const sourceNames = (record ? [record.source.providerId] : indicator.sources)
    .map((id) => getSource(id)?.name ?? id)
    .join(", ");

  return (
    <div className={cn("flex min-w-0 flex-col gap-2 p-4", className)}>
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-small font-medium text-ink-2">{indicator.name}</h3>
        <InfoTip label={`About ${indicator.name}`}>{indicator.explanation}</InfoTip>
      </div>
      <p className="flex items-baseline gap-1.5">
        {hasValue ? (
          <>
            <span className="tabular font-mono text-value font-medium text-ink">{record.value}</span>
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
        <KindBadge kind={hasValue ? record.kind : "unavailable"} />
      </div>
      <p className="font-mono text-micro text-ink-3">
        {hasValue ? (
          <>
            {sourceNames} · valid {record.time.validFrom.replace("T", " ").slice(0, 16)} UTC
            {record.quality.stale && <span className="ml-1 font-medium text-warning">· stale</span>}
          </>
        ) : (
          <>
            {unavailableReason ?? "No data."} Expected from {sourceNames}.
          </>
        )}
      </p>
    </div>
  );
}

/** Lays out MetricCards inside one bordered strip with hairline dividers. */
export function MetricStrip({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("grid grid-cols-1 gap-px rounded-panel border border-line bg-line sm:grid-cols-2 xl:grid-cols-4 [&>*]:bg-surface", className)}>
      {children}
    </div>
  );
}
