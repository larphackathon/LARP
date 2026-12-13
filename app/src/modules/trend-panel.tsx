"use client";

import { useId, useState } from "react";
import { getIndicator } from "@/core/indicators";
import { getSource } from "@/core/sources";
import { useWorkspace, describeRange, rangeFor, type DateRange } from "@/components/workspace/workspace-context";
import { SeriesLegend, TimeSeriesChart } from "@/components/charts/time-series-chart";
import { ChartContainer } from "@/components/ui/chart-container";
import { Label, Select } from "@/components/ui/controls";
import { Panel } from "@/components/ui/panel";
import { useApi } from "@/lib/use-api";
import type { ObservationsResponse } from "@/lib/api-types";
import { formatTime } from "@/lib/format";
import { countKinds, useLedgerReport } from "./evidence-ledger";

const TREND_INDICATORS = ["temperature_2m", "precipitation_sum"] as const;

function ymd(d: Date) {
  return d.toISOString().slice(0, 10);
}

/** Turns the workspace range into dates and an aggregation for a daily point series. */
export function rangeToQuery(r: DateRange, now = new Date()): { from: string; to: string; aggregate: "none" | "monthly"; note?: string } {
  const q = rangeFor(r, "point", now);
  const days = (Date.parse(q.to!) - Date.parse(q.from!)) / 864e5;
  return { from: q.from!, to: q.to!, aggregate: days > 120 ? "monthly" : "none", note: q.note };
}

/** Climate trend for the selected place and range: real reanalysis records, one source per chart. */
export function TrendPanel({ height = 260 }: { height?: number }) {
  const id = useId();
  const { location, range } = useWorkspace();
  const [code, setCode] = useState<(typeof TREND_INDICATORS)[number]>("temperature_2m");
  const ind = getIndicator(code)!;
  const q = rangeToQuery(range);
  const url =
    location
      ? `/api/observations?indicator=${code}&mode=series&lat=${location.lat}&lon=${location.lon}&from=${q.from}&to=${q.to}&aggregate=${q.aggregate}`
      : null;
  const { status, data, error, retry } = useApi<ObservationsResponse>(url);
  const records = status === "ready" && data.status === "ok" ? data.records : [];
  useLedgerReport("trend", status === "ready" ? countKinds(records) : {});
  const src = data?.sourceId ? getSource(data.sourceId) : undefined;
  const nulls = records.filter((r) => r.value === null).length;
  const what = q.aggregate === "monthly" ? (code === "precipitation_sum" ? "monthly totals" : "monthly means") : code === "precipitation_sum" ? "daily totals" : "daily means";

  const chartState = !location ? "empty" : status === "loading" || status === "idle" ? "loading" : status === "error" ? "error" : data?.status === "ok" ? "ready" : "empty";
  const title = location ? `${ind.name} at ${location.name.split(",")[0]}, ${describeRange(range).toLowerCase()}` : "Climate trend for the selected place";

  return (
    <Panel
      id="trends"
      className="xl:col-span-8"
      title={title}
      description={`${what[0].toUpperCase()}${what.slice(1)} from reanalysis (model reconstruction of past weather), not station measurements.`}
      actions={
        <div className="w-48">
          <Label htmlFor={`${id}-ind`} className="sr-only">
            Indicator
          </Label>
          <Select id={`${id}-ind`} value={code} onChange={(e) => setCode(e.target.value as typeof code)}>
            {TREND_INDICATORS.map((c) => (
              <option key={c} value={c}>
                {getIndicator(c)!.name}
              </option>
            ))}
          </Select>
        </div>
      }
      footer={
        <p className="flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-micro text-ink-3">
          <span>
            <span className="text-ink-2">Source</span>{" "}
            {src ? (
              <a href={src.attributionUrl} target="_blank" rel="noreferrer" className="underline decoration-line-strong underline-offset-2 hover:text-accent">
                {src.attribution}
              </a>
            ) : (
              "none"
            )}
          </span>
          {records.length > 0 && (
            <span>
              <span className="text-ink-2">Valid</span> {records[0].time.validFrom.slice(0, 10)} to {records.at(-1)!.time.validFrom.slice(0, 10)} (UTC)
            </span>
          )}
          <span>
            <span className="text-ink-2">Retrieved</span> {records[0] ? formatTime(records[0].time.retrievedAt, location?.timezone) : "not fetched"}
          </span>
        </p>
      }
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <SeriesLegend forecast={false} />
        {data?.substitution && (
          <p className="font-mono text-micro text-ink-2">
            Substitute source: {getSource(data.substitution.used)?.name} instead of {getSource(data.substitution.preferred)?.name}. {data.substitution.note}
          </p>
        )}
        {q.note && <p className="font-mono text-micro text-ink-2">{q.note}</p>}
        {nulls > 0 && <p className="font-mono text-micro text-ink-3">{nulls} period{nulls > 1 ? "s" : ""} with no value (gaps, not zero)</p>}
      </div>
      <ChartContainer
        state={chartState}
        height={height}
        onRetry={retry}
        errorBody={error}
        emptyTitle={!location ? "Choose a place to see its trend" : "No values for this selection"}
        emptyBody={
          !location
            ? "The chart loads daily reanalysis values for the place and period you choose."
            : data?.unavailableReason
        }
        summary={`${ind.name}, ${what}, ${records.length} values from ${src?.name ?? "no source"}.`}
      >
        <TimeSeriesChart records={records} unitLabel={ind.unitLabel} height={height} />
      </ChartContainer>
    </Panel>
  );
}
