"use client";

import { useState } from "react";
import { getIndicator } from "@/core/indicators";
import { KIND_ORDER } from "@/core/data-kinds";
import { Button } from "@/components/ui/button";
import { ChartContainer, type LoadState } from "@/components/ui/chart-container";
import { FilterChips, Label, SearchInput, Select, TextInput } from "@/components/ui/controls";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { Dialog } from "@/components/ui/dialog";
import { InfoTip } from "@/components/ui/info-tip";
import { KindBadge, SampleBadge } from "@/components/ui/kind-badge";
import { MetricCard, MetricStrip } from "@/components/ui/metric-card";
import { Panel } from "@/components/ui/panel";
import { PanelSkeleton } from "@/components/ui/skeleton";
import { SourceAttribution } from "@/components/ui/source-attribution";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import type { DateRange } from "@/components/workspace/workspace-context";

const SWATCHES = [
  ["bg", "Mist", "Workspace background"],
  ["surface", "Surface", "Panels"],
  ["surface-2", "Inset", "Inputs, table heads"],
  ["line", "Line", "Hairline borders"],
  ["ink", "Ink", "Primary text"],
  ["ink-2", "Ink 2", "Secondary text"],
  ["accent", "Fjord", "Interactive, focus, active"],
  ["accent-soft", "Fjord soft", "Selected backgrounds"],
  ["warning", "Amber", "Sample data, stale values"],
  ["danger", "Signal red", "Errors only"],
] as const;

const SERIES = [
  ["series-observed", "Series: observed"],
  ["series-forecast", "Series: forecast"],
  ["data-heat", "Data: heat"],
  ["data-cold", "Data: cold, wet"],
] as const;

const TYPE = [
  ["text-h1", "Page title", "26/32 semibold"],
  ["text-h2", "Section title", "18/24 semibold"],
  ["text-h3", "Panel title", "15/20 semibold"],
  ["text-body", "Body text for reading", "14/22 regular"],
  ["text-small", "Supporting text and labels", "13/20 regular"],
] as const;

