"use client";

import { useId, useMemo, useState } from "react";
import { LocateFixed, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Place } from "@/lib/api-types";
import { parseCoordinates } from "@/services/geo/geometry";
import type { BoundariesResponse } from "./map-types";

export type SearchHit =
  | { type: "point"; lat: number; lon: number; name: string }
  | { type: "country"; iso3: string; name: string; bbox: [number, number, number, number]; lat: number; lon: number };

function bboxOf(g: GeoJSON.Geometry): [number, number, number, number] {
  let w = 180,
    s = 90,
    e = -180,
    n = -90;
  const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
  for (const p of polys)
    for (const [x, y] of p[0] ?? []) {
      w = Math.min(w, x);
      e = Math.max(e, x);
      s = Math.min(s, y);
      n = Math.max(n, y);
    }
  return [w, s, e, n];
}

/**
 * One search box for countries (from the boundary file, no request), coordinates ("27.7, 85.3")
 * and place names (/api/geocode, GeoNames). Location is asked for only when the person presses
 * the button, and it is rounded before use.
 */
export function GeoSearch({ boundaries, onHit }: { boundaries: BoundariesResponse | null; onHit: (h: SearchHit) => void }) {
  const id = useId();
  const [q, setQ] = useState("");
  const [places, setPlaces] = useState<Place[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const countries = useMemo(
    () => (boundaries?.features ?? []).map((f) => ({ iso3: f.properties.iso3, name: f.properties.name, geometry: f.geometry })),
    [boundaries],
  );
  const term = q.trim().toLowerCase();
  const countryMatches = term.length >= 2 ? countries.filter((c) => c.name.toLowerCase().startsWith(term) || c.iso3.toLowerCase() === term).slice(0, 5) : [];

  const chooseCountry = (c: (typeof countries)[number]) => {
    const bbox = bboxOf(c.geometry);
    onHit({ type: "country", iso3: c.iso3, name: c.name, bbox, lat: (bbox[1] + bbox[3]) / 2, lon: (bbox[0] + bbox[2]) / 2 });
    setQ(c.name);
    setPlaces([]);
    setMsg(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const coords = parseCoordinates(q);
    if (coords) {
      onHit({ type: "point", ...coords, name: `${coords.lat.toFixed(3)}°, ${coords.lon.toFixed(3)}°` });
      return;
    }
    if (countryMatches.length === 1 || countryMatches[0]?.name.toLowerCase() === term) return chooseCountry(countryMatches[0]);
    if (term.length < 2) return setMsg("Type a country, a place name, or coordinates such as 27.7, 85.3.");
    setBusy(true);
    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(q.trim())}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Place search failed.");
      setPlaces(body.places as Place[]);
      if (!body.places.length) setMsg("No place found with that name. Try a nearby town or type coordinates.");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Place search failed.");
    } finally {
      setBusy(false);
    }
  };

  const locate = () => {
    if (!("geolocation" in navigator)) return setMsg("This browser cannot share a location.");
    setMsg("Waiting for your browser's permission prompt…");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const lat = Math.round(p.coords.latitude * 100) / 100;
        const lon = Math.round(p.coords.longitude * 100) / 100;
        setMsg(null);
        onHit({ type: "point", lat, lon, name: "Your area (rounded to 0.01°)" });
      },
      () => setMsg("Location was not shared. Search for a place instead."),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 600_000 },
    );
  };

  return (
    <div className="space-y-1.5">
      <form onSubmit={submit} role="search" className="flex gap-1.5">
        <label htmlFor={`${id}-q`} className="sr-only">
          Search a country, place or coordinates
        </label>
        <input
          id={`${id}-q`}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPlaces([]);
          }}
          placeholder="Country, place, or 27.7, 85.3"
          autoComplete="off"
          className="h-9 min-w-0 flex-1 rounded-control border border-line-strong bg-surface px-2.5 text-body text-ink placeholder:text-ink-3"
        />
        <Button type="submit" size="sm" variant="primary" className="h-9" disabled={busy}>
          <Search className="size-3.5" aria-hidden="true" />
          {busy ? "Searching" : "Find"}
        </Button>
        <Button type="button" size="sm" variant="secondary" className="h-9" onClick={locate} title="Uses your browser's location once, rounded to about 1 km; it is not stored.">
          <LocateFixed className="size-3.5" aria-hidden="true" />
          <span className="sr-only sm:not-sr-only">Near me</span>
        </Button>
      </form>
      <div aria-live="polite">
        {msg && <p className="text-small text-ink-2">{msg}</p>}
        {(countryMatches.length > 0 && places.length === 0) && (
          <ul className="divide-y divide-line rounded-control border border-line bg-surface">
            {countryMatches.map((c) => (
              <li key={c.iso3}>
                <button type="button" onClick={() => chooseCountry(c)} className="flex w-full justify-between px-2.5 py-1.5 text-left text-small hover:bg-surface-2">
                  <span className="text-ink">{c.name}</span>
                  <span className="font-mono text-micro text-ink-3">country · {c.iso3}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {places.length > 0 && (
          <ul className="divide-y divide-line rounded-control border border-line bg-surface">
            {places.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => {
                    onHit({ type: "point", lat: p.lat, lon: p.lon, name: [p.name, p.admin1, p.country].filter(Boolean).join(", ") });
                    setPlaces([]);
                  }}
                  className="flex w-full items-baseline justify-between gap-3 px-2.5 py-1.5 text-left text-small hover:bg-surface-2"
                >
                  <span className="text-ink">
                    {p.name} <span className="text-ink-3">{[p.admin1, p.country].filter(Boolean).join(", ")}</span>
                  </span>
                  <span className="font-mono text-micro text-ink-3">
                    {p.lat.toFixed(2)}, {p.lon.toFixed(2)}
                  </span>
                </button>
              </li>
            ))}
            <li className="px-2.5 py-1 font-mono text-micro text-ink-3">Place search by Open-Meteo.com, location data © GeoNames (CC BY 4.0)</li>
          </ul>
        )}
      </div>
    </div>
  );
}
