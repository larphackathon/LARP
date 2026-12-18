"use client";

import { useState } from "react";
import { Eraser, PenLine, Route as RouteIcon, ShieldAlert, Undo2 } from "lucide-react";
import { HAZARD_LABEL } from "@/core/sachet";
import { ROUTE_TEXT } from "@/core/sachet-map";
import type { RouteAssessment, RouteHazardSection } from "@/lib/sachet-map-types";
import { lineLengthKm, parseRouteText, ROUTE_LIMITS, routeIsOnePlace, type LonLat } from "@/services/geo/spatial";
import { Button } from "@/components/ui/button";
import { Label, Select } from "@/components/ui/controls";
import { ErrorState } from "@/components/ui/states";
import { DemoBadge, DemoNote } from "@/components/sachet/demo";
import { RiskBadge } from "@/components/sachet/risk-badge";
import { VerificationBadge } from "@/components/sachet/status";
import { Timestamp } from "@/components/sachet/timestamp";
import { RecordSymbol } from "./map-symbols";
import type { MapRecordType } from "@/core/sachet-map";

const STATUS_TEXT: Record<RouteHazardSection["status"], string> = {
  exposure_identified: "Potential exposure",
  nearby_context: "Nearby records only",
  no_records_in_sources: "No records near the route",
  insufficient_data: "Insufficient data",
};

/** Sends the route to the server (POST: a route does not fit in a URL). Nothing is stored. */
async function postRoute(coordinates: LonLat[], bufferKm: number): Promise<{ ok: true; data: RouteAssessment } | { ok: false; error: string }> {
  try {
    const res = await fetch("/api/sachet/route", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ coordinates, bufferKm }) });
    const body = await res.json().catch(() => null);
    if (!res.ok) return { ok: false, error: body?.error?.message ?? `The server answered ${res.status}.` };
    return { ok: true, data: body as RouteAssessment };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Request failed." };
  }
}

export interface RouteCheckProps {
  route: LonLat[];
  setRoute: (r: LonLat[]) => void;
  drawing: boolean;
  setDrawing: (on: boolean) => void;
}