export function Gallery() {
  const notify = useToast();
  const [dialog, setDialog] = useState(false);
  const [state, setState] = useState<LoadState>("loading");
  const [chips, setChips] = useState<string[]>(["a"]);
  const [q, setQ] = useState("");
  const [range, setRange] = useState<DateRange>({ preset: "7d" });
  const pm25 = getIndicator("pm25")!;

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
      <Panel id="colour" title="Colour tokens" description="Defined once in globals.css as CSS variables; both themes swap the same names." className="xl:col-span-2">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {SWATCHES.map(([token, name, use]) => (
            <li key={token}>
              <span className="block h-10 rounded-control border border-line" style={{ background: `var(--${token})` }} />
              <span className="mt-1 block text-small font-medium text-ink">{name}</span>
              <span className="block font-mono text-micro text-ink-3">--{token}</span>
              <span className="block text-micro text-ink-3">{use}</span>
            </li>
          ))}
        </ul>
        <h3 className="mt-5 mb-2 text-small font-medium text-ink-2">Data colours: only for encoding meaning in charts and maps</h3>
        <ul className="flex flex-wrap gap-4">
          {SERIES.map(([token, name]) => (
            <li key={token} className="flex items-center gap-2 text-small text-ink-2">
              <span className="block h-1 w-8 rounded" style={{ background: `var(--${token})` }} />
              {name}
            </li>
          ))}
        </ul>
      </Panel>

      <Panel id="type" title="Type" description="Instrument Sans for interface text; IBM Plex Mono for values, units, codes and times.">
        <ul className="space-y-3">
          {TYPE.map(([cls, sample, spec]) => (
            <li key={cls} className="flex flex-wrap items-baseline justify-between gap-2">
              <span className={`${cls} font-semibold text-ink`}>{sample}</span>
              <span className="font-mono text-micro text-ink-3">{spec}</span>
            </li>
          ))}
          <li className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="tabular font-mono text-value font-medium text-ink">27.7017</span>
            <span className="font-mono text-micro text-ink-3">value 28/32 mono</span>
          </li>
        </ul>
      </Panel>

      <Panel id="kinds" title="Data-kind badges" description="The required label next to every value.">
        <div className="flex flex-wrap gap-2">
          {KIND_ORDER.map((k) => (
            <KindBadge key={k} kind={k} />
          ))}
          <SampleBadge />
        </div>
        <p className="mt-4 text-small text-ink-2">Spacing follows a 4 px grid: 4, 8, 12, 16, 20, 24, 32. Panels 6 px radius, controls 4 px, badges 3 px. Shadows only on overlays.</p>
      </Panel>

      <Panel id="buttons" title="Buttons and states">
        <div className="flex flex-wrap gap-2">
          <Button variant="primary">Primary</Button>
          <Button>Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Danger</Button>
          <Button variant="primary" disabled>
            Disabled
          </Button>
          <Button size="sm">Small</Button>
        </div>
        <p className="mt-3 text-small text-ink-3">Press Tab to see the focus ring. Hover darkens; disabled lowers opacity and blocks the pointer.</p>
      </Panel>

      <Panel id="forms" title="Inputs, filters and search">
        <div className="space-y-4">
          <SearchInput id="ds-search" label="Search" placeholder="Search" value={q} onValueChange={setQ} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="ds-text">Text input</Label>
              <TextInput id="ds-text" placeholder="Type here" />
            </div>
            <div>
              <Label htmlFor="ds-select">Select</Label>
              <Select id="ds-select" defaultValue="b">
                <option value="a">Option A</option>
                <option value="b">Option B</option>
              </Select>
            </div>
          </div>
          <FilterChips
            label="Filter chips"
            options={[
              { value: "a", label: "Selected" },
              { value: "b", label: "Not selected" },
              { value: "c", label: "With count", count: 4 },
            ]}
            selected={chips}
            onChange={setChips}
          />
          <div>
            <p className="mb-1 text-small font-medium text-ink-2">Date range</p>
            <DateRangePicker value={range} onChange={setRange} />
          </div>
        </div>
      </Panel>

      <Panel id="overlays" title="Dialogs, notifications and tooltips">
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => setDialog(true)}>Open dialog</Button>
          <Button onClick={() => notify({ tone: "success", title: "Saved", body: "A success notification." })}>Success toast</Button>
          <Button onClick={() => notify({ tone: "error", title: "Request failed", body: "What failed, and what to do next." })}>Error toast</Button>
          <span className="inline-flex items-center gap-1 text-small text-ink-2">
            Tooltip <InfoTip label="Example tooltip">Opens on hover, focus or tap. Escape closes it.</InfoTip>
          </span>
        </div>
        <Dialog
          open={dialog}
          onClose={() => setDialog(false)}
          title="Example dialog"
          description="Focus is trapped inside; Escape or the backdrop closes it."
          footer={
            <>
              <Button variant="ghost" onClick={() => setDialog(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={() => setDialog(false)}>
                Confirm
              </Button>
            </>
          }
        >
          <p className="text-body text-ink-2">Dialogs hold short tasks. Buttons say exactly what happens.</p>
        </Dialog>
      </Panel>

      <div className="xl:col-span-2">
        <h2 className="mb-2 text-h2 font-semibold">Metric card</h2>
        <MetricStrip>
          <MetricCard indicator={pm25} record={null} unavailableReason="Source not connected yet." />
          <MetricCard indicator={getIndicator("no2")!} record={null} unavailableReason="No station within range." />
        </MetricStrip>
      </div>

      <Panel
        id="chart-states"
        title="Chart container states"
        actions={
          <Select aria-label="Chart state" value={state} onChange={(e) => setState(e.target.value as LoadState)} className="w-32">
            <option value="loading">Loading</option>
            <option value="empty">Empty</option>
            <option value="error">Error</option>
          </Select>
        }
        footer={<SourceAttribution sources={["open-meteo"]} />}
      >
        <ChartContainer
          state={state}
          height={160}
          onRetry={() => notify({ tone: "info", title: "Retry pressed", body: "In a real chart this re-requests the data." })}
          errorBody="Open-Meteo did not respond in time. The last good value is not available either."
        />
      </Panel>

      <Panel id="states" title="Empty, error and loading" bodyClassName="space-y-3">
        <EmptyState compact title="Nothing here yet">
          Empty states say why, and what to do next.
        </EmptyState>
        <ErrorState compact title="Data unavailable from NASA POWER right now">
          The module stays visible and says so. It never switches source silently.
        </ErrorState>
        <PanelSkeleton lines={2} />
      </Panel>
    </div>
  );
}
