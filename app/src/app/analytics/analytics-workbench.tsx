"use client";

import { useId, useState } from "react";
import { INDICATORS, getIndicator } from "@/core/indicators";
import { useWorkspace, describeRange } from "@/components/workspace/workspace-context";
import { ChartContainer } from "@/components/ui/chart-container";
import { Label, Select } from "@/components/ui/controls";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { Panel } from "@/components/ui/panel";
import { SourceAttribution } from "@/components/ui/source-attribution";

type Compare = "none" | "baseline" | "place";
const COMPARE_LABEL: Record<Compare, string> = {
  none: "No comparison",
  baseline: "Against the 1991–2020 baseline",
  place: "Against a second place",
};

/** Time-series workbench: indicator, period and comparison controls feeding one chart. */
export function AnalyticsWorkbench() {
  const id = useId();
  const { range, setRange, location } = useWorkspace();
  const [code, setCode] = useState("temperature_2m");
  const [compare, setCompare] = useState<Compare>("none");
  const ind = getIndicator(code)!;

  return (
    <Panel
      id="workbench"
      title={`${ind.name}${location ? ` in ${location.name}` : ""}`}
      description={`${describeRange(range)} · ${COMPARE_LABEL[compare]}`}
      className="xl:col-span-12"
      footer={<SourceAttribution sources={ind.sources} />}
    >
      <div className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-[18rem_16rem_minmax(0,1fr)] xl:items-end">
        <div>
          <Label htmlFor={`${id}-ind`}>Indicator</Label>
          <Select id={`${id}-ind`} value={code} onChange={(e) => setCode(e.target.value)}>
            {INDICATORS.map((i) => (
              <option key={i.code} value={i.code}>
                {i.name} ({i.unitLabel})
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor={`${id}-cmp`}>Compare</Label>
          <Select id={`${id}-cmp`} value={compare} onChange={(e) => setCompare(e.target.value as Compare)}>
            {(Object.keys(COMPARE_LABEL) as Compare[]).map((c) => (
              <option key={c} value={c}>
                {COMPARE_LABEL[c]}
              </option>
            ))}
          </Select>
        </div>
        <div className="md:col-span-2 xl:col-span-1">
          <p className="mb-1 text-small font-medium text-ink-2">Period</p>
          <DateRangePicker value={range} onChange={setRange} />
        </div>
      </div>
      <ChartContainer
        state="empty"
        height={240}
        emptyTitle={location ? "No series connected for this selection" : "Choose a place to analyse"}
        emptyBody={
          location ? (
            <>
              The {ind.name.toLowerCase()} series for {location.name} will load here from the Phase 2 adapters, labelled{" "}
              {ind.kinds.join(" or ")}.
            </>
          ) : (
            <>Set a place with &ldquo;Choose a place&rdquo; on the dashboard or the geographic page. Analysis runs for one place at a time.</>
          )
        }
      />
    </Panel>
  );
}
