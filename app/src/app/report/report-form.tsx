"use client";

import { useState } from "react";
import Link from "next/link";
import { Crosshair, Send } from "lucide-react";
import { REPORT_CATEGORY_LABEL } from "@/core/sachet";
import { localToIso, sendJson } from "@/lib/sachet-client";
import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { Label, Select, TextInput } from "@/components/ui/controls";
import { DemoNote } from "@/components/sachet/demo";
import { VerificationBadge } from "@/components/sachet/status";
import { SessionBar, useSession } from "@/components/sachet/governance/session";

export const TEXTAREA =
  "w-full rounded-control border border-line-strong bg-surface px-2.5 py-2 text-body text-ink placeholder:text-ink-3 hover:border-ink-3 focus-visible:border-accent aria-[invalid=true]:border-danger";

const PRECISIONS = [
  { m: 100, label: "Within about 100 m" },
  { m: 500, label: "Within about 500 m" },
  { m: 1000, label: "Within about 1 km" },
  { m: 5000, label: "Within about 5 km" },
];

/**
 * Public report form. The report is stored unverified and hidden from public lists until a verifier decides.
 * Nothing is sent to any outside service: device location is read only in the browser and posted to Sachet.
 */
export function ReportForm() {
  const session = useSession();
  const [f, setF] = useState({ category: "wildlife", title: "", description: "", lat: "", lon: "", precisionM: "500", occurredAt: "", severity: "unknown" });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ id: string; area: { name: string } } | null>(null);
  const [error, setError] = useState<{ text: string; issues: { path?: string; message: string }[] } | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  function useDevice() {
    if (!navigator.geolocation) return setError({ text: "This browser cannot share its location. Type the coordinates instead.", issues: [] });
    navigator.geolocation.getCurrentPosition(
      (p) => setF((x) => ({ ...x, lat: p.coords.latitude.toFixed(4), lon: p.coords.longitude.toFixed(4), precisionM: String(PRECISIONS.find((o) => o.m >= p.coords.accuracy)?.m ?? 5000) })),
      () => setError({ text: "Location permission was not given. Type the coordinates instead.", issues: [] }),
      { enableHighAccuracy: false, timeout: 10_000 },
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const r = await sendJson<{ id: string; area: { name: string } }>("/api/sachet/reports", "POST", {
      category: f.category,
      title: f.title,
      description: f.description,
      lat: Number(f.lat),
      lon: Number(f.lon),
      precisionM: Number(f.precisionM),
      severity: f.severity,
      ...(f.occurredAt ? { occurredAt: localToIso(f.occurredAt) } : {}),
    });
    setBusy(false);
    if (r.ok) {
      setResult(r.data);
      setF({ ...f, title: "", description: "" });
    } else setError({ text: r.error ?? "The report could not be submitted.", issues: r.issues });
  }

  const issueFor = (k: string) => error?.issues.find((i) => i.path === k)?.message;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Panel id="report-form" title="What did you see?" description="Hazards only: wildlife, flood, landslide, fire, smoke, heavy rain or another environmental hazard. Sachet does not accept reports about people, crowds or unrest.">
        <SessionBar session={session} className="mb-4" />
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="r-category">Category</Label>
              <Select id="r-category" value={f.category} onChange={set("category")}>
                {Object.entries(REPORT_CATEGORY_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="r-severity">How serious does it look?</Label>
              <Select id="r-severity" value={f.severity} onChange={set("severity")}>
                <option value="unknown">Not sure</option>
                <option value="minor">Minor</option>
                <option value="moderate">Moderate</option>
                <option value="severe">Severe</option>
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="r-title">Short title</Label>
            <TextInput id="r-title" value={f.title} onChange={set("title")} maxLength={120} required aria-invalid={Boolean(issueFor("title"))} aria-describedby="r-title-err" />
            {issueFor("title") && <p id="r-title-err" className="mt-1 text-small text-danger">{issueFor("title")}</p>}
          </div>
          <div>
            <Label htmlFor="r-description">What happened?</Label>
            <textarea id="r-description" className={TEXTAREA} rows={4} value={f.description} onChange={set("description")} maxLength={1500} required aria-invalid={Boolean(issueFor("description"))} aria-describedby="r-description-help" />
            <p id="r-description-help" className="mt-1 text-small text-ink-3">
              Describe the hazard only. Do not include names, phone numbers, email addresses or other personal details.
            </p>
          </div>
          <fieldset className="grid gap-4 sm:grid-cols-3">
            <legend className="mb-1 text-small font-medium text-ink-2">Where (a point in Nepal)</legend>
            <div>
              <Label htmlFor="r-lat">Latitude</Label>
              <TextInput id="r-lat" inputMode="decimal" value={f.lat} onChange={set("lat")} placeholder="27.6766" required aria-invalid={Boolean(issueFor("lat"))} />
            </div>
            <div>
              <Label htmlFor="r-lon">Longitude</Label>
              <TextInput id="r-lon" inputMode="decimal" value={f.lon} onChange={set("lon")} placeholder="84.4333" required aria-invalid={Boolean(issueFor("lon"))} />
            </div>
            <div>
              <Label htmlFor="r-precision">How exact is this point?</Label>
              <Select id="r-precision" value={f.precisionM} onChange={set("precisionM")}>
                {PRECISIONS.map((p) => (
                  <option key={p.m} value={p.m}>{p.label}</option>
                ))}
              </Select>
            </div>
          </fieldset>
          <div className="flex flex-wrap items-end gap-4">
            <Button onClick={useDevice}>
              <Crosshair className="size-4" aria-hidden="true" />
              Use this device&apos;s location
            </Button>
            <div className="min-w-[14rem]">
              <Label htmlFor="r-when">When it happened (optional, your device&apos;s time)</Label>
              <TextInput id="r-when" type="datetime-local" value={f.occurredAt} onChange={set("occurredAt")} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="primary" disabled={busy}>
              <Send className="size-4" aria-hidden="true" />
              Submit report
            </Button>
            <span className="text-small text-ink-3">Reports stay unverified until a verifier checks them.</span>
          </div>
          {error && (
            <div role="alert" className="rounded-control border border-danger/35 bg-danger-soft p-3 text-small text-ink">
              <p className="font-medium">{error.text}</p>
              {error.issues.length > 0 && (
                <ul className="mt-1 list-disc pl-5 text-ink-2">
                  {error.issues.map((i, k) => (
                    <li key={k}>{i.path ? `${i.path}: ` : ""}{i.message}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {result && (
            <div role="status" className="rounded-control border border-line bg-surface-2 p-3 text-small text-ink">
              <p className="flex flex-wrap items-center gap-2 font-medium">
                Report received for {result.area.name}. <VerificationBadge status="unverified" />
              </p>
              <p className="mt-1 text-ink-2">
                Reference <span className="font-mono">{result.id}</span>. It is not shown publicly until a verifier decides, and it can never become an alert on its own.
              </p>
            </div>
          )}
        </form>
      </Panel>
      <Panel id="report-privacy" title="What happens to a report">
        <ol className="flex list-decimal flex-col gap-2 pl-5 text-small text-ink-2">
          <li>Sachet checks the point is inside one of Nepal&apos;s districts and stores the report as <span className="font-medium text-ink">unverified</span>.</li>
          <li>A demo verifier for that area reviews it, looks for duplicates and records a decision with a reason.</li>
          <li>Only a verified incident can support an alert, and every alert needs a separate approver. Alerts are simulated: nothing is sent.</li>
        </ol>
        <p className="mt-3 text-small text-ink-2">
          No contact details are collected. Your IP address is used only for rate limiting in server memory and is not stored. Nothing is sent to an outside service.
        </p>
        <DemoNote className="mt-3">This is a prototype. For a real emergency, contact local authorities.</DemoNote>
        <p className="mt-3 text-small">
          <Link href="/incidents" className="text-accent underline-offset-2 hover:underline">See verified incidents</Link>
        </p>
      </Panel>
    </div>
  );
}