/** Manual route drawing and its exposure result. Never names a route safe, never compares routes. */
export function RouteCheck({ route, setRoute, drawing, setDrawing }: RouteCheckProps) {
  const [bufferKm, setBufferKm] = useState<number>(ROUTE_LIMITS.defaultBufferKm);
  const [text, setText] = useState("");
  const [textError, setTextError] = useState<string | null>(null);
  const [state, setState] = useState<{ status: "idle" | "loading" } | { status: "error"; error: string } | { status: "ready"; data: RouteAssessment }>({ status: "idle" });

  const run = async () => {
    setDrawing(false);
    setState({ status: "loading" });
    const r = await postRoute(route, bufferKm);
    setState(r.ok ? { status: "ready", data: r.data } : { status: "error", error: r.error });
  };
  const useText = () => {
    const p = parseRouteText(text);
    if (!p.ok) return setTextError(p.reason);
    setTextError(null);
    setRoute(p.coordinates);
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="rounded-control border border-line bg-surface-2/60 px-3 py-2 text-small text-ink-2">
        <span className="font-medium text-ink">Manual route.</span> {ROUTE_TEXT.method.replace("Manual route: ", "")} {ROUTE_TEXT.roads}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant={drawing ? "primary" : "secondary"} size="sm" aria-pressed={drawing} onClick={() => setDrawing(!drawing)}>
          <PenLine className="size-3.5" aria-hidden="true" />
          {drawing ? "Drawing: click the map to add points" : "Draw on the map"}
        </Button>
        <Button size="sm" onClick={() => setRoute(route.slice(0, -1))} disabled={!route.length}>
          <Undo2 className="size-3.5" aria-hidden="true" /> Undo point
        </Button>
        <Button
          size="sm"
          onClick={() => {
            setRoute([]);
            setState({ status: "idle" });
          }}
          disabled={!route.length}
        >
          <Eraser className="size-3.5" aria-hidden="true" /> Clear
        </Button>
      </div>
      <p className="font-mono text-micro text-ink-3" aria-live="polite">
        {route.length} point{route.length === 1 ? "" : "s"}
        {route.length > 1 ? ` · ${lineLengthKm(route).toFixed(1)} km of straight lines` : route.length === 1 ? " · add at least one more" : ""}
      </p>
      {routeIsOnePlace(route) && (
        <p className="text-small text-danger" role="alert">
          Start and end are the same place. Pick a different end point to check a route.
        </p>
      )}
      <details className="rounded-control border border-line px-3 py-2">
        <summary className="cursor-pointer text-small text-ink-2">Type the points instead (keyboard alternative)</summary>
        <Label htmlFor="route-text" className="mt-2">
          One point per line as latitude, longitude
        </Label>
        <textarea
          id="route-text"
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"27.59, 84.35\n27.59, 84.60"}
          className="w-full rounded-control border border-line-strong bg-surface p-2 font-mono text-small text-ink"
          aria-invalid={!!textError}
          aria-describedby={textError ? "route-text-error" : undefined}
        />
        {textError && (
          <p id="route-text-error" className="text-micro text-danger">
            {textError}
          </p>
        )}
        <Button size="sm" className="mt-1" onClick={useText}>
          Use these points
        </Button>
      </details>
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-40">
          <Label htmlFor="route-buffer">Buffer around the line</Label>
          <Select id="route-buffer" value={String(bufferKm)} onChange={(e) => setBufferKm(Number(e.target.value))}>
            {[0.5, 1, 2, 5].map((k) => (
              <option key={k} value={k}>
                {k} km
              </option>
            ))}
          </Select>
        </div>
        <Button variant="primary" onClick={run} disabled={route.length < 2 || routeIsOnePlace(route) || state.status === "loading"}>
          <RouteIcon className="size-4" aria-hidden="true" />
          {state.status === "loading" ? "Checking…" : "Check exposure along this route"}
        </Button>
      </div>
      {state.status === "error" && (
        <ErrorState title="The route could not be checked" compact>
          {state.error}
        </ErrorState>
      )}
      {state.status === "ready" && <RouteResult r={state.data} />}
    </div>
  );
}

