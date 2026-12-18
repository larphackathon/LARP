"use client";

import { useEffect, useState } from "react";
import { THEMES } from "@/config/themes";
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
  ["bg", "Canvas", "Page background"],
  ["surface", "Surface", "Panels and cards"],
  ["surface-2", "Inset", "Inputs, table heads, answers"],
  ["line", "Line", "Hairline borders"],
  ["rail", "Rail", "Navigation rail"],
  ["ink", "Ink", "Primary text"],
  ["ink-2", "Ink 2", "Secondary text"],
  ["accent", "Accent", "Interactive, focus, active"],
  ["accent-soft", "Accent soft", "Selected backgrounds"],
  ["positive", "Positive", "Healthy, connected"],
  ["warning", "Warning", "Sample data, stale values"],
  ["danger", "Danger", "Errors only"],
] as const;

/** Reads a token's value in the active theme, and again whenever the theme changes. */
function useTokenValues(names: readonly string[]) {
  const [values, setValues] = useState<Record<string, string>>({});
  useEffect(() => {
    const read = () => {
      const cs = getComputedStyle(document.documentElement);
      setValues(Object.fromEntries(names.map((n) => [n, cs.getPropertyValue(`--${n}`).trim()])));
    };
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => mo.disconnect();
  }, [names]);
  return values;
}

const TOKEN_NAMES = SWATCHES.map(([t]) => t);

/** A small, real rendering of each theme: its own tokens via data-theme on the wrapper. */
function ThemePreviews() {
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {THEMES.map((t) => (
        <li key={t.id} className="min-w-0">
          <div data-theme={t.id} className="overflow-hidden rounded-panel border border-line bg-bg text-ink shadow-card" aria-hidden="true">
            <div className="flex h-36">
              <div className="flex w-12 flex-col gap-2 bg-rail p-2.5">
                <span className="h-2 w-6 rounded-full bg-rail-accent" />
                <span className="h-1.5 w-5 rounded-full bg-rail-ink-3/60" />
                <span className="h-1.5 w-6 rounded-full bg-rail-active" />
                <span className="h-1.5 w-4 rounded-full bg-rail-ink-3/60" />
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-2 p-3">
                <span className="h-2 w-20 rounded-full bg-ink" />
                <span className="h-1.5 w-28 rounded-full bg-ink-3/50" />
                <div className="mt-1 flex flex-1 flex-col justify-between rounded-control border border-line bg-surface p-2.5 shadow-card">
                  <div className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-kind-observed" />
                    <span className="h-1.5 w-14 rounded-full bg-ink-2/60" />
                  </div>
                  <div className="flex items-end justify-between">
                    <span className="font-mono text-small font-medium text-ink">27.7</span>
                    <span className="rounded-[6px] bg-accent px-2 py-0.5 text-micro font-medium text-on-accent">Check</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <p className="mt-3 text-small font-semibold text-ink">{t.label}</p>
          <p className="text-small text-ink-3">{t.description}</p>
        </li>
      ))}
    </ul>
  );
}

const SERIES = [
  ["series-observed", "Series: observed"],
  ["series-forecast", "Series: forecast"],
  ["data-heat", "Data: heat"],
  ["data-cold", "Data: cold, wet"],
] as const;

const TYPE = [
  ["text-h1", "Page title", "28/36 semibold", "font-semibold tracking-[-0.025em]"],
  ["text-h2", "Section title", "20/28 semibold", "font-semibold tracking-[-0.01em]"],
  ["text-h3", "Panel title", "16/24 semibold", "font-semibold"],
  ["text-body", "Body text for reading", "15/24 regular", "font-normal"],
  ["text-small", "Supporting text and labels", "14/20 regular", "font-normal"],
  ["text-micro", "Metadata and captions", "12/16 regular", "font-normal"],
] as const;

const SPACES = [4, 8, 16, 24, 32, 48] as const;

