"use client";

import { useMemo, useState } from "react";
import { Save } from "lucide-react";
import { ALERT_PREVIEW_PREFIX, DEMO_MODE_NOTICE, HAZARD_LABEL, NO_APPROVED_ACTION_TEXT, REPORT_TO_HAZARDS, TIER_LABEL, type RiskLevel } from "@/core/sachet";
import { useApi } from "@/lib/use-api";
import { isoToLocal, localToIso, sendJson } from "@/lib/sachet-client";
import type { AreasResponse, AssessmentsResponse, IncidentsResponse, SafetyActionsResponse } from "@/lib/sachet-types";
import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { Label, Select, TextInput } from "@/components/ui/controls";
import { DemoModeBanner } from "@/components/sachet/demo";
import { RiskBadge } from "@/components/sachet/risk-badge";
import { IssueList } from "@/components/sachet/governance/issues";
import { TEXTAREA } from "../report/report-form";

const HAZARDS = ["rain", "flood", "landslide", "air_quality", "fire", "wildlife", "heat", "other_environmental"] as const;
const TIERS = ["advisory", "watch", "warning"] as const;

interface Content {
  hazardType: string;
  tier: string;
  title: string;
  message: string;
  effectiveAt: string | null;
  expiresAt: string;
  supersedesId: string | null;
  targets: string[];
  actions: string[];
  evidence: { incidents: string[]; assessments: string[] };
}

/**
 * Draft or edit an alert. Only verified incidents are offered as evidence, only cited library actions as
 * guidance. The server validates everything again (scope, evidence, tier, geography) on submit.
 */
