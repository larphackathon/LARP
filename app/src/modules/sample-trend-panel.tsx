"use client";

import { ChartGrammarLegend, SampleTrendChart } from "@/components/charts/sample-trend-chart";
import { ChartContainer } from "@/components/ui/chart-container";
import { Panel } from "@/components/ui/panel";
import { SourceAttribution } from "@/components/ui/source-attribution";

/** Climate trends slot. Shows the chart grammar on sample data until real series exist. */
export function SampleTrendPanel({ height = 260 }: { height?: number }) {
  return (
    <Panel
      id="trends"
      className="xl:col-span-8"
      sample
      title="Forecasts will look different from measurements"
      description="Layout preview with unitless sample values. No place, no indicator, no real measurement."
      footer={<SourceAttribution note="sample series generated in the app (lib/sample-data.ts)" />}
    >
      <div className="mb-2">
        <ChartGrammarLegend />
      </div>
      <ChartContainer
        state="ready"
        height={height}
        summary="Sample chart: a solid line for the past, then a dashed forecast line with a widening range band after the issue time."
      >
        <SampleTrendChart height={height} />
      </ChartContainer>
    </Panel>
  );
}
