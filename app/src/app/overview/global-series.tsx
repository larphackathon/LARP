"use client";

import { getIndicator } from "@/core/indicators";
import { getSource } from "@/core/sources";
import { TimeSeriesChart } from "@/components/charts/time-series-chart";
import { ChartContainer } from "@/components/ui/chart-container";
import { Panel } from "@/components/ui/panel";
import { useApi } from "@/lib/use-api";
import type { ObservationsResponse } from "@/lib/api-types";
import { formatTime } from "@/lib/format";

/** A whole global series from one source: GISTEMP annual anomalies or Mauna Loa monthly CO₂. */
export function GlobalSeries({ indicator, aggregate, title, description }: { indicator: string; aggregate: "none" | "annual"; title: string; description: string }) {
  const ind = getIndicator(indicator)!;
  const { status, data, error, retry } = useApi<ObservationsResponse>(`/api/observations?indicator=${indicator}&mode=series&aggregate=${aggregate}`);
  const records = status === "ready" && data.status === "ok" ? data.records.filter((r) => r.value !== null || r.temporalResolution !== "P1Y") : [];
  const src = getSource(ind.sources[0])!;
  const state = status === "error" ? "error" : status !== "ready" ? "loading" : records.length ? "ready" : "empty";
  return (
    <Panel
      id={`series-${indicator}`}
      title={title}
      description={description}
      className="xl:col-span-6"
      footer={
        <p className="flex flex-wrap gap-x-3 font-mono text-micro text-ink-3">
          <span>
            <span className="text-ink-2">Source</span>{" "}
            <a href={src.attributionUrl} target="_blank" rel="noreferrer" className="underline decoration-line-strong underline-offset-2 hover:text-accent">
              {src.attribution}
            </a>
          </span>
          {records.length > 0 && (
            <span>
              <span className="text-ink-2">Retrieved</span> {formatTime(records[0].time.retrievedAt)}
            </span>
          )}
        </p>
      }
    >
      <ChartContainer state={state} height={220} onRetry={retry} errorBody={error} emptyBody={data?.unavailableReason} summary={`${ind.name}, ${records.length} values from ${src.name}.`}>
        <TimeSeriesChart records={records} unitLabel={ind.unitLabel} height={220} />
      </ChartContainer>
    </Panel>
  );
}
