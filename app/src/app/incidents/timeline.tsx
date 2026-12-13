"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { History } from "lucide-react";
import { HAZARD_LABEL, VERIFICATION_LABEL } from "@/core/sachet";
import { useApi } from "@/lib/use-api";
import type { AreasResponse, SourcesResponse } from "@/lib/sachet-types";
import type { TimelineItem, TimelineResponse } from "@/lib/sachet-map-types";
import type { MapRecordType } from "@/core/sachet-map";
import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { Label, Select, TextInput } from "@/components/ui/controls";
import { PanelSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { DemoBadge, DemoNote } from "@/components/sachet/demo";
import { RiskBadge } from "@/components/sachet/risk-badge";
import { NEPAL_TZ, Timestamp } from "@/components/sachet/timestamp";
import { RecordSymbol } from "@/modules/sachet/map-symbols";

const FAMILY_LABEL = { incident: "Incidents and reports", evidence: "Forecasts and model values", assessment: "Sachet assessments" } as const;
const HAZARDS = ["wildlife", "flood", "rain", "landslide", "air_quality", "fire", "other_environmental"] as const;
const PAGE = 30;

const dayKey = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: NEPAL_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const dayLabel = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: NEPAL_TZ, weekday: "short", day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));

/**
 * Timeline of incidents, inputs and assessments from /api/sachet/timeline. Each item says which date it is
 * placed at (event, report, forecast issue, valid time, assessment) and carries its source and DEMO status.
 */
