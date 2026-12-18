"use client";

import { useState } from "react";
import { CheckCheck, CircleX, History, Pencil, Send, Siren, Undo2, Ban, Replace } from "lucide-react";
import { ALERT_STATE_LABEL, HAZARD_LABEL, NO_APPROVED_ACTION_TEXT, REPORT_CATEGORY_LABEL, TIER_LABEL } from "@/core/sachet";
import { useApi } from "@/lib/use-api";
import { sendJson } from "@/lib/sachet-client";
import type { AlertDetail, SimulationResult } from "@/lib/sachet-types";
import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { Label, Select } from "@/components/ui/controls";
import { PanelSkeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";
import { DemoBadge, DemoModeBanner } from "@/components/sachet/demo";
import { RiskBadge } from "@/components/sachet/risk-badge";
import { StatusIndicator, VerificationBadge } from "@/components/sachet/status";
import { Timestamp } from "@/components/sachet/timestamp";
import { IssueList } from "@/components/sachet/governance/issues";
import { AreaPreview } from "@/components/sachet/governance/area-preview";
import { TEXTAREA } from "../report/report-form";
import { AlertForm } from "./alert-form";
import type { RiskLevel } from "@/core/sachet";

type ActionName = "submit" | "withdraw" | "approve" | "reject" | "cancel" | "simulate-delivery" | "clear";
const NEEDS_REASON: ActionName[] = ["reject", "cancel", "clear"];

const ACTION_LABEL: Record<ActionName, string> = {
  submit: "Submit for approval",
  withdraw: "Withdraw to draft",
  approve: "Approve this content",
  reject: "Reject",
  cancel: "Cancel alert",
  "simulate-delivery": "Run simulated delivery",
  clear: "Issue demo all-clear",
};

export function AlertDetailView({ id, onChanged, onReplace }: { id: string; onChanged: () => void; onReplace: (supersedesId: string) => void }) {
  const r = useApi<AlertDetail>(`/api/sachet/alerts/${id}`, { fresh: true });
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useState("");
  const [failure, setFailure] = useState("none");
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<{ ok: boolean; text: string; issues?: { message: string; severity?: string; code?: string }[] } | null>(null);

  if (r.status === "error") return <ErrorState title="This alert could not load" onRetry={r.retry}>{r.error}</ErrorState>;
  if (!r.data) return <Panel id="alert-detail" title="Alert details"><PanelSkeleton lines={8} /></Panel>;
  const d = r.data;
  const a = d.alert;

  async function run(action: ActionName) {
    if (NEEDS_REASON.includes(action) && reason.trim().length < 5) return setOutcome({ ok: false, text: "Give a reason of at least 5 characters." });
    setBusy(true);
    const body =
      action === "approve" ? { contentHash: a.contentHash, ...(reason.trim() ? { reason: reason.trim() } : {}) } : action === "simulate-delivery" ? { simulateFailure: failure } : NEEDS_REASON.includes(action) ? { reason: reason.trim() } : {};
    const res = await sendJson<SimulationResult & { state?: string }>(`/api/sachet/alerts/${id}/${action}`, "POST", body);
    setBusy(false);
    if (res.ok) {
      const sim = action === "simulate-delivery" ? res.data! : null;
      setOutcome({
        ok: true,
        text: sim ? `${sim.deliveries.map((x) => x.note).filter((v, i, arr) => arr.indexOf(v) === i).join(" ")} Alert is now ${ALERT_STATE_LABEL[sim.alertState] ?? sim.alertState}.` : `Done: ${ACTION_LABEL[action]}.`,
      });
      setReason("");
      r.retry();
      onChanged();
    } else setOutcome({ ok: false, text: res.error ?? "The action was refused.", issues: res.issues });
  }

  if (editing) return <AlertForm editing={{ id, content: d.content }} onDone={() => { setEditing(false); r.retry(); onChanged(); }} />;

  const allowed = d.allowed;
  const anyAction = Object.entries(allowed).some(([k, v]) => v && k !== "replace" && k !== "edit");
  const points = d.spatial.relations.filter((x) => x.point).map((x) => ({ label: x.label, lat: x.point!.lat, lon: x.point!.lon, precisionM: x.precisionM }));

  return (
    <Panel
      id="alert-detail"
      title={a.title}
      description={
        <span className="flex flex-wrap items-center gap-2">
          <span className="rounded-badge border border-line bg-surface px-1.5 py-0.5 text-micro font-medium text-ink">{TIER_LABEL[a.tier] ?? a.tier}</span>
          <span className="font-mono text-micro text-ink-2">State: {ALERT_STATE_LABEL[a.state] ?? a.state}</span>
          <span className="font-mono text-micro text-ink-2">{HAZARD_LABEL[a.hazardType] ?? a.hazardType}</span>
          <DemoBadge />
          {d.contentLocked && <span className="font-mono text-micro text-ink-3">Content locked</span>}
        </span>
      }
    >
      <div className="flex flex-col gap-6">
        <DemoModeBanner />

        <Section title="Demonstration preview">
          <pre className="whitespace-pre-wrap break-words rounded-control border border-warning/40 bg-surface-2 p-3 font-mono text-small text-ink">{d.preview}</pre>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5">
            <span className="font-mono text-micro text-ink-3"><span className="text-ink-2">Author</span> {a.author}</span>
            {a.approver && <span className="font-mono text-micro text-ink-3"><span className="text-ink-2">Approver</span> {a.approver}</span>}
            <Timestamp label="Created" iso={a.createdAt} />
            {a.submittedAt && <Timestamp label="Submitted" iso={a.submittedAt} />}
            {a.approvedAt && <Timestamp label="Approved" iso={a.approvedAt} />}
            <Timestamp label="Effective" iso={a.effectiveAt ?? null} />
            <Timestamp label="Expires" iso={a.expiresAt} />
            {a.clearedAt && <Timestamp label="Cleared" iso={a.clearedAt} />}
            {a.expiredAt && <Timestamp label="Expired" iso={a.expiredAt} />}
          </div>
          {!a.effectiveAt && <p className="mt-1 text-micro text-ink-3">No effective time set: it takes effect when the simulated delivery succeeds.</p>}
          {a.decisionReason && <p className="mt-1 text-small text-ink-2"><span className="font-medium text-ink">Decision reason:</span> {a.decisionReason}</p>}
          {a.clearedReason && <p className="mt-1 text-small text-ink-2"><span className="font-medium text-ink">All-clear reason:</span> {a.clearedReason}</p>}
          {a.supersedesId && <p className="mt-1 font-mono text-micro text-ink-3">Replaces alert {a.supersedesId}</p>}
          {a.contentHash && <p className="mt-1 break-all font-mono text-micro text-ink-3">Reviewed content hash {a.contentHash}</p>}
        </Section>

        {d.view === "internal" && (
          <Section title="Automated checks">
            <IssueList issues={d.validation.issues} note={d.notices.validation} />
          </Section>
        )}

        <Section title="Supporting evidence">
          {d.evidence.incidents.length + d.evidence.assessments.length === 0 && <p className="text-small text-danger">No supporting evidence is linked.</p>}
          <ul className="flex flex-col gap-2">
            {d.evidence.incidents.map((i) => (
              <li key={i.id} className="rounded-control border border-line p-2">
                <span className="flex flex-wrap items-center gap-2">
                  <VerificationBadge status={i.verificationStatus} />
                  <span className="font-mono text-micro text-ink-2">{REPORT_CATEGORY_LABEL[i.type] ?? i.type} incident</span>
                  {i.isDemo && <DemoBadge />}
                </span>
                <span className="mt-1 block text-small font-medium text-ink">{i.title}</span>
                <span className="flex flex-wrap gap-x-3">
                  <Timestamp label="Occurred" iso={i.occurredAt} />
                  <Timestamp label="Reported" iso={i.reportedAt} />
                  <span className="font-mono text-micro text-ink-3">{i.area ?? "No area"}{i.precisionM ? ` · ±${i.precisionM} m` : ""}</span>
                </span>
              </li>
            ))}
            {d.evidence.assessments.map((x) => (
              <li key={x.id} className="rounded-control border border-line p-2">
                <span className="flex flex-wrap items-center gap-2">
                  <RiskBadge level={x.level as RiskLevel} />
                  <span className="font-mono text-micro text-ink-2">{HAZARD_LABEL[x.hazardType] ?? x.hazardType} assessment · Sachet estimate, not an official warning</span>
                  {x.isDemo && <DemoBadge />}
                  {x.expired && <span className="rounded-badge border border-warning/40 px-1 font-mono text-micro text-warning">Expired: stale</span>}
                </span>
                <span className="flex flex-wrap gap-x-3">
                  <Timestamp label="Assessed" iso={x.assessedAt} />
                  <Timestamp label="Valid until" iso={x.validUntil} />
                  <span className="font-mono text-micro text-ink-3">Confidence {x.confidence} · rules {x.ruleSet} v{x.ruleVersion}</span>
                </span>
                {x.evidence.length > 0 && (
                  <span className="mt-1 block font-mono text-micro text-ink-3">
                    Inputs: {x.evidence.map((e) => `${e.kind} from ${e.sourceId} (${e.freshness})`).join("; ")}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Section>

        <Section title="Data sources behind the evidence">
          {d.dependencies.sources.length === 0 ? (
            <p className="text-small text-ink-3">No source feeds are linked to this evidence.</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {d.dependencies.sources.map((s) => (
                <li key={s.id} className="flex flex-wrap items-baseline gap-x-2 text-small">
                  <StatusIndicator state={s.state} />
                  <span className="text-ink">{s.name}</span>
                  <span className="text-micro text-ink-3">{s.explanation}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-1 text-micro text-ink-3">A healthy feed does not mean there is no hazard; a failed feed does not mean a hazard has ended.</p>
        </Section>

        <Section title="Geography">
          <div className="grid gap-3 md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
            <AreaPreview shapes={d.spatial.shapes} points={points} />
            <div className="min-w-0">
              <ul className="flex flex-col gap-1 text-small text-ink-2">
                {d.spatial.targets.map((t) => (
                  <li key={t.id}><span className="font-medium text-ink">{t.name}</span> <span className="font-mono text-micro text-ink-3">{t.level}{t.geometryValid ? "" : " · invalid geometry"}</span></li>
                ))}
              </ul>
              <ul className="mt-2 flex flex-col gap-1 text-small text-ink-2">
                {d.spatial.relations.map((x) => (
                  <li key={x.evidenceId}>{x.label}: {x.note}</li>
                ))}
              </ul>
            </div>
          </div>
        </Section>

        <Section title="Safety guidance">
          {d.actions.length ? (
            <ul className="flex flex-col gap-2">
              {d.actions.map((s) => (
                <li key={s.id} className="text-small text-ink-2">
                  <span className="text-ink">{s.text}</span>{" "}
                  <a href={s.source.url} target="_blank" rel="noreferrer" className="text-accent underline-offset-2 hover:underline">{s.source.title}</a>
                  <span className="block text-micro text-ink-3">{s.endorsementNote} Language: {s.language}. Reviewed <Timestamp iso={s.reviewedAt} dateOnly /></span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-small text-ink-2">{NO_APPROVED_ACTION_TEXT}</p>
          )}
        </Section>

        {(anyAction || allowed.edit || allowed.replace) && (
          <Section title="Actions you are allowed to take">
            <div className="flex flex-col gap-3">
              {(allowed.reject || allowed.cancel || allowed.clear || allowed.approve) && (
                <div>
                  <Label htmlFor="action-reason">Reason (required to reject, cancel or clear; optional for approval)</Label>
                  <textarea id="action-reason" className={TEXTAREA} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} />
                </div>
              )}
              {allowed.simulate && (
                <div className="max-w-xs">
                  <Label htmlFor="sim-mode">Simulated outcome</Label>
                  <Select id="sim-mode" value={failure} onChange={(e) => setFailure(e.target.value)}>
                    <option value="none">Simulated success</option>
                    <option value="adapter_failure">Simulated adapter failure</option>
                    <option value="partial_failure">Simulated partial failure</option>
                  </Select>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {allowed.edit && <Button onClick={() => setEditing(true)} disabled={busy}><Pencil className="size-4" aria-hidden="true" />Edit draft</Button>}
                {allowed.submit && <Button variant="primary" onClick={() => run("submit")} disabled={busy}><Send className="size-4" aria-hidden="true" />{ACTION_LABEL.submit}</Button>}
                {allowed.withdraw && <Button onClick={() => run("withdraw")} disabled={busy}><Undo2 className="size-4" aria-hidden="true" />{ACTION_LABEL.withdraw}</Button>}
                {allowed.approve && <Button variant="primary" onClick={() => run("approve")} disabled={busy}><CheckCheck className="size-4" aria-hidden="true" />{ACTION_LABEL.approve}</Button>}
                {allowed.reject && <Button variant="danger" onClick={() => run("reject")} disabled={busy}><CircleX className="size-4" aria-hidden="true" />{ACTION_LABEL.reject}</Button>}
                {allowed.simulate && <Button variant="primary" onClick={() => run("simulate-delivery")} disabled={busy}><Siren className="size-4" aria-hidden="true" />{ACTION_LABEL["simulate-delivery"]}</Button>}
                {allowed.clear && <Button onClick={() => run("clear")} disabled={busy}><CheckCheck className="size-4" aria-hidden="true" />{ACTION_LABEL.clear}</Button>}
                {allowed.cancel && <Button variant="danger" onClick={() => run("cancel")} disabled={busy}><Ban className="size-4" aria-hidden="true" />{ACTION_LABEL.cancel}</Button>}
                {allowed.replace && <Button onClick={() => onReplace(id)} disabled={busy}><Replace className="size-4" aria-hidden="true" />Draft a replacement</Button>}
              </div>
              {allowed.simulate && <p className="text-micro text-ink-3">The simulation writes a local DEMO record only. It does not contact any person, phone, inbox or service.</p>}
              {allowed.approve && <p className="text-micro text-ink-3">Approval applies to exactly the content shown above (hash {a.contentHash?.slice(0, 12)}…). Any change needs a new review.</p>}
            </div>
          </Section>
        )}
        {outcome && (
          <div role={outcome.ok ? "status" : "alert"} className={outcome.ok ? "rounded-control border border-line bg-surface-2 p-3 text-small text-ink" : "rounded-control border border-danger/35 bg-danger-soft p-3 text-small text-ink"}>
            <p className="font-medium">{outcome.text}</p>
            {outcome.issues && outcome.issues.length > 0 && <IssueList className="mt-2" issues={outcome.issues.map((i) => ({ ...i, severity: i.severity ?? "block" }))} />}
          </div>
        )}

        <Section title="Simulated delivery history">
          {d.deliveries.length === 0 ? (
            <p className="text-small text-ink-3">No simulation has run. Nothing has been sent, and nothing ever will be.</p>
          ) : (
            <ol className="flex flex-col gap-2">
              {d.deliveries.map((x) => (
                <li key={x.id} className="rounded-control border border-line p-2 text-small">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className={x.status === "simulated_sent" ? "font-mono text-micro font-medium text-ink" : "font-mono text-micro font-medium text-danger"}>{x.status === "simulated_sent" ? "Simulated: completed" : "Simulated: failed"}</span>
                    <DemoBadge />
                    <Timestamp label="At" iso={x.completedAt} />
                  </span>
                  <span className="block text-ink-2">{x.audienceLabel}</span>
                  <span className="block text-ink-2">{x.note}</span>
                  {x.failureReason && <span className="block text-micro text-ink-3">{x.failureReason}</span>}
                </li>
              ))}
            </ol>
          )}
        </Section>

        {d.history.length > 0 && (
          <Section title="Audit history" icon={<History className="size-4 text-ink-3" aria-hidden="true" />}>
            <ol className="flex flex-col gap-1">
              {d.history.map((h) => (
                <li key={h.id} className="flex flex-wrap items-baseline gap-x-2 text-small text-ink-2">
                  <Timestamp iso={h.at} />
                  <span className="font-mono text-micro text-ink">{h.action}</span>
                  <span className={h.outcome === "ok" ? "font-mono text-micro text-ink-3" : "font-mono text-micro text-danger"}>{h.outcome}</span>
                  <span>{h.actor}{h.actorRole ? ` (${h.actorRole})` : ""}</span>
                  {typeof h.detail.reason === "string" && <span className="text-micro text-ink-3">“{h.detail.reason}”</span>}
                  {typeof h.detail.code === "string" && <span className="font-mono text-micro text-ink-3">{h.detail.code}</span>}
                </li>
              ))}
            </ol>
          </Section>
        )}
      </div>
    </Panel>
  );
}

function Section({ title, icon, children }: { title: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="min-w-0">
      <h3 className="mb-1.5 flex items-center gap-1.5 text-small font-semibold text-ink">
        {icon}
        {title}
      </h3>
      {children}
    </section>
  );
}