function RouteResult({ r }: { r: RouteAssessment }) {
  return (
    <div className="flex flex-col gap-3" aria-live="polite">
      <div role="status" className="rounded-control border border-line-strong bg-surface-2/60 p-3">
        <p className="flex items-start gap-2 text-body font-semibold text-ink">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-ink-2" aria-hidden="true" />
          {r.overall.text}
        </p>
        <p className="mt-1 text-small text-ink-2">{r.noGuarantee}</p>
      </div>
      <dl className="grid grid-cols-2 gap-2 text-small">
        <div>
          <dt className="font-mono text-micro text-ink-3">Length</dt>
          <dd className="text-ink">{r.overview.lengthKm} km ({r.overview.points} points)</dd>
        </div>
        <div>
          <dt className="font-mono text-micro text-ink-3">Buffer</dt>
          <dd className="text-ink">
            {r.overview.bufferKm} km · context to {r.overview.nearbyKm} km
          </dd>
        </div>
        <div className="col-span-2">
          <dt className="font-mono text-micro text-ink-3">Districts along the route</dt>
          <dd className="text-ink-2">
            {r.overview.districts.map((d, i) => (
              <span key={`${d.id}-${i}`} className="mr-2 inline-block">
                {d.name ?? "Outside known districts"} <span className="font-mono text-micro text-ink-3">(km {d.fromKm.toFixed(1)}–{d.toKm.toFixed(1)})</span>
              </span>
            ))}
          </dd>
        </div>
      </dl>
      {r.hasDemo && <DemoNote>Some records or assessments below are fictional DEMO data.</DemoNote>}
      <ul className="flex flex-col gap-2">
        {r.hazards.map((h) => (
          <li key={h.hazard} className="rounded-control border border-line p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-small font-semibold text-ink">{HAZARD_LABEL[h.hazard] ?? h.hazard}</span>
              <span className="rounded-badge border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-micro text-ink-2">{STATUS_TEXT[h.status]}</span>
            </div>
            <p className="mt-1 text-small text-ink-2">{h.summary}</p>
            {h.records.length > 0 && (
              <ul className="mt-2 flex flex-col gap-1.5">
                {h.records.map((x) => (
                  <li key={x.id} className="text-micro text-ink-2">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <RecordSymbol type={x.recordType as MapRecordType} demo={x.isDemo} size={14} />
                      <span className="text-small text-ink">{x.title}</span>
                      <VerificationBadge status={x.verificationStatus} />
                      {x.isDemo && <DemoBadge />}
                    </span>
                    <span className="block">
                      {x.recordTypeLabel} · {x.exposureText} · {x.distanceKm} km from the line, about km {x.alongKm.toFixed(1)} of the route
                      {x.precisionM ? ` · location ±${x.precisionM} m` : " · location precision unknown"}
                    </span>
                    <span className="flex flex-wrap gap-x-3">
                      <Timestamp label={x.time.label} iso={x.time.iso} />
                      <span className="font-mono text-ink-3">Source: {x.source.name}</span>
                    </span>
                    {x.historical && <span className="block text-ink-3">Historical record: context, not a current event.</span>}
                  </li>
                ))}
              </ul>
            )}
            {h.assessments.length > 0 && (
              <div className="mt-2">
                <p className="font-mono text-micro text-ink-3">Latest stored assessments for districts on the route</p>
                <ul className="mt-0.5 flex flex-col gap-1">
                  {h.assessments.map((a) => (
                    <li key={a.assessmentId} className="flex flex-wrap items-center gap-2 text-micro text-ink-2">
                      <RiskBadge level={a.level} short />
                      <span>{a.areaName}</span>
                      {a.levelLabel.includes("DEMO") && <DemoBadge />}
                      <Timestamp label="Assessed" iso={a.assessedAt} />
                      {a.expired && <span className="rounded-badge border border-warning/40 px-1 font-mono text-warning">Expired: not current</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {h.notAssessed.length > 0 && <p className="mt-1 text-micro text-ink-3">Not assessed yet: {h.notAssessed.join(", ")}. Use the place check to assess them.</p>}
            {h.evidence.length > 0 && (
              <ul className="mt-1 flex flex-col gap-0.5">
                {h.evidence.map((e) => (
                  <li key={e.id} className="text-micro text-ink-3">
                    Stored input, {e.areaName}: {e.indicator} {e.value ?? "unavailable"} {e.unit} ({e.kind}) · {e.freshnessLabel}
                    {!e.usableAsCurrent && " · not used as current"} · {e.source}
                  </li>
                ))}
              </ul>
            )}
            {h.missing.length > 0 && <p className="mt-1 text-micro text-ink-3">Missing: {h.missing.join("; ")}.</p>}
          </li>
        ))}
      </ul>
      {r.unmappedRecords.length > 0 && (
        <div>
          <p className="text-small font-medium text-ink">Records without a location in districts on the route</p>
          <ul className="list-disc pl-4 text-micro text-ink-2">
            {r.unmappedRecords.map((u) => (
              <li key={u.id}>
                {u.title} ({u.area}): {u.reason}
                {u.isDemo && " · DEMO"}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <p className="text-small font-medium text-ink">Limits of this check</p>
        <ul className="list-disc pl-4 text-micro text-ink-2">
          {r.limitations.map((l) => (
            <li key={l}>{l}</li>
          ))}
          <li>{r.comparison.reason}</li>
        </ul>
      </div>
      <p className="font-mono text-micro text-ink-3">
        {r.notice} <Timestamp label="Checked" iso={r.assessedAt} />
      </p>
    </div>
  );
}
