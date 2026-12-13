"use client";

import { HAZARD_LABEL, RISK_LEVEL_META, type RiskLevel } from "@/core/sachet";
import { useApi } from "@/lib/use-api";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { RiskBadge } from "@/components/sachet/risk-badge";
import { Timestamp } from "@/components/sachet/timestamp";

/** The subset of GET /api/sachet/assess this view reads. The API itself is unchanged. */
interface AssessFactor {
  label: string;
  value: number | string | null;
  unit?: string;
  kind?: string;
  source?: string;
  time?: string;
}
interface AssessItem {
  hazard: string;
  level: RiskLevel;
  reason: string;
  explanation: string;
  factors: AssessFactor[];
  missing: string[];
  confidence: "low" | "medium" | "high";
  confidenceReason: string;
  limitations: string[];
  assessedAt: string;
  validUntil: string;
  isDemo: boolean;
}
interface AssessResponse {
  place: { areaName: string; pointKind: "area" | "point" };
  summary: { highest: RiskLevel | null; text: string };
  assessments: AssessItem[];
  inputs: { sourceId: string; indicator: string; status: "live" | "cached" | "unavailable" }[];
}

function factorValue(f: AssessFactor): string {
  if (f.value === null || f.value === undefined) return "unavailable";
  return `${f.value}${f.unit ? ` ${f.unit}` : ""}`;
}

/**
 * Per-hazard breakdown for one district: level, why, the evidence behind it and what was missing.
 * Hazards are never averaged, and insufficient data is never shown as low.
 */
export function AreaAssessment({ areaId }: { areaId: string }) {
  const r = useApi<AssessResponse>(`/api/sachet/assess?area=${encodeURIComponent(areaId)}`);

  if (r.status === "error")
    return (
      <ErrorState title="Assessment unavailable" onRetry={r.retry} compact>
        {r.error} No level is shown, which is not the same as low concern.
      </ErrorState>
    );
  if (!r.data || r.status === "loading")
    return (
      <div className="flex flex-col gap-2" aria-busy="true" aria-label="Assessing this district">
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );

  const d = r.data;
  const unavailable = d.inputs.filter((i) => i.status === "unavailable");

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-control border border-line bg-surface-2 p-3">
        <p className="font-mono text-micro text-ink-3">Overall picture</p>
        <div className="mt-1">{d.summary.highest ? <RiskBadge level={d.summary.highest} /> : <RiskBadge level="insufficient_data" />}</div>
        <p className="mt-1.5 text-small text-ink-2">{d.summary.text}</p>
      </div>

      {d.assessments.length === 0 ? (
        <EmptyState title="Assessment not done" compact>
          No hazard rule ran for this district.
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Hazards in this district">
          {d.assessments.map((a) => (
            <li key={a.hazard} className="rounded-control border border-line p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-body font-semibold text-ink">{HAZARD_LABEL[a.hazard as keyof typeof HAZARD_LABEL] ?? a.hazard}</h3>
                <RiskBadge level={a.level} short />
              </div>
              <p className="mt-1 text-small text-ink-2">{a.reason}</p>
              {a.level === "insufficient_data" && <p className="mt-1 text-micro text-ink-3">{RISK_LEVEL_META.insufficient_data.meaning}</p>}
              <details className="mt-2 group">
                <summary className="cursor-pointer text-small font-medium text-accent hover:underline focus-visible:outline-2">Why this level?</summary>
                <div className="mt-2 flex flex-col gap-2 text-small">
                  {a.factors.length > 0 && (
                    <div>
                      <p className="font-mono text-micro text-ink-3">Evidence</p>
                      <ul className="mt-1 list-disc pl-5 text-ink-2">
                        {a.factors.map((f, i) => (
                          <li key={i}>
                            {f.label}: <span className="font-mono tabular">{factorValue(f)}</span>
                            {(f.kind || f.source) && (
                              <span className="text-micro text-ink-3">
                                {" "}
                                ({[f.kind, f.source && `Source: ${f.source}`].filter(Boolean).join(" · ")})
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {a.missing.length > 0 && (
                    <div>
                      <p className="font-mono text-micro text-ink-3">Missing inputs</p>
                      <ul className="mt-1 list-disc pl-5 text-ink-2">
                        {a.missing.map((m) => (
                          <li key={m}>{m}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <p className="text-ink-2">
                    <span className="font-mono text-micro text-ink-3">Confidence </span>
                    {a.confidence}. {a.confidenceReason}
                  </p>
                  {a.limitations.map((l) => (
                    <p key={l} className="text-micro text-ink-3">{l}</p>
                  ))}
                </div>
              </details>
              <p className="mt-2 flex flex-wrap gap-x-3">
                <Timestamp label="Assessed" iso={a.assessedAt} />
                <Timestamp label="Valid until" iso={a.validUntil} />
                {a.isDemo && <span className="font-mono text-micro font-semibold text-ink">DEMO</span>}
              </p>
            </li>
          ))}
        </ul>
      )}

      {unavailable.length > 0 && (
        <p className="text-micro text-ink-3">
          Unavailable inputs: {unavailable.map((u) => `${u.indicator} (${u.sourceId})`).join(", ")}.
        </p>
      )}
      <p className="text-micro text-ink-3">Assessments cover the whole district, not a specific field or village. Levels are rule-based and never a probability.</p>
    </div>
  );
}
