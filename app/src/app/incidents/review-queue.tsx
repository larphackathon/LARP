"use client";

import { useState } from "react";
import Link from "next/link";
import { ClipboardCheck, ShieldQuestion } from "lucide-react";
import { HAZARD_LABEL, REPORT_CATEGORY_LABEL, VERIFICATION_LABEL, type RiskLevel } from "@/core/sachet";
import { useApi } from "@/lib/use-api";
import { sendJson } from "@/lib/sachet-client";
import type { ReportDetail, ReportsResponse } from "@/lib/sachet-types";
import { cn } from "@/lib/cn";
import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { Label, Select } from "@/components/ui/controls";
import { PanelSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { DemoBadge } from "@/components/sachet/demo";
import { RiskBadge } from "@/components/sachet/risk-badge";
import { VerificationBadge } from "@/components/sachet/status";
import { Timestamp } from "@/components/sachet/timestamp";
import { SessionBar, useSession } from "@/components/sachet/governance/session";
import { AreaPreview } from "@/components/sachet/governance/area-preview";
import { TEXTAREA } from "../report/report-form";

const REVIEW_ROLES = ["reporter", "verifier", "author", "approver", "admin"];

/** Review queue for signed-in roles. Verification decisions go through a dedicated, audited endpoint. */
export function ReviewQueue() {
  const session = useSession();
  const role = session.data?.actor?.role;
  const canReview = role ? REVIEW_ROLES.includes(role) : false;
  const [status, setStatus] = useState("");
  const q = useApi<ReportsResponse>(canReview ? `/api/sachet/reports?limit=100${status ? `&status=${status}` : ""}` : null, { fresh: true });
  const [selected, setSelected] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  if (!session.data || !canReview) {
    return (
      <Panel id="review-queue" title="Report review" description="Unverified reports are reviewed by a verifier for their area. They are never shown publicly or used for alerts until verified.">
        <SessionBar session={session} />
        {session.data && <p className="mt-3 text-small text-ink-2">Sign in as a verifier (or reporter, author or approver) to see reports waiting for review in your scope.</p>}
      </Panel>
    );
  }

  return (
    <Panel id="review-queue" title={role === "reporter" ? "My reports" : "Report review queue"} description="Submitted claims, separate from verified information. Reporter identities are never shown; only whether a report came from the public or a demo account.">
      <SessionBar session={session} className="mb-3" />
      <div className="mb-3 max-w-xs">
        <Label htmlFor="rq-status">Status</Label>
        <Select id="rq-status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Waiting (unverified or under review)</option>
          {Object.entries(VERIFICATION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="min-w-0">
          {q.status === "error" ? (
            <ErrorState title="Reports could not load" onRetry={q.retry}>{q.error}</ErrorState>
          ) : !q.data ? (
            <PanelSkeleton lines={3} />
          ) : q.data.reports.length === 0 ? (
            <EmptyState title="Nothing waiting" icon={ClipboardCheck}>No reports in your scope match this status.</EmptyState>
          ) : (
            <ul className="flex flex-col gap-2">
              {q.data.reports.map((r) => (
                <li key={r.id}>
                  <button type="button" aria-pressed={selected === r.id} onClick={() => { setSelected(r.id); setNotice(null); }} className={cn("w-full rounded-control border p-3 text-left", selected === r.id ? "border-accent bg-accent-soft" : "border-line bg-surface hover:bg-surface-2")}>
                    <span className="flex flex-wrap items-center gap-2">
                      <VerificationBadge status={r.verificationStatus} />
                      <span className="font-mono text-micro text-ink-2">{REPORT_CATEGORY_LABEL[r.type] ?? r.type}</span>
                      {r.isDemo && <DemoBadge />}
                    </span>
                    <span className="mt-1 block text-body font-medium text-ink">{r.title}</span>
                    <span className="flex flex-wrap gap-x-3">
                      <Timestamp label="Reported" iso={r.reportedAt} />
                      <span className="font-mono text-micro text-ink-3">{r.area?.name ?? "No area"}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="min-w-0">
          {selected ? (
            <>
              {notice && <p role="status" className="mb-2 rounded-control border border-line bg-surface-2 p-2 text-small text-ink">{notice}</p>}
              <ReportReview
                key={`${selected}-${version}`}
                id={selected}
                onDecided={(text) => {
                  setNotice(text);
                  q.retry();
                  setVersion((v) => v + 1);
                }}
              />
            </>
          ) : (
            <EmptyState title="Choose a report" icon={ShieldQuestion}>See the claim, location and uncertainty, possible duplicates, nearby history, weather context and the decision history.</EmptyState>
          )}
        </div>
      </div>
    </Panel>
  );
}

function ReportReview({ id, onDecided }: { id: string; onDecided: (text: string) => void }) {
  const r = useApi<ReportDetail>(`/api/sachet/reports/${id}`, { fresh: true });
  const [decision, setDecision] = useState("");
  const [reason, setReason] = useState("");
  const [dupOf, setDupOf] = useState("");
  const [refs, setRefs] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (r.status === "error") return <ErrorState title="This report could not load" onRetry={r.retry}>{r.error}</ErrorState>;
  if (!r.data) return <PanelSkeleton lines={6} />;
  const d = r.data;

  async function decide(e: React.FormEvent) {
    e.preventDefault();
    if (!decision) return setMsg({ ok: false, text: "Choose a decision." });
    setBusy(true);
    const res = await sendJson(`/api/sachet/reports/${id}/verification`, "POST", {
      decision,
      reason,
      ...(decision === "duplicate" ? { duplicateOf: dupOf } : {}),
      evidenceRefs: refs.split("\n").map((s) => s.trim()).filter(Boolean),
    });
    setBusy(false);
    if (res.ok) onDecided(`Decision recorded: ${VERIFICATION_LABEL[decision] ?? decision}.`);
    else setMsg({ ok: false, text: [res.error, ...res.issues.map((i) => i.message)].filter(Boolean).join(" ") });
  }

  return (
    <article className="flex flex-col gap-4 rounded-control border border-line p-3">
      <div>
        <p className="flex flex-wrap items-center gap-2">
          <VerificationBadge status={d.verificationStatus} />
          <span className="font-mono text-micro text-ink-2">{REPORT_CATEGORY_LABEL[d.type] ?? d.type} · severity reported: {d.severityReported}</span>
          {d.isDemo && <DemoBadge />}
        </p>
        <h3 className="mt-1 text-body font-semibold text-ink">{d.title}</h3>
        <p className="mt-1 rounded-control border border-dashed border-line-strong bg-surface-2 p-2 text-small text-ink-2">
          <span className="block font-mono text-micro text-ink-3">{d.claimNote}</span>
          {d.description}
        </p>
        <div className="mt-1 flex flex-wrap gap-x-3">
          <Timestamp label="Claimed event time" iso={d.occurredAt} />
          <Timestamp label="Submitted" iso={d.reportedAt} />
          <span className="font-mono text-micro text-ink-3">Submitted by: {d.submittedBy === "public" ? "member of the public (not signed in)" : d.submittedBy === "demo_account" ? "a demo account" : "dataset"}</span>
          <span className="font-mono text-micro text-ink-3">Source: {d.source.name}</span>
        </div>
      </div>
      {d.location.lat !== null && d.location.lon !== null && (
        <div className="grid gap-3 md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
          <AreaPreview shapes={[]} points={[{ label: d.title, lat: d.location.lat, lon: d.location.lon, precisionM: d.location.precisionM }]} />
          <p className="text-small text-ink-2">
            {d.area?.name ?? "No area"} · {d.location.lat.toFixed(4)}, {d.location.lon.toFixed(4)} · stated uncertainty ±{d.location.precisionM ?? "?"} m. A reported point is not an incident boundary.
          </p>
        </div>
      )}
      <section>
        <h4 className="text-small font-semibold text-ink">Possible duplicates (hints, never merged automatically)</h4>
        {d.duplicateCandidates.length === 0 ? <p className="text-small text-ink-3">None found: no related report within the location uncertainty and 24 hours.</p> : (
          <ul className="mt-1 flex flex-col gap-1">
            {d.duplicateCandidates.map((c) => (
              <li key={c.id} className="text-small text-ink-2"><span className="text-ink">{c.title}</span> <VerificationBadge status={c.verificationStatus} /> <span className="block text-micro text-ink-3">{c.reasons.join(" · ")}</span></li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h4 className="text-small font-semibold text-ink">Related history within 15 km</h4>
        {d.relatedHistory.length === 0 ? <p className="text-small text-ink-3">No earlier verified or historical record of this category nearby in our sources. That is not the same as none.</p> : (
          <ul className="mt-1 flex flex-col gap-1">{d.relatedHistory.map((h) => <li key={h.id} className="text-small text-ink-2">{h.title} · {h.distanceKm} km · <Timestamp iso={h.occurredAt} dateOnly /></li>)}</ul>
        )}
      </section>
      <section>
        <h4 className="text-small font-semibold text-ink">Environmental context (Sachet estimates, not official warnings)</h4>
        {d.context.length === 0 ? <p className="text-small text-ink-3">No stored assessment for this hazard and area.</p> : (
          <ul className="mt-1 flex flex-col gap-1">{d.context.map((a) => <li key={a.id} className="flex flex-wrap items-center gap-2 text-small text-ink-2"><RiskBadge level={a.level as RiskLevel} /> {HAZARD_LABEL[a.hazardType]} <Timestamp label="Valid until" iso={a.validUntil} />{a.expired && <span className="font-mono text-micro text-warning">expired</span>}</li>)}</ul>
        )}
      </section>
      {d.verifications.length > 0 && (
        <section>
          <h4 className="text-small font-semibold text-ink">Decisions so far</h4>
          <ul className="mt-1 flex flex-col gap-1">{d.verifications.map((v, k) => <li key={k} className="text-small text-ink-2"><span className="font-medium text-ink">{VERIFICATION_LABEL[v.decision] ?? v.decision}</span> by {v.verifier} · <Timestamp iso={v.decidedAt} /> · “{v.reason}”</li>)}</ul>
        </section>
      )}
      {d.allowedDecisions.length > 0 ? (
        <form onSubmit={decide} className="flex flex-col gap-3 border-t border-line pt-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="v-decision">Decision</Label>
              <Select id="v-decision" value={decision} onChange={(e) => setDecision(e.target.value)}>
                <option value="">Choose…</option>
                {d.allowedDecisions.map((x) => <option key={x} value={x}>{x === "under_review" ? "Under review (request more information)" : VERIFICATION_LABEL[x] ?? x}</option>)}
              </Select>
            </div>
            {decision === "duplicate" && (
              <div>
                <Label htmlFor="v-dup">Original report</Label>
                <Select id="v-dup" value={dupOf} onChange={(e) => setDupOf(e.target.value)}>
                  <option value="">Choose…</option>
                  {d.duplicateCandidates.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                </Select>
              </div>
            )}
          </div>
          <div>
            <Label htmlFor="v-reason">Reason (required)</Label>
            <textarea id="v-reason" className={TEXTAREA} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} required />
          </div>
          <div>
            <Label htmlFor="v-refs">Evidence references (optional, one per line, no personal data)</Label>
            <textarea id="v-refs" className={TEXTAREA} rows={2} value={refs} onChange={(e) => setRefs(e.target.value)} />
          </div>
          <div><Button type="submit" variant="primary" disabled={busy}>Record decision</Button></div>
        </form>
      ) : (
        <p className="border-t border-line pt-3 text-small text-ink-3">
          {d.canVerify.allowed ? "This report's status is final in the MVP." : `You cannot record a decision: ${d.canVerify.reason}`}
        </p>
      )}
      {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-small text-ink" : "text-small text-danger"}>{msg.text}</p>}
      <p className="text-micro text-ink-3"><Link href="/alerts" className="text-accent underline-offset-2 hover:underline">Alert centre</Link>: only verified incidents can support an alert, and never automatically.</p>
    </article>
  );
}
