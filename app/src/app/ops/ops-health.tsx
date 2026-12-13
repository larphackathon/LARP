"use client";

import { Activity, Database, History } from "lucide-react";
import { ALERT_STATE_LABEL } from "@/core/sachet";
import { useApi } from "@/lib/use-api";
import type { AuditResponse, SystemHealth } from "@/lib/sachet-types";
import { Panel } from "@/components/ui/panel";
import { PanelSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { StatusIndicator } from "@/components/sachet/status";
import { Timestamp } from "@/components/sachet/timestamp";
import { SourcesTable } from "@/modules/sachet/records";
import { SessionBar, useSession } from "@/components/sachet/governance/session";

const OPS_ROLES = ["operator", "admin"];

/** Heartbeat, feed health and the audit trail. Operators and admins only (enforced by the server). */
export function OpsHealth() {
  const session = useSession();
  const role = session.data?.actor?.role;
  const allowed = role ? OPS_ROLES.includes(role) : false;
  const h = useApi<SystemHealth>(allowed ? "/api/sachet/system/health" : null, { fresh: true });
  const audit = useApi<AuditResponse>(allowed ? "/api/sachet/audit?limit=60" : null, { fresh: true });

  if (!allowed) {
    return (
      <Panel id="ops" title="Operations">
        <SessionBar session={session} />
        <p className="mt-3 text-small text-ink-2">Feed health and the audit trail are for the demo operator and admin accounts. Public feed states are on the About and sources page.</p>
      </Panel>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <SessionBar session={session} />
      {h.status === "error" ? (
        <ErrorState title="Health could not load" onRetry={h.retry}>{h.error}</ErrorState>
      ) : !h.data ? (
        <PanelSkeleton lines={6} />
      ) : (
        <>
          <div className="grid gap-5 lg:grid-cols-3">
            <Panel id="ops-app" title="Application and database" headingLevel="h2">
              <ul className="flex flex-col gap-2 text-small text-ink-2">
                <li className="flex items-center gap-2"><Activity className="size-4 text-ink-3" aria-hidden="true" /><StatusIndicator state="healthy" /> Application responding · demo mode fixed on</li>
                <li className="flex items-center gap-2"><Database className="size-4 text-ink-3" aria-hidden="true" /><StatusIndicator state={h.data.database.status === "ok" ? "healthy" : "unavailable"} /> {h.data.database.message}{h.data.database.latencyMs !== null ? ` · ${h.data.database.latencyMs} ms` : ""}</li>
              </ul>
              <Timestamp className="mt-2 block" label="Checked" iso={h.data.generatedAt} />
            </Panel>
            <Panel id="ops-ingest" title="Ingestion heartbeat" headingLevel="h2">
              <ul className="flex flex-col gap-1">
                <li><Timestamp label="Last run" iso={h.data.ingestion.lastRunAt} /></li>
                <li><Timestamp label="Last success" iso={h.data.ingestion.lastSuccessAt} /></li>
                <li><Timestamp label="Last failure" iso={h.data.ingestion.lastFailureAt} /></li>
              </ul>
              {h.data.ingestion.lastFailureSummary && <p className="mt-1 text-micro text-ink-3">{h.data.ingestion.lastFailureSummary}</p>}
              <p className="mt-1 font-mono text-micro text-ink-3">{h.data.ingestion.runsStored} runs stored</p>
            </Panel>
            <Panel id="ops-alerts" title="Alerts by state" headingLevel="h2">
              <ul className="flex flex-col gap-1 text-small text-ink-2">
                {Object.entries(h.data.alerts.byState).map(([s, n]) => <li key={s}>{ALERT_STATE_LABEL[s] ?? s}: <span className="font-mono">{n}</span></li>)}
              </ul>
              {h.data.alerts.activePastExpiry > 0 && <p className="mt-1 text-small text-warning">{h.data.alerts.activePastExpiry} active alert(s) past expiry, expiring on the next read.</p>}
            </Panel>
          </div>
          <Panel id="ops-feeds" title="Data feeds" description={`Healthy ${h.data.feeds.counts.healthy} · degraded ${h.data.feeds.counts.degraded} · stale ${h.data.feeds.counts.stale} · unavailable ${h.data.feeds.counts.unavailable} · not checked ${h.data.feeds.counts.unknown}`}>
            <SourcesTable sources={h.data.feeds.sources} />
            <ul className="mt-3 list-disc pl-5 text-small text-ink-2">{h.data.limits.map((l) => <li key={l}>{l}</li>)}</ul>
          </Panel>
        </>
      )}
      <Panel id="ops-audit" title="Audit trail (append-only)" description="Recorded by the server for every governed action and every refusal. No one can edit or delete it, including admins.">
        {audit.status === "error" ? (
          <ErrorState title="Audit trail could not load" onRetry={audit.retry}>{audit.error}</ErrorState>
        ) : !audit.data ? (
          <PanelSkeleton lines={4} />
        ) : audit.data.events.length === 0 ? (
          <EmptyState title="No audit events yet" icon={History} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-small">
              <caption className="sr-only">Recent audit events</caption>
              <thead className="border-b border-line font-mono text-micro text-ink-3">
                <tr><th scope="col" className="py-2 pr-3 font-normal">Time</th><th scope="col" className="py-2 pr-3 font-normal">Action</th><th scope="col" className="py-2 pr-3 font-normal">Outcome</th><th scope="col" className="py-2 pr-3 font-normal">Actor</th><th scope="col" className="py-2 pr-3 font-normal">Record</th></tr>
              </thead>
              <tbody>
                {audit.data.events.map((e) => (
                  <tr key={e.id} className="border-b border-line align-top last:border-b-0">
                    <td className="py-1.5 pr-3"><Timestamp iso={e.at} /></td>
                    <td className="py-1.5 pr-3 font-mono text-micro text-ink">{e.action}</td>
                    <td className={e.outcome === "ok" ? "py-1.5 pr-3 font-mono text-micro text-ink-3" : "py-1.5 pr-3 font-mono text-micro text-danger"}>{e.outcome}</td>
                    <td className="py-1.5 pr-3 text-ink-2">{e.actor}{e.actorRole ? ` (${e.actorRole})` : ""}</td>
                    <td className="py-1.5 pr-3 font-mono text-micro text-ink-3">{e.entity}{e.entityId ? ` ${e.entityId.slice(0, 8)}…` : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
