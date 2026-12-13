"use client";

import { useId, useState } from "react";
import { INDICATORS, getIndicator } from "@/core/indicators";
import { getSource } from "@/core/sources";
import { useWorkspace, describeRange } from "@/components/workspace/workspace-context";
import { ChartContainer } from "@/components/ui/chart-container";
import { Label, Select } from "@/components/ui/controls";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { Panel } from "@/components/ui/panel";
import { SourceAttribution } from "@/components/ui/source-attribution";

/** Regional comparison: one indicator across regions. Controls work; the data arrives in Phase 3. */
export function RegionalComparison() {
  const id = useId();
  const { range, setRange } = useWorkspace();
  const [code, setCode] = useState("temperature_2m");
  const ind = getIndicator(code)!;
  return (
    <Panel
      id="comparison"
      title={`${ind.name} across regions`}
      description="Compare one indicator between regions for the chosen period."
      className="xl:col-span-12"
      footer={<SourceAttribution sources={ind.sources} />}
    >
      <div className="mb-4 flex flex-col gap-4 md:flex-row md:items-end">
        <div className="md:w-72">
          <Label htmlFor={`${id}-ind`}>Indicator</Label>
          <Select id={`${id}-ind`} value={code} onChange={(e) => setCode(e.target.value)}>
            {INDICATORS.map((i) => (
              <option key={i.code} value={i.code}>
                {i.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <p className="mb-1 text-small font-medium text-ink-2">Period</p>
          <DateRangePicker value={range} onChange={setRange} />
        </div>
      </div>
      <ChartContainer
        state="empty"
        height={220}
        emptyTitle={`No regional values for ${ind.name.toLowerCase()} yet`}
        emptyBody={
          <>
            For {describeRange(range).toLowerCase()}, this chart will rank regions by {ind.name.toLowerCase()} (
            {ind.unitLabel}) from {ind.sources.map((s) => getSource(s)?.name).join(" and ")}. The region list waits on
            the project decision: Nepal first, or global from day one.
          </>
        }
      />
    </Panel>
  );
}