export function Gallery() {
  const notify = useToast();
  const [dialog, setDialog] = useState(false);
  const [state, setState] = useState<LoadState>("loading");
  const [chips, setChips] = useState<string[]>(["a"]);
  const [q, setQ] = useState("");
  const [range, setRange] = useState<DateRange>({ preset: "7d" });
  const pm25 = getIndicator("pm25")!;
  const values = useTokenValues(TOKEN_NAMES);

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <Panel
        id="themes"
        title="Four themes, one set of components"
        description="Each preview is drawn with that theme's own tokens. Choose a theme with the palette button in the top bar; the choice is kept in this browser."
        className="xl:col-span-2"
      >
        <ThemePreviews />
      </Panel>

      <Panel id="colour" title="Colour tokens" description="Values in the active theme. Every theme defines the same names in globals.css, so components never use a raw colour." className="xl:col-span-2">
        <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-6">
          {SWATCHES.map(([token, name, use]) => (
            <li key={token} className="min-w-0">
              <span className="block h-16 rounded-control border border-line shadow-card" style={{ background: `var(--${token})` }} />
              <span className="mt-2 block text-small font-semibold text-ink">{name}</span>
              <span className="block truncate font-mono text-micro text-ink-2">--{token}</span>
              <span className="block font-mono text-micro text-ink-3">{values[token] || "\u00a0"}</span>
              <span className="mt-1 block text-micro text-ink-3">{use}</span>
            </li>
          ))}
        </ul>
        <h3 className="mt-8 mb-3 text-small font-semibold text-ink-2">Data colours: only for encoding meaning in charts and maps</h3>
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
        <ul className="divide-y divide-line">
          {TYPE.map(([cls, sample, spec, weight]) => (
            <li key={cls} className="flex flex-wrap items-baseline justify-between gap-2 py-3 first:pt-0">
              <span className={`${cls} ${weight} text-ink`}>{sample}</span>
              <span className="font-mono text-micro text-ink-3">{spec}</span>
            </li>
          ))}
          <li className="flex flex-wrap items-baseline justify-between gap-2 pt-3">
            <span className="tabular font-mono text-value font-medium text-ink">27.7017</span>
            <span className="font-mono text-micro text-ink-3">value 28/36 mono</span>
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
      </Panel>

      <Panel id="space" title="Space, shape and depth" description="An 8-point rhythm, three radii for three kinds of object, and three shadow levels." className="xl:col-span-2">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          <div>
            <h3 className="mb-3 text-small font-semibold text-ink-2">Spacing steps</h3>
            <ul className="space-y-2">
              {SPACES.map((px) => (
                <li key={px} className="flex items-center gap-3">
                  <span className="w-10 font-mono text-micro text-ink-3">{px} px</span>
                  <span className="h-3 rounded-full bg-accent" style={{ width: px * 3 }} />
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="mb-3 text-small font-semibold text-ink-2">Radii</h3>
            <div className="flex flex-wrap items-end gap-4">
              {([["rounded-badge", "Badge 6"], ["rounded-control", "Control 10"], ["rounded-panel", "Panel 16"]] as const).map(([r, label]) => (
                <div key={r} className="text-center">
                  <span className={`block size-16 border border-line-strong bg-surface-2 ${r}`} />
                  <span className="mt-2 block font-mono text-micro text-ink-3">{label}</span>
                </div>
              ))}
            </div>
          </div>
          <div>
            <h3 className="mb-3 text-small font-semibold text-ink-2">Depth and glass</h3>
            <div className="flex flex-wrap items-end gap-4">
              {([["shadow-card", "Card"], ["shadow-raised", "Raised"], ["shadow-overlay", "Overlay"]] as const).map(([sh, label]) => (
                <div key={sh} className="text-center">
                  <span className={`block size-16 rounded-control border border-line bg-surface ${sh}`} />
                  <span className="mt-2 block font-mono text-micro text-ink-3">{label}</span>
                </div>
              ))}
            </div>
            <div className="relative mt-6 h-28 overflow-hidden rounded-control border border-line bg-surface-2">
              <div className="hero-contours absolute inset-0 opacity-60!" aria-hidden="true" />
              <span className="absolute top-3 left-4 size-14 rounded-full bg-accent" aria-hidden="true" />
              <div className="glass absolute inset-x-8 bottom-3 rounded-control border px-3 py-2 shadow-raised">
                <p className="text-small font-semibold text-ink">Glass</p>
                <p className="text-micro text-ink-2">For things that float: header, menus, map overlays, Saathi.</p>
              </div>
            </div>
          </div>
        </div>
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
        <h2 className="mb-3 text-h2 font-semibold tracking-[-0.01em]">Metric card</h2>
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