export function IncidentTimeline() {
  const params = useSearchParams();
  const initialArea = params.get("area");
  const [area, setArea] = useState(initialArea && /^[0-9a-f-]{36}$/i.test(initialArea) ? initialArea : "");
  const [hazard, setHazard] = useState("");
  const [family, setFamily] = useState("");
  const [status, setStatus] = useState("");
  const [source, setSource] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [more, setMore] = useState<{ base: string; pages: number }>({ base: "", pages: 1 });
  const areas = useApi<AreasResponse>("/api/sachet/areas?level=district");
  const sources = useApi<SourcesResponse>("/api/sachet/sources");

  const badRange = !!from && !!to && from > to;
  const base = new URLSearchParams({ ...(area && { area }), ...(hazard && { hazard }), ...(family && { family }), ...(status && { status }), ...(source && { source }), ...(from && { from }), ...(to && { to }) }).toString();
  // Changing a filter starts again from the first page
  const pages = more.base === base ? more.pages : 1;
  const r = useApi<TimelineResponse>(badRange ? null : `/api/sachet/timeline?${base}&limit=${PAGE * pages}`);

  const groups = useMemo(() => {
    const out: { key: string; label: string; items: TimelineItem[] }[] = [];
    for (const it of r.data?.items ?? []) {
      const k = dayKey(it.at);
      const g = out.at(-1);
      if (g && g.key === k) g.items.push(it);
      else out.push({ key: k, label: dayLabel(it.at), items: [it] });
    }
    return out;
  }, [r.data]);

  return (
    <Panel
      id="timeline"
      title="Timeline"
      description="Incidents at their event date (or report date when the event date is unknown), forecasts at their issue time, other values at their valid time, and assessments when they were made. Times in Nepal Time."
    >
      <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="col-span-2 min-w-0 md:col-span-1">
          <Label htmlFor="t-area">District</Label>
          <Select id="t-area" value={area} onChange={(e) => setArea(e.target.value)}>
            <option value="">All of Nepal</option>
            {(areas.data?.areas ?? []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-0">
          <Label htmlFor="t-hazard">Hazard</Label>
          <Select id="t-hazard" value={hazard} onChange={(e) => setHazard(e.target.value)}>
            <option value="">All</option>
            {HAZARDS.map((h) => (
              <option key={h} value={h}>
                {HAZARD_LABEL[h] ?? h}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-0">
          <Label htmlFor="t-family">Record type</Label>
          <Select id="t-family" value={family} onChange={(e) => setFamily(e.target.value)}>
            <option value="">All</option>
            {Object.entries(FAMILY_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-0">
          <Label htmlFor="t-status">Verification</Label>
          <Select id="t-status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option>
            {["verified", "unverified", "under_review"].map((k) => (
              <option key={k} value={k}>
                {VERIFICATION_LABEL[k]}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-0">
          <Label htmlFor="t-source">Source</Label>
          <Select id="t-source" value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="">All</option>
            {(sources.data?.sources ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-0">
          <Label htmlFor="t-from">From</Label>
          <TextInput id="t-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-invalid={badRange} />
        </div>
        <div className="min-w-0">
          <Label htmlFor="t-to">To</Label>
          <TextInput id="t-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-invalid={badRange} aria-describedby={badRange ? "t-range-error" : undefined} />
        </div>
      </div>
      {badRange && (
        <p id="t-range-error" role="alert" className="mb-3 text-small text-danger">
          The start date is after the end date.
        </p>
      )}
      {r.status === "error" ? (
        <ErrorState title="The timeline could not load" onRetry={r.retry}>
          {r.error}
        </ErrorState>
      ) : badRange ? null : !r.data ? (
        <PanelSkeleton lines={5} />
      ) : r.data.items.length === 0 ? (
        <EmptyState title="Nothing in this period" icon={History}>
          No records in Sachet&apos;s sources match these filters. That is not the same as no incidents or no hazard.
        </EmptyState>
      ) : (
        <>
          <p className="mb-2 font-mono text-micro text-ink-3" aria-live="polite">
            Showing {r.data.items.length} of {r.data.total}: {r.data.counts.incident} incident records · {r.data.counts.evidence} stored inputs · {r.data.counts.assessment} assessments
          </p>
          {r.data.items.some((i) => i.isDemo) && <DemoNote className="mb-3" />}
          <ol className="flex flex-col gap-4">
            {groups.map((g) => (
              <li key={g.key}>
                <h3 className="sticky top-0 z-[1] bg-surface py-1 font-mono text-micro font-medium text-ink-2">{g.label}</h3>
                <ul className="border-l-2 border-line pl-3">
                  {g.items.map((it) => (
                    <TimelineEntry key={`${it.family}-${it.id}`} it={it} />
                  ))}
                </ul>
              </li>
            ))}
          </ol>
          {r.data.items.length < r.data.total && r.data.items.length < 900 && (
            <Button className="mt-3" onClick={() => setMore({ base, pages: pages + 1 })} disabled={r.status === "loading"}>
              {r.status === "loading" ? "Loading…" : "Show more"}
            </Button>
          )}
        </>
      )}
    </Panel>
  );
}

function TimelineEntry({ it }: { it: TimelineItem }) {
  const symbol = it.family === "assessment" ? null : (it.recordType as MapRecordType);
  return (
    <li className="border-b border-line py-2.5 last:border-b-0">
      <div className="flex flex-wrap items-center gap-2">
        {symbol && <RecordSymbol type={symbol} demo={it.isDemo} size={16} />}
        {it.level && <RiskBadge level={it.level} short />}
        <span className="rounded-badge border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-micro text-ink-2">{it.recordTypeLabel}</span>
        <span className="font-mono text-micro text-ink-2">{it.hazardLabel}</span>
        {it.verification && <span className="font-mono text-micro text-ink-2">· {it.verification}</span>}
        {it.isDemo && <DemoBadge />}
      </div>
      <p className="mt-1 text-body font-medium text-ink">{it.title}</p>
      {it.detail && <p className="mt-0.5 line-clamp-3 max-w-[75ch] text-small text-ink-2">{it.detail}</p>}
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5">
        <Timestamp label={it.atLabel} iso={it.at} />
        {it.secondary && <Timestamp label={it.secondary.label} iso={it.secondary.iso} />}
        {it.area && <span className="font-mono text-micro text-ink-3">{it.area.name}</span>}
      </div>
      <p className="mt-0.5 font-mono text-micro text-ink-3">
        <span className="text-ink-2">Source</span> {it.source.name}
        {it.freshness && <> · {it.freshness}</>}
      </p>
      {it.notice && <p className="mt-0.5 text-micro text-ink-3">{it.notice}</p>}
    </li>
  );
}
