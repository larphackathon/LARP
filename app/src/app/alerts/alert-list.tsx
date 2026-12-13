"use client";

import { Bell } from "lucide-react";
import { useApi } from "@/lib/use-api";
import type { AlertsResponse } from "@/lib/sachet-types";
import { Panel } from "@/components/ui/panel";
import { PanelSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { AlertItem } from "@/modules/sachet/records";

export function AlertList() {
  const r = useApi<AlertsResponse>("/api/sachet/alerts?limit=50");
  return (
    <Panel id="alert-list" title="Demonstration alerts" description="Every alert here is fictional. No SMS, email, push or broadcast exists in this system.">
      {r.status === "error" ? (
        <ErrorState title="Alerts could not load" onRetry={r.retry}>
          {r.error}
        </ErrorState>
      ) : !r.data ? (
        <PanelSkeleton lines={3} />
      ) : r.data.alerts.length === 0 ? (
        <EmptyState title="No demonstration alerts" icon={Bell} />
      ) : (
        <div className="flex flex-col gap-3">{r.data.alerts.map((a) => <AlertItem key={a.id} a={a} />)}</div>
      )}
    </Panel>
  );
}