export function AlertForm({ editing, supersedesId, onDone }: { editing?: { id: string; content: Content }; supersedesId?: string; onDone: (id?: string) => void }) {
  const c = editing?.content;
  const [f, setF] = useState(() => ({
    hazardType: c?.hazardType ?? "wildlife",
    tier: c?.tier ?? "advisory",
    title: c?.title ?? "",
    message: c?.message ?? "",
    targets: c?.targets ?? ([] as string[]),
    incidentIds: c?.evidence.incidents ?? ([] as string[]),
    assessmentIds: c?.evidence.assessments ?? ([] as string[]),
    actionIds: c?.actions ?? ([] as string[]),
    effectiveAt: isoToLocal(c?.effectiveAt),
    expiresAt: isoToLocal(c?.expiresAt) || isoToLocal(new Date(Date.now() + 12 * 3_600_000).toISOString()),
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; issues: { message: string; path?: string }[] } | null>(null);
  const areas = useApi<AreasResponse>("/api/sachet/areas?level=district");
  const incidents = useApi<IncidentsResponse>("/api/sachet/incidents?status=verified&limit=100", { fresh: true });
  const assessments = useApi<AssessmentsResponse>("/api/sachet/assessments?latest=true&limit=50", { fresh: true });
  const actions = useApi<SafetyActionsResponse>(`/api/sachet/safety-actions?hazard=${f.hazardType}`, { fresh: true });

  const toggle = (k: "targets" | "incidentIds" | "assessmentIds" | "actionIds", id: string) =>
    setF((x) => ({ ...x, [k]: x[k].includes(id) ? x[k].filter((v) => v !== id) : [...x[k], id] }));
  const relevantIncidents = (incidents.data?.incidents ?? []).filter((i) => (REPORT_TO_HAZARDS[i.type] ?? []).includes(f.hazardType));
  const relevantAssessments = (assessments.data?.assessments ?? []).filter((a) => a.hazardType === f.hazardType);
  const targetNames = (areas.data?.areas ?? []).filter((a) => f.targets.includes(a.id)).map((a) => a.name);
  const preview = useMemo(
    () => [ALERT_PREVIEW_PREFIX, `${TIER_LABEL[f.tier]} · ${HAZARD_LABEL[f.hazardType]}`, f.title || "(title)", f.message || "(message)", `Area: ${targetNames.join(", ") || "(none)"}`, f.actionIds.length ? `${f.actionIds.length} cited safety action(s)` : NO_APPROVED_ACTION_TEXT, DEMO_MODE_NOTICE].join("\n"),
    [f, targetNames],
  );

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const expiresAt = localToIso(f.expiresAt);
    if (!expiresAt) return setError({ text: "An expiry time is required.", issues: [] });
    const body = {
      hazardType: f.hazardType,
      tier: f.tier,
      title: f.title,
      message: f.message,
      targets: f.targets,
      incidentIds: f.incidentIds,
      assessmentIds: f.assessmentIds,
      actionIds: f.actionIds.filter((id) => (actions.data?.actions ?? []).some((a) => a.id === id)),
      effectiveAt: localToIso(f.effectiveAt),
      expiresAt,
      ...(editing ? {} : { supersedesId: supersedesId ?? null }),
    };
    setBusy(true);
    const r = editing ? await sendJson(`/api/sachet/alerts/${editing.id}`, "PATCH", body) : await sendJson<{ id: string }>("/api/sachet/alerts", "POST", body);
    setBusy(false);
    if (r.ok) onDone(editing ? editing.id : (r.data as { id: string }).id);
    else setError({ text: r.error ?? "The draft could not be saved.", issues: r.issues });
  }

  return (
    <Panel id="alert-form" title={editing ? "Edit draft alert" : supersedesId ? "Draft a replacement alert" : "Draft a demonstration alert"} description="Saved as a draft. It needs your submission and a different approver before any simulated delivery.">
      <form onSubmit={save} className="flex flex-col gap-4" noValidate>
        <DemoModeBanner />
        {supersedesId && <p className="text-small text-ink-2">This replaces alert <span className="font-mono">{supersedesId}</span>. When the replacement&apos;s simulated delivery succeeds, the old alert is cleared or cancelled.</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="a-hazard">Hazard category</Label>
            <Select id="a-hazard" value={f.hazardType} onChange={(e) => setF({ ...f, hazardType: e.target.value, incidentIds: [], assessmentIds: [], actionIds: [] })}>
              {HAZARDS.map((h) => <option key={h} value={h}>{HAZARD_LABEL[h]}</option>)}
            </Select>
          </div>
          <div>
            <Label htmlFor="a-tier">Alert tier</Label>
            <Select id="a-tier" value={f.tier} onChange={(e) => setF({ ...f, tier: e.target.value })}>
              {TIERS.map((x) => <option key={x} value={x}>{TIER_LABEL[x]}</option>)}
            </Select>
          </div>
        </div>
        <div>
          <Label htmlFor="a-title">Title</Label>
          <TextInput id="a-title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={140} required />
        </div>
        <div>
          <Label htmlFor="a-message">Message (describe the situation; instructions come only from the safety library)</Label>
          <textarea id="a-message" className={TEXTAREA} rows={3} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} maxLength={1000} required />
        </div>
        <fieldset>
          <legend className="mb-1 text-small font-medium text-ink-2">Target districts (aggregate demo audience; your scope is enforced by the server)</legend>
          <div className="max-h-44 overflow-y-auto rounded-control border border-line p-2">
            <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
              {(areas.data?.areas ?? []).map((a) => (
                <label key={a.id} className="flex items-center gap-2 text-small text-ink-2">
                  <input type="checkbox" checked={f.targets.includes(a.id)} onChange={() => toggle("targets", a.id)} />
                  {a.name}
                </label>
              ))}
            </div>
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-1 text-small font-medium text-ink-2">Supporting verified incidents ({HAZARD_LABEL[f.hazardType]})</legend>
          {relevantIncidents.length === 0 ? (
            <p className="text-small text-ink-3">No verified incident for this hazard. Unverified reports can never support an alert.</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {relevantIncidents.map((i) => (
                <li key={i.id}>
                  <label className="flex items-start gap-2 text-small text-ink-2">
                    <input type="checkbox" className="mt-1" checked={f.incidentIds.includes(i.id)} onChange={() => toggle("incidentIds", i.id)} />
                    <span>{i.title} <span className="font-mono text-micro text-ink-3">{i.area?.name ?? ""}</span></span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </fieldset>
        <fieldset>
          <legend className="mb-1 text-small font-medium text-ink-2">Supporting risk assessments (Sachet estimates)</legend>
          {relevantAssessments.length === 0 ? (
            <p className="text-small text-ink-3">No stored assessment for this hazard.</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {relevantAssessments.map((a) => (
                <li key={a.id}>
                  <label className="flex flex-wrap items-center gap-2 text-small text-ink-2">
                    <input type="checkbox" checked={f.assessmentIds.includes(a.id)} onChange={() => toggle("assessmentIds", a.id)} />
                    <RiskBadge level={a.level as RiskLevel} />
                    <span>{a.area?.name ?? "Point"}</span>
                    {a.expired && <span className="font-mono text-micro text-warning">expired (stale)</span>}
                  </label>
                </li>
              ))}
            </ul>
          )}
        </fieldset>
        <fieldset>
          <legend className="mb-1 text-small font-medium text-ink-2">Approved safety actions (curated, cited)</legend>
          {(actions.data?.actions ?? []).length === 0 ? (
            <p className="text-small text-ink-3">{NO_APPROVED_ACTION_TEXT}</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {actions.data!.actions.map((a) => (
                <li key={a.id}>
                  <label className="flex items-start gap-2 text-small text-ink-2">
                    <input type="checkbox" className="mt-1" checked={f.actionIds.includes(a.id)} onChange={() => toggle("actionIds", a.id)} />
                    <span>{a.text} <span className="text-micro text-ink-3">({a.source.title})</span></span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="a-effective">Effective from (optional, device time)</Label>
            <TextInput id="a-effective" type="datetime-local" value={f.effectiveAt} onChange={(e) => setF({ ...f, effectiveAt: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="a-expires">Expires (required, device time)</Label>
            <TextInput id="a-expires" type="datetime-local" value={f.expiresAt} onChange={(e) => setF({ ...f, expiresAt: e.target.value })} required />
          </div>
        </div>
        <div>
          <p className="mb-1 text-small font-medium text-ink-2">Preview</p>
          <pre className="whitespace-pre-wrap break-words rounded-control border border-warning/40 bg-surface-2 p-3 font-mono text-small text-ink">{preview}</pre>
        </div>
        {error && (
          <div role="alert" className="rounded-control border border-danger/35 bg-danger-soft p-3 text-small text-ink">
            <p className="font-medium">{error.text}</p>
            {error.issues.length > 0 && <IssueList className="mt-2" issues={error.issues.map((i) => ({ message: i.path ? `${i.path}: ${i.message}` : i.message, severity: "block" }))} />}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" disabled={busy}>
            <Save className="size-4" aria-hidden="true" />
            {editing ? "Save draft" : "Create draft"}
          </Button>
          <Button onClick={() => onDone()} disabled={busy}>Cancel</Button>
        </div>
      </form>
    </Panel>
  );
}
