"use client";

import { useState } from "react";
import { ScrollText } from "lucide-react";
import { REPORT_CATEGORY_LABEL, VERIFICATION_LABEL } from "@/core/sachet";
import { useApi } from "@/lib/use-api";
import type { IncidentsResponse } from "@/lib/sachet-types";
import { Panel } from "@/components/ui/panel";
import { PanelSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Label, Select } from "@/components/ui/controls";
import { DemoNote } from "@/components/sachet/demo";
import { IncidentItem } from "@/modules/sachet/records";

/** Incident list with filters. The timeline above it (timeline.tsx) covers every record type and date filter. */
export function IncidentList() {
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const qs = new URLSearchParams({ limit: "100", ...(status && { status }), ...(type && { type }) });
  const r = useApi<IncidentsResponse>(`/api/sachet/incidents?${qs}`);
  const hasDemo = r.data?.incidents.some((i) => i.isDemo);

  return (
    <Panel
      id="incident-list"
      title="Incidents in our sources"
      description="Public view: verified and historical records, plus fictional DEMO reports. Locations are rounded to about 100 m and reporters are never named."
    >
      <div className="mb-3">
        <div className="grid grid-cols-2 gap-3 sm:flex sm:items-end">
          <div className="min-w-0">
            <Label htmlFor="f-status">Status</Label>
            <Select className="w-full" id="f-status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All</option>
              {Object.entries(VERIFICATION_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </div>
          <div className="min-w-0">
            <Label htmlFor="f-type">Category</Label>
            <Select className="w-full" id="f-type" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">All</option>
              {Object.entries(REPORT_CATEGORY_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </div>
      {r.status === "error" ? (
        <ErrorState title="Incidents could not load" onRetry={r.retry}>
          {r.error}
        </ErrorState>
      ) : !r.data ? (
        <PanelSkeleton lines={4} />
      ) : r.data.incidents.length === 0 ? (
        <EmptyState title="No records match" icon={ScrollText}>
          No records in our sources for these filters. That is not the same as no incidents.
        </EmptyState>
      ) : (
        <>
          {hasDemo && <DemoNote className="mb-2" />}
          <ul aria-live="polite">{r.data.incidents.map((i) => <IncidentItem key={i.id} i={i} />)}</ul>
        </>
      )}
    </Panel>
  );
}
