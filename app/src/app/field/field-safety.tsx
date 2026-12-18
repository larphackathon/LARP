"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { BookOpenCheck, ChevronDown, Info, LocateFixed, MapPinned, Shield } from "lucide-react";
import { FIELD_TEXT } from "@/core/sachet-map";
import { useApi } from "@/lib/use-api";
import type { AreasResponse } from "@/lib/sachet-types";
import type { FieldCard, FieldView } from "@/lib/sachet-map-types";
import { parseCoordinates } from "@/services/geo/geometry";
import { Button } from "@/components/ui/button";
import { PanelSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { DemoBadge, DemoNote } from "@/components/sachet/demo";
import { RiskGlyph } from "@/components/sachet/risk-badge";
import { Timestamp } from "@/components/sachet/timestamp";
import { cn } from "@/lib/cn";

type Place = { area: string } | { lat: number; lon: number };

/**
 * Field Safety: mobile-first, plain words, large touch targets. Hazard information and precautions are
 * separate blocks. Location is optional, rounded to about 1 km in the browser, and never stored.
 */
export function FieldSafety() {
  const params = useSearchParams();
  const areas = useApi<AreasResponse>("/api/sachet/areas");
  const [place, setPlace] = useState<Place | null>(() => {
    const area = params.get("area");
    const p = parseCoordinates(`${params.get("lat") ?? ""}, ${params.get("lon") ?? ""}`);
    return area && /^[0-9a-f-]{36}$/i.test(area) ? { area } : p ? { lat: Math.round(p.lat * 100) / 100, lon: Math.round(p.lon * 100) / 100 } : null;
  });
  const [geo, setGeo] = useState<"asking" | "denied" | "unavailable" | null>(null);

  // A shareable link for an area; a personal position is never put in the address bar
  useEffect(() => {
    const u = new URL(location.href);
    for (const k of ["area", "lat", "lon"]) u.searchParams.delete(k);
    if (place && "area" in place) u.searchParams.set("area", place.area);
    history.replaceState(history.state, "", u);
  }, [place]);

  const groups = useMemo(() => {
    const list = areas.data?.areas ?? [];
    const provinces = list.filter((a) => a.level === "province");
    return provinces.map((p) => ({ province: p, districts: list.filter((d) => d.level === "district" && d.parentId === p.id) }));
  }, [areas.data]);

  const askLocation = () => {
    if (!("geolocation" in navigator)) return setGeo("unavailable");
    setGeo("asking");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeo(null);
        setPlace({ lat: Math.round(pos.coords.latitude * 100) / 100, lon: Math.round(pos.coords.longitude * 100) / 100 });
      },
      (err) => setGeo(err.code === err.PERMISSION_DENIED ? "denied" : "unavailable"),
      { enableHighAccuracy: false, maximumAge: 600_000, timeout: 15_000 },
    );
  };

  const qs = place ? ("area" in place ? `area=${place.area}` : `lat=${place.lat}&lon=${place.lon}`) : null;
  const field = useApi<FieldView>(qs ? `/api/sachet/field?${qs}` : null);

  return (
    <div className="flex flex-col gap-6 text-body">
      <section aria-labelledby="choose-title" className="rounded-panel border border-line bg-surface p-4">
        <h2 id="choose-title" className="text-h3 font-semibold text-ink">
          1. Choose your area
        </h2>
        <label htmlFor="field-district" className="mt-3 block text-body font-medium text-ink">
          District
        </label>
        {areas.status === "error" ? (
          <ErrorState title="The district list could not load" onRetry={areas.retry} compact className="mt-2">
            {areas.error}
          </ErrorState>
        ) : (
          <select
            id="field-district"
            className="mt-1 h-12 w-full rounded-control border border-line-strong bg-surface px-3 text-body text-ink"
            value={place && "area" in place ? place.area : ""}
            onChange={(e) => e.target.value && setPlace({ area: e.target.value })}
            disabled={!areas.data}
          >
            <option value="">{areas.data ? "Select a district…" : "Loading districts…"}</option>
            {groups.map((g) => (
              <optgroup key={g.province.id} label={g.province.name}>
                {g.districts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name.replace(/ District$/, "")}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        )}
        <p className="mt-3 text-small text-ink-2">Or, if you prefer:</p>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <Button className="h-12 justify-center text-body" onClick={askLocation} disabled={geo === "asking"}>
            <LocateFixed className="size-5" aria-hidden="true" />
            {geo === "asking" ? "Waiting for permission…" : "Use my location (optional)"}
          </Button>
          <Link href="/map" className="inline-flex h-12 items-center justify-center gap-2 rounded-control border border-line-strong bg-surface px-3.5 text-body font-medium text-ink hover:bg-surface-2">
            <MapPinned className="size-5" aria-hidden="true" /> Pick a point on the map
          </Link>
        </div>
        <p className="mt-2 text-small text-ink-3" aria-live="polite">
          Your location is only used if you press the button and your phone asks you first. It is rounded to about 1 km, used for this check only, and not stored.
          {geo === "denied" && <span className="block text-warning">Location was not shared. Choose your district above instead.</span>}
          {geo === "unavailable" && <span className="block text-warning">Location is not available on this device. Choose your district above instead.</span>}
        </p>
      </section>

      {!place ? (
        <EmptyState title="No area chosen yet" icon={Info}>
          Choose a district to see what Sachet knows about rain, rivers, landslides, wildlife and air there.
        </EmptyState>
      ) : field.status === "error" ? (
        <ErrorState title="The field check could not run" onRetry={field.retry}>
          {field.error}
        </ErrorState>
      ) : !field.data || field.status === "loading" ? (
        <div aria-busy="true">
          <p role="status" className="mb-2 text-small text-ink-3">
            Checking the latest information…
          </p>
          <PanelSkeleton lines={6} />
        </div>
      ) : (
        <FieldResult v={field.data} />
      )}

      <section aria-labelledby="limits-title" className="rounded-panel border border-line bg-surface-2/60 p-4">
        <h2 id="limits-title" className="flex items-center gap-2 text-h3 font-semibold text-ink">
          <Shield className="size-5 text-ink-2" aria-hidden="true" /> What this page cannot do
        </h2>
        <ul className="mt-2 list-disc pl-5 text-body text-ink-2">
          <li>{FIELD_TEXT.scope}</li>
          <li>{FIELD_TEXT.wildlife}</li>
          <li>It cannot guarantee that a field or work site is safe, or that nothing will happen.</li>
          <li>{FIELD_TEXT.authorities}</li>
          <li>Alerts in Sachet are demonstrations only. No message is sent to anyone.</li>
        </ul>
      </section>
    </div>
  );
}

function FieldResult({ v }: { v: FieldView }) {
  return (
    <div className="flex flex-col gap-4" aria-live="polite">
      <section aria-labelledby="where-title" className="rounded-panel border border-line bg-surface p-4">
        <h2 id="where-title" className="text-h3 font-semibold text-ink">
          2. What Sachet knows for {v.place.areaName.replace(/ District$/, "")}
        </h2>
        <p className="mt-1 text-body text-ink-2">{v.place.description}</p>
        <p className="mt-2 text-body text-ink">{v.summary}</p>
        <p className="mt-1 text-small text-ink-3">{FIELD_TEXT.notPersonal}</p>
        <div className="mt-2 flex flex-wrap gap-x-3">
          <Timestamp label="Checked" iso={v.assessedAt} />
          <span className="font-mono text-micro text-ink-3">{v.notice}</span>
        </div>
      </section>
      {v.hasDemo && <DemoNote>Some information below comes from fictional DEMO records and describes no real event.</DemoNote>}
      <ul className="flex flex-col gap-4">
        {v.cards.map((c) => (
          <FieldCardView key={c.hazard} c={c} />
        ))}
      </ul>
      {v.notCovered.length > 0 && (
        <section aria-labelledby="nc-title" className="rounded-panel border border-dashed border-line-strong p-4">
          <h3 id="nc-title" className="text-body font-semibold text-ink">
            Not covered yet
          </h3>
          <ul className="mt-1 list-disc pl-5 text-small text-ink-2">
            {v.notCovered.map((n) => (
              <li key={n.hazard}>
                <span className="font-medium text-ink">{n.title}:</span> {n.reason}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function FieldCardView({ c }: { c: FieldCard }) {
  const none = c.level === "insufficient_data";
  return (
    <li className="rounded-panel border border-line bg-surface">
      <div className="p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-h3 font-semibold text-ink">{c.title}</h3>
          {c.isDemo && <DemoBadge />}
          {c.expired && <span className="rounded-badge border border-warning/40 px-1.5 font-mono text-micro text-warning">Out of date</span>}
        </div>
        <p className={cn("mt-2 flex items-center gap-2 text-body font-semibold", none ? "text-ink-2" : "text-ink")}>
          <RiskGlyph level={c.level} size={20} />
          {c.status}
        </p>
        <p className="mt-0.5 text-small text-ink-3">{c.meaning}</p>

        <h4 className="mt-3 text-small font-semibold text-ink">What we know</h4>
        <p className="text-body text-ink-2">{c.whatWeKnow}</p>
        <dl className="mt-2 grid grid-cols-1 gap-1 text-small sm:grid-cols-2">
          <div>
            <dt className="font-medium text-ink">Information type</dt>
            <dd className="text-ink-2">{c.evidenceType}</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">When</dt>
            <dd>{c.when ? <Timestamp label={c.when.label} iso={c.when.iso} className="text-small" /> : "Not recorded"}</dd>
          </div>
        </dl>
        <h4 className="mt-3 text-small font-semibold text-ink">Why it can matter outdoors</h4>
        <p className="text-small text-ink-2">
          {c.why.text}
          {c.why.source && (
            <>
              {" "}
              <a href={c.why.source.url} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">
                Source: {c.why.source.title}
              </a>
            </>
          )}
        </p>
        <details className="group mt-3">
          <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1 text-small font-medium text-accent [&::-webkit-details-marker]:hidden">
            What is uncertain
            <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <ul className="list-disc pl-5 text-small text-ink-2">
            {c.uncertainty.map((u) => (
              <li key={u}>{u}</li>
            ))}
          </ul>
          <Timestamp label={c.expired ? "Out of date since" : "Valid until"} iso={c.validUntil} className="mt-1 block" />
        </details>
      </div>
      <div className="border-t border-line bg-surface-2/50 p-4">
        <h4 className="flex items-center gap-2 text-small font-semibold text-ink">
          <BookOpenCheck className="size-4 text-ink-2" aria-hidden="true" /> Precautions
        </h4>
        {c.guidance.length ? (
          <ul className="mt-1 flex flex-col gap-2">
            {c.guidance.map((g) => (
              <li key={g.id} className="text-body text-ink">
                {g.text}
                <span className="mt-0.5 block text-micro text-ink-3">
                  {g.official ? "From a Government of Nepal source" : "General preparedness advice"}:{" "}
                  <a href={g.sourceUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                    {g.sourceTitle}
                  </a>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-small text-ink-2">{c.guidanceGap}</p>
        )}
      </div>
    </li>
  );
}
