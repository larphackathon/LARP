"use client";

import { useState } from "react";
import { Bell, FilePlus2 } from "lucide-react";
import { ALERT_STATE_LABEL, TIER_LABEL } from "@/core/sachet";
import { useApi } from "@/lib/use-api";
import type { GovernedAlertsResponse } from "@/lib/sachet-types";
import { cn } from "@/lib/cn";
import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { PanelSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { DemoBadge } from "@/components/sachet/demo";
import { Timestamp } from "@/components/sachet/timestamp";
import { SessionBar, useSession } from "@/components/sachet/governance/session";
import { AlertDetailView } from "./alert-detail";
import { AlertForm } from "./alert-form";

const STATE_ORDER = ["draft", "pending_approval", "approved", "active", "expired", "cleared", "rejected", "cancelled"] as const;

/**
 * Alert centre: real API data only (no placeholder alerts). The buttons shown come from the server's
 * authorize() answers; the server enforces them again on every request.
 */
export function AlertCentre() {
  const session = useSession();
  const list = useApi<GovernedAlertsResponse>("/api/sachet/alerts?limit=200", { fresh: true });
  const [filter, setFilter] = useState<string>("");
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState<null | { supersedesId?: string }>(null);
  const [version, setVersion] = useState(0);
  const role = session.data?.actor?.role;
  const alerts = list.data?.alerts ?? [];
  const counts = Object.fromEntries(STATE_ORDER.map((s) => [s, alerts.filter((a) => a.state === s).length]));
  const shown = filter ? alerts.filter((a) => a.state === filter) : alerts;

  const refresh = () => {
    list.retry();
    setVersion((v) => v + 1);
  };

  return (
    <div className="flex flex-col gap-6">
      <SessionBar session={session} />
      {role === "author" && !creating && (
        <div>
          <Button variant="primary" onClick={() => setCreating({})}>
            <FilePlus2 className="size-4" aria-hidden="true" />
            Draft a demonstration alert
          </Button>
        </div>
      )}
      {creating && (
        <AlertForm
          supersedesId={creating.supersedesId}
          onDone={(id) => {
            setCreating(null);
            if (id) setSelected(id);
            refresh();
          }}
        />
      )}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel
          id="alert-list"
          title="Alert lifecycle"
          description={list.data?.view === "internal" ? "Every state within your scope, from draft to cleared. History is kept, never deleted." : "Public view: active demonstration alerts and their history. Sign in as an author or approver to see drafts."}
        >
          <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Filter by state">
            <FilterButton on={!filter} onClick={() => setFilter("")} label="All" count={alerts.length} />
            {STATE_ORDER.filter((s) => list.data?.view === "internal" || ["active", "expired", "cleared"].includes(s)).map((s) => (
              <FilterButton key={s} on={filter === s} onClick={() => setFilter(s)} label={ALERT_STATE_LABEL[s]} count={counts[s]} />
            ))}
          </div>
          {list.status === "error" ? (
            <ErrorState title="Alerts could not load" onRetry={list.retry}>
              {list.error}
            </ErrorState>
          ) : !list.data ? (
            <PanelSkeleton lines={4} />
          ) : shown.length === 0 ? (
            <EmptyState title="No demonstration alerts in this state" icon={Bell}>
              Sachet never creates placeholder alerts. An alert appears here only after an author drafts one.
            </EmptyState>
          ) : (
            <ul className="flex flex-col gap-2">
              {shown.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(a.id)}
                    aria-pressed={selected === a.id}
                    className={cn(
                      "w-full rounded-control border p-3 text-left transition-colors",
                      selected === a.id ? "border-accent bg-accent-soft" : "border-line bg-surface hover:bg-surface-2",
                    )}
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="rounded-badge border border-line bg-surface px-1.5 py-0.5 text-micro font-medium text-ink">{TIER_LABEL[a.tier] ?? a.tier}</span>
                      <span className="font-mono text-micro text-ink-2">{ALERT_STATE_LABEL[a.state] ?? a.state}</span>
                      <DemoBadge />
                    </span>
                    <span className="mt-1 block text-body font-medium text-ink">{a.title}</span>
                    <span className="mt-0.5 flex flex-wrap gap-x-3 font-mono text-micro text-ink-3">
                      <span>{a.targets.map((t) => t.name).join(", ") || "No target"}</span>
                      <Timestamp label="Expires" iso={a.expiresAt} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <div className="min-w-0">
          {selected ? (
            <AlertDetailView
              key={`${selected}-${version}`}
              id={selected}
              onChanged={list.retry}
              onReplace={(supersedesId) => setCreating({ supersedesId })}
            />
          ) : (
            <Panel id="alert-detail" title="Alert details">
              <EmptyState title="Choose an alert" icon={Bell}>
                Details show the evidence, its verification and freshness, the target geography, safety guidance, validation results, simulated deliveries and the full history.
              </EmptyState>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}

function FilterButton({ on, onClick, label, count }: { on: boolean; onClick: () => void; label: string; count: number }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-badge border px-2 text-small",
        on ? "border-accent bg-accent-soft text-accent-strong" : "border-line-strong bg-surface text-ink-2 hover:text-ink",
      )}
    >
      {label}
      <span className="font-mono text-micro text-ink-3">{count}</span>
    </button>
  );
}
