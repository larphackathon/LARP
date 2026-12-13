"use client";

import { MapPin } from "lucide-react";
import { getIndicator } from "@/core/indicators";
import { getSource } from "@/core/sources";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { MetricCard, MetricStrip } from "@/components/ui/metric-card";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { CONDITION_INDICATORS, HEADLINE_INDICATORS } from "@/config/dashboard";
import { useApi } from "@/lib/use-api";
import type { ConditionsResponse, IndicatorResult } from "@/lib/api-types";
import { countKinds, useLedgerReport } from "./evidence-ledger";

const AIR = CONDITION_INDICATORS.filter((c) => ["pm25", "pm10", "no2", "o3"].includes(c));
const MORE = CONDITION_INDICATORS.filter((c) => !(HEADLINE_INDICATORS as readonly string[]).includes(c) && !AIR.includes(c));

function Card({ code, result, loading, tz }: { code: string; result?: IndicatorResult; loading: boolean; tz?: string }) {
  const ind = getIndicator(code)!;
  const record = result?.records.at(-1) ?? null;
  const sub = result?.substitution;
  return (
    <MetricCard
      indicator={ind}
      record={record}
      loading={loading && !result}
      timeZone={tz}
      unavailableReason={result?.unavailableReason}
      substitutionNote={sub ? `${getSource(sub.used)?.name} instead of ${getSource(sub.preferred)?.name} (${sub.reason})` : undefined}
    />
  );
}

/** Current conditions at the selected place: real values from /api/conditions, each with its record. */
export function LiveConditions() {
  const { location } = useWorkspace();
  const url = location ? `/api/conditions?lat=${location.lat}&lon=${location.lon}` : null;
  const { status, data, error, retry } = useApi<ConditionsResponse>(url);
  const byCode = new Map(status === "ready" ? data.results.map((r) => [r.indicator, r]) : []);
  const shown = status === "ready" ? CONDITION_INDICATORS.map((c) => byCode.get(c)?.records.at(-1) ?? null) : [];
  useLedgerReport("conditions", countKinds(shown));
  const loading = status === "loading";

  if (!location) {
    return (
      <EmptyState title="Choose a place to load current conditions" icon={MapPin}>
        Use <span className="font-medium">Choose a place</span> above. Values come from Open-Meteo (model) and, for air quality, OpenAQ stations when
        connected or the CAMS model otherwise, each labelled with its kind, valid time and source.
      </EmptyState>
    );
  }
  if (status === "error") {
    return (
      <ErrorState title="Current conditions did not load" onRetry={retry}>
        {error}
      </ErrorState>
    );
  }
  return (
    <div className="space-y-4">
      <MetricStrip>
        {HEADLINE_INDICATORS.map((c) => (
          <Card key={c} code={c} result={byCode.get(c)} loading={loading} tz={location.timezone} />
        ))}
      </MetricStrip>
      <details className="group rounded-panel border border-line bg-surface">
        <summary className="cursor-pointer px-4 py-2.5 text-small font-medium text-ink">More conditions and air quality ({MORE.length + AIR.length - 1} values)</summary>
        <MetricStrip className="rounded-none border-x-0 border-b-0">
          {[...MORE, ...AIR.filter((c) => c !== "pm25")].map((c) => (
            <Card key={c} code={c} result={byCode.get(c)} loading={loading} tz={location.timezone} />
          ))}
        </MetricStrip>
      </details>
    </div>
  );
}
