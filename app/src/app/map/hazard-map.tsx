"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Crosshair, Expand, LocateFixed, MapPin } from "lucide-react";
import { HAZARD_LABEL, RISK_LEVEL_META, VERIFICATION_LABEL } from "@/core/sachet";
import { MAP_RECORD_TYPES, type MapRecordType } from "@/core/sachet-map";
import { useApi } from "@/lib/use-api";
import type { Place as GeoPlace } from "@/lib/api-types";
import type { DistrictRisk, DistrictRiskLayer, FeaturesResponse, MapFeature, MapFeatureProps } from "@/lib/sachet-map-types";
import { bboxOf, parseCoordinates, type BBox, type Geometry } from "@/services/geo/geometry";
import type { LonLat } from "@/services/geo/spatial";
import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { Label, SearchInput, Select } from "@/components/ui/controls";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { DemoBadge, DemoNote } from "@/components/sachet/demo";
import { VerificationBadge } from "@/components/sachet/status";
import { Timestamp } from "@/components/sachet/timestamp";
import { MapLegend } from "@/modules/sachet/map-legend";
import { RecordSymbol, RiskSwatch } from "@/modules/sachet/map-symbols";
import { PlaceCheck, PlaceCheckEmpty, type PlaceQuery } from "@/modules/sachet/place-check";
import { RouteCheck } from "@/modules/sachet/route-check";
import { cn } from "@/lib/cn";
import { loadMapLibre } from "@/lib/maplibre";
import { riskKey, type AreaCollection, type MapLayersOn } from "./map-canvas";
import { AREAS_URL, evidenceUrl, incidentsUrl, NEPAL_BOUNDS, NEPAL_VIEW, RISK_URL, viewKey } from "./map-requests";

const loadCanvas = () => import("./map-canvas");
const MapCanvas = dynamic(() => loadCanvas().then((m) => m.MapCanvas), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full" />,
});

// Start downloading the map code and MapLibre as soon as this module runs in the browser, in parallel
// with hydration, instead of one after the other once the map mounts (measured: the library used to start
// only after the canvas chunk had loaded and its effect had run).
if (typeof window !== "undefined") {
  void loadCanvas().catch(() => {});
  void loadMapLibre().catch(() => {});
}

const PERIODS = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "365", label: "Last 12 months" },
  { value: "all", label: "All dates" },
] as const;
const HAZARD_FILTERS = ["wildlife", "flood", "rain", "landslide", "fire", "other_environmental"] as const;

/** Day N days before today (UTC), for the event-date filter. */
function dayOffset(days: number): string {
  return new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
}

const UNAVAILABLE_LAYERS = [
  {
    name: "Weather stations and air-quality monitors",
    reason: "Not connected: DHM has no documented public API, and OpenAQ needs an API key.",
  },
  {
    name: "Fire detections (NASA FIRMS)",
    reason: "Not connected: needs NASA_FIRMS_MAP_KEY.",
  },
  { name: "Official warnings", reason: "Not connected: no verified official warning feed." },
  {
    name: "Local-level (palika) and ward boundaries",
    reason: "Not loaded: a licensed boundary source is needed.",
  },
  {
    name: "Wildlife habitats, roads, rivers, hazard zones",
    reason: "Not drawn: Sachet has no verified dataset for them and does not invent geometry.",
  },
];

/** The Sachet hazard map: layers, filters, legend, place check, route check and list alternatives. */
export function HazardMap() {
  const params = useSearchParams();
  const districts = useApi<AreaCollection>(AREAS_URL);
  const riskApi = useApi<DistrictRiskLayer>(RISK_URL);
  const [layers, setLayers] = useState<MapLayersOn>({
    risk: true,
    boundaries: true,
    incidents: true,
    evidence: false,
  });
  const [hazard, setHazard] = useState("");
  const [period, setPeriod] = useState<string>("all");
  const [status, setStatus] = useState("");
  const [view, setView] = useState<string>(NEPAL_VIEW);
  const [basemap, setBasemap] = useState<"loading" | "vector" | "fallback">("loading");
  const [mapFailed, setMapFailed] = useState<string | null>(null);
  const [tab, setTab] = useState<"place" | "route">(params.get("mode") === "route" ? "route" : "place");
  const [place, setPlace] = useState<PlaceQuery | null>(() => {
    const area = params.get("area");
    const p = parseCoordinates(`${params.get("lat") ?? ""}, ${params.get("lon") ?? ""}`);
    return area && /^[0-9a-f-]{36}$/i.test(area) ? { area } : p ? { lat: p.lat, lon: p.lon } : null;
  });
  const [clicked, setClicked] = useState<{
    areaId: string;
    lat: number;
    lon: number;
  } | null>(null);
  const [selected, setSelected] = useState<{
    p: MapFeatureProps;
    at: { lat: number; lon: number };
  } | null>(null);
  const [route, setRoute] = useState<LonLat[]>([]);
  const [drawing, setDrawing] = useState(false);
  const [focus, setFocus] = useState<{ bbox: BBox; key: number } | null>(null);
  const [search, setSearch] = useState("");
  const [geo, setGeo] = useState<{
    state: "asking" | "denied" | "unavailable";
  } | null>(null);

  const from = useMemo(() => (period === "all" ? undefined : dayOffset(Number(period))), [period]);
  const incidents = useApi<FeaturesResponse>(layers.incidents ? incidentsUrl({ view, hazard, from, status }) : null);
  const evidenceHazard = hazard === "rain" || hazard === "flood" || hazard === "fire" ? hazard : "";
  const evidence = useApi<FeaturesResponse>(
    layers.evidence ? evidenceUrl(view, evidenceHazard) : null,
  );

  const riskById = useMemo(() => (riskApi.data ? Object.fromEntries(riskApi.data.districts.map((d) => [d.areaId, d])) : null), [riskApi.data]);
  const districtList = useMemo(() => districts.data?.features ?? [], [districts.data]);
  const areaId = place && "area" in place ? place.area : (clicked?.areaId ?? null);

  // Keep the URL shareable without a navigation (no history entries, no refetch)
  useEffect(() => {
    const u = new URL(location.href);
    for (const k of ["area", "lat", "lon"]) u.searchParams.delete(k);
    if (place && "area" in place) u.searchParams.set("area", place.area);
    else if (place) {
      u.searchParams.set("lat", place.lat.toFixed(3));
      u.searchParams.set("lon", place.lon.toFixed(3));
    }
    if (tab === "route") u.searchParams.set("mode", "route");
    else u.searchParams.delete("mode");
    history.replaceState(history.state, "", u);
  }, [place, tab]);

  const focusArea = useCallback(
    (id: string) => {
      const f = districtList.find((x) => x.id === id);
      if (f)
        setFocus({
          bbox: f.properties.bbox ?? bboxOf(f.geometry as Geometry),
          key: Date.now(),
        });
    },
    [districtList],
  );
  const chooseArea = (id: string) => {
    setPlace({ area: id });
    setClicked(null);
    setTab("place");
    focusArea(id);
  };
  const choosePoint = (lat: number, lon: number) => {
    setPlace({
      lat: Math.round(lat * 1e4) / 1e4,
      lon: Math.round(lon * 1e4) / 1e4,
    });
    setTab("place");
  };
  const zoomTo = (lat: number, lon: number, d = 0.2) => setFocus({ bbox: [lon - d, lat - d, lon + d, lat + d], key: Date.now() });

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q.length < 2 || parseCoordinates(search)) return [];
    return districtList.filter((f) => f.properties.name.toLowerCase().includes(q)).slice(0, 8);
  }, [search, districtList]);
  const coord = parseCoordinates(search);

  // Towns, villages and landmarks that are not districts: looked up through our own /api/geocode route
  // (Open-Meteo place search), after a short pause in typing, and limited to Nepal because Sachet covers Nepal.
  const [typed, setTyped] = useState("");
  useEffect(() => {
    const t = window.setTimeout(() => setTyped(search.trim()), 350);
    return () => window.clearTimeout(t);
  }, [search]);
  const wantPlaces = typed.length >= 3 && typed === search.trim() && !parseCoordinates(typed);
  const found = useApi<{ places: GeoPlace[] }>(wantPlaces ? `/api/geocode?q=${encodeURIComponent(typed)}&country=NP` : null);
  const places = useMemo(
    () => (found.status === "ready" ? found.data.places.filter((p) => p.countryCode === "NP").slice(0, 6) : []),
    [found],
  );
  const searching = search.trim().length >= 3 && (typed !== search.trim() || found.status === "loading");
  const chooseGeoPlace = (p: GeoPlace) => {
    choosePoint(p.lat, p.lon);
    zoomTo(p.lat, p.lon, 0.08);
    setSearch("");
    setTyped("");
  };

  const askLocation = () => {
    if (!("geolocation" in navigator)) return setGeo({ state: "unavailable" });
    setGeo({ state: "asking" });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeo(null);
        // Rounded to about 1 km before it leaves the browser; never stored by the page
        const lat = Math.round(pos.coords.latitude * 100) / 100;
        const lon = Math.round(pos.coords.longitude * 100) / 100;
        choosePoint(lat, lon);
        zoomTo(lat, lon, 0.15);
      },
      (err) =>
        setGeo({
          state: err.code === err.PERMISSION_DENIED ? "denied" : "unavailable",
        }),
      { enableHighAccuracy: false, maximumAge: 600_000, timeout: 15_000 },
    );
  };

  const placePoint = place && "lat" in place ? place : null;
  const inView = incidents.data?.features ?? [];
  const evInView = evidence.data?.features ?? [];

  return (
    // Mobile: one column in reading order (map, details, check, layers, legend, lists). Desktop: two columns.
    <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
      <div className="contents xl:flex xl:w-2/3 xl:min-w-0 xl:flex-col xl:gap-6">
        <Panel
          id="map"
          title="Hazard map of Nepal"
          description="Records and estimates from Sachet's database. Click a district for a place check, or a marker for its details. Boundaries are indicative, not an official survey."
          className="order-1 xl:order-none"
          bodyClassName="p-0!"
          footer={
            <p className="font-mono text-micro text-ink-3">
              <span className="text-ink-2">Boundaries</span> nepal-geojson (MIT), simplified · <span className="text-ink-2">Basemap</span>{" "}
              {basemap === "fallback"
                ? "unavailable, plain background shown (district labels and clusters need the basemap)"
                : "OpenFreeMap, © OpenStreetMap contributors"}
            </p>
          }
        >
          <div className="flex flex-col gap-4 border-b border-line px-4 pb-5 sm:px-6">
            <div className="flex flex-wrap items-start gap-2">
              <div className="relative min-w-0 flex-1 basis-56">
                <SearchInput
                  id="map-search"
                  label="Search a district or place, or type coordinates"
                  placeholder="District, town or village, or 27.68, 84.43"
                  value={search}
                  onValueChange={setSearch}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    if (coord) {
                      choosePoint(coord.lat, coord.lon);
                      zoomTo(coord.lat, coord.lon);
                      setSearch("");
                    } else if (matches[0]) {
                      chooseArea(matches[0].id);
                      setSearch("");
                    } else if (places[0]) {
                      chooseGeoPlace(places[0]);
                    }
                  }}
                  aria-describedby="map-search-hint"
                />
                <p id="map-search-hint" className="sr-only">
                  Results appear below. Press Enter to choose the first result.
                </p>
                {(matches.length > 0 || coord || places.length > 0 || searching || (wantPlaces && found.status !== "loading" && matches.length === 0)) && (
                  <ul
                    className="absolute top-full right-0 left-0 z-20 mt-1 max-h-64 overflow-auto rounded-control border glass-strong menu-enter shadow-overlay"
                    aria-label="Search results"
                  >
                    {coord && (
                      <li>
                        <button
                          type="button"
                          className="min-h-10 w-full px-3 py-2 text-left text-small text-ink hover:bg-surface-2"
                          onClick={() => {
                            choosePoint(coord.lat, coord.lon);
                            zoomTo(coord.lat, coord.lon);
                            setSearch("");
                          }}
                        >
                          Check the point {coord.lat.toFixed(3)}, {coord.lon.toFixed(3)}
                        </button>
                      </li>
                    )}
                    {matches.map((m) => (
                      <li key={m.id}>
                        <button
                          type="button"
                          className="min-h-10 w-full px-3 py-2 text-left text-small text-ink hover:bg-surface-2"
                          onClick={() => {
                            chooseArea(m.id);
                            setSearch("");
                          }}
                        >
                          {m.properties.name} <span className="text-ink-3">· district</span>
                        </button>
                      </li>
                    ))}
                    {places.map((pl) => (
                      <li key={pl.id}>
                        <button
                          type="button"
                          className="min-h-10 w-full px-3 py-2 text-left text-small text-ink hover:bg-surface-2"
                          onClick={() => chooseGeoPlace(pl)}
                        >
                          {pl.name}
                          {pl.admin1 ? <span className="text-ink-3">, {pl.admin1}</span> : null}
                        </button>
                      </li>
                    ))}
                    {searching && matches.length === 0 && places.length === 0 && (
                      <li className="px-3 py-2 text-small text-ink-3" role="status">
                        Searching…
                      </li>
                    )}
                    {!searching && wantPlaces && matches.length === 0 && places.length === 0 && (
                      <li className="px-3 py-2 text-small text-ink-3" role="status">
                        {found.status === "error" ? "Place search is unavailable right now. Try a district name or coordinates." : "No match in Nepal. Try another spelling, a district name, or coordinates."}
                      </li>
                    )}
                  </ul>
                )}
              </div>
              <Button onClick={askLocation} disabled={geo?.state === "asking"}>
                <LocateFixed className="size-4" aria-hidden="true" />
                {geo?.state === "asking" ? "Waiting for permission…" : "Use my location"}
              </Button>
              <Button onClick={() => setFocus({ bbox: NEPAL_BOUNDS, key: Date.now() })}>
                <Expand className="size-4" aria-hidden="true" /> All of Nepal
              </Button>
            </div>
            <p className="text-micro text-ink-3" aria-live="polite">
              Location is optional: the browser asks first, the position is rounded to about 1 km, and Sachet does not store it.
              {geo?.state === "denied" && <span className="text-warning"> Location permission was not given. Search or click the map instead.</span>}
              {geo?.state === "unavailable" && <span className="text-warning"> Location is not available on this device. Search or click the map instead.</span>}
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="min-w-0">
                <Label htmlFor="f-hazard">Hazard</Label>
                <Select id="f-hazard" value={hazard} onChange={(e) => setHazard(e.target.value)}>
                  <option value="">All hazards</option>
                  {HAZARD_FILTERS.map((h) => (
                    <option key={h} value={h}>
                      {HAZARD_LABEL[h] ?? h}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="min-w-0">
                <Label htmlFor="f-period">Event date</Label>
                <Select id="f-period" value={period} onChange={(e) => setPeriod(e.target.value)}>
                  {PERIODS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="col-span-2 min-w-0 sm:col-span-1">
                <Label htmlFor="f-ver">Verification</Label>
                <Select id="f-ver" value={status} onChange={(e) => setStatus(e.target.value)}>
                  <option value="">All public records</option>
                  {["verified", "unverified", "under_review"].map((k) => (
                    <option key={k} value={k}>
                      {VERIFICATION_LABEL[k]}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          </div>
          <div className="relative h-[24rem] bg-surface-2 sm:h-[34rem]">
            {districts.status === "error" ? (
              <ErrorState title="Boundaries could not load" onRetry={districts.retry} className="m-4">
                {districts.error} The place and route checks beside the map still work once the database answers.
              </ErrorState>
            ) : (
              <MapCanvas
                districts={districts.data}
                risk={riskById}
                incidents={layers.incidents ? incidents.data : null}
                evidence={layers.evidence ? evidence.data : null}
                layers={layers}
                route={route}
                drawing={drawing && tab === "route"}
                selectedAreaId={areaId}
                placePoint={placePoint}
                focus={focus}
                onAreaClick={(id, at) => {
                  setSelected(null);
                  setClicked({ areaId: id, ...at });
                  setPlace({ area: id });
                  setTab("place");
                }}
                onFeatureClick={(p, at) => setSelected({ p, at })}
                onRouteClick={(at) => setRoute((r) => (r.length >= 200 ? r : [...r, [Math.round(at.lon * 1e5) / 1e5, Math.round(at.lat * 1e5) / 1e5]]))}
                onView={(b) => setView(viewKey(b))}
                onBasemap={setBasemap}
                onFail={setMapFailed}
              />
            )}
            {drawing && tab === "route" && (
              <p className="pointer-events-none absolute top-3 left-3 rounded-control border glass-strong px-2.5 py-1.5 text-micro text-ink shadow-card" role="status">
                <Crosshair className="mr-1 inline size-3.5" aria-hidden="true" />
                Drawing a manual route: click to add points
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line px-4 py-2 sm:px-6 text-micro text-ink-3" aria-live="polite">
            {layers.incidents &&
              (incidents.status === "error" ? (
                <span className="text-danger">Incidents could not load: {incidents.error}</span>
              ) : incidents.data ? (
                <span>
                  {incidents.data.features.length} incident record
                  {incidents.data.features.length === 1 ? "" : "s"} in view
                  {incidents.data.truncated ? " (more exist: zoom in)" : ""}
                </span>
              ) : (
                <span>Loading incidents…</span>
              ))}
            {layers.evidence &&
              (evidence.status === "error" ? (
                <span className="text-danger">Stored inputs could not load: {evidence.error}</span>
              ) : evidence.data ? (
                <span>
                  {evidence.data.features.length} stored input
                  {evidence.data.features.length === 1 ? "" : "s"} in view
                </span>
              ) : (
                <span>Loading stored inputs…</span>
              ))}
            {riskApi.data && (
              <span>
                Districts: {riskApi.data.counts.assessed} with a current assessment, {riskApi.data.counts.expired} expired, {riskApi.data.counts.not_assessed} not
                assessed
              </span>
            )}
            {mapFailed && <span className="text-danger">{mapFailed}</span>}
          </div>
        </Panel>

        <Panel id="legend" title="Legend" className="order-5 xl:order-none">
          <MapLegend />
        </Panel>

        <Panel
          id="records-list"
          title="Records in view"
          description="The same records as the map markers, as a list. Selecting one opens its details."
          className="order-6 xl:order-none"
        >
          <RecordsList
            features={[...inView, ...evInView]}
            unmapped={[...(incidents.data?.unmapped ?? []), ...(evidence.data?.unmapped ?? [])]}
            loading={(layers.incidents && !incidents.data) || (layers.evidence && !evidence.data)}
            onSelect={(f) =>
              setSelected({
                p: f.properties,
                at: {
                  lon: f.geometry.coordinates[0],
                  lat: f.geometry.coordinates[1],
                },
              })
            }
          />
        </Panel>
      </div>

      <div className="contents xl:flex xl:w-1/3 xl:min-w-0 xl:flex-col xl:gap-6">
        {selected && (
          <div className="order-2 xl:order-none">
            <RecordDetail s={selected} onClose={() => setSelected(null)} onCheck={() => choosePoint(selected.at.lat, selected.at.lon)} />
          </div>
        )}
        <Panel
          className="order-3 xl:order-none"
          id="check"
          title={tab === "place" ? "Place check" : "Route check"}
          description={tab === "place" ? "Each hazard assessed on its own, with the evidence behind it." : "Records near a line you draw. Never a safety guarantee."}
        >
          <div role="tablist" aria-label="Check type" className="mb-3 inline-flex rounded-control border border-line p-0.5">
            {(["place", "route"] as const).map((t) => (
              <button
                key={t}
                role="tab"
                type="button"
                aria-selected={tab === t}
                aria-controls="check-panel"
                id={`tab-${t}`}
                onClick={() => {
                  setTab(t);
                  if (t === "place") setDrawing(false);
                }}
                className={cn("h-9 rounded-[7px] px-3 text-small font-medium", tab === t ? "bg-accent text-on-accent" : "text-ink-2 hover:bg-surface-2")}
              >
                {t === "place" ? "Place" : "Route"}
              </button>
            ))}
          </div>
          <div role="tabpanel" id="check-panel" aria-labelledby={`tab-${tab}`}>
            {tab === "place" ? (
              place ? (
                <>
                  {clicked && "area" in place && (
                    <Button size="sm" className="mb-3" onClick={() => choosePoint(clicked.lat, clicked.lon)}>
                      <MapPin className="size-3.5" aria-hidden="true" /> Check the exact point I clicked instead
                    </Button>
                  )}
                  <PlaceCheck
                    key={JSON.stringify(place)}
                    query={place}
                    periodFrom={from}
                    periodLabel={PERIODS.find((p) => p.value === period)?.label.toLowerCase()}
                    onStored={riskApi.retry}
                  />
                </>
              ) : (
                <PlaceCheckEmpty />
              )
            ) : (
              <RouteCheck route={route} setRoute={setRoute} drawing={drawing} setDrawing={setDrawing} />
            )}
          </div>
        </Panel>

        <Panel id="layers" title="Layers" description="Only layers backed by Sachet's data are offered." className="order-4 xl:order-none">
          <fieldset className="flex flex-col gap-1">
            <legend className="sr-only">Map layers</legend>
            {(
              [
                ["risk", "District estimate (latest assessment)"],
                ["boundaries", "District boundaries"],
                ["incidents", "Incidents and reports"],
                ["evidence", "Stored inputs (forecasts and model values)"],
              ] as [keyof MapLayersOn, string][]
            ).map(([k, label]) => (
              <label key={k} className="-mx-2 flex min-h-10 cursor-pointer items-center gap-3 rounded-control px-2 text-small text-ink transition-colors hover:bg-surface-2">
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--accent)]"
                  checked={layers[k]}
                  onChange={(e) => setLayers((l) => ({ ...l, [k]: e.target.checked }))}
                />
                {label}
              </label>
            ))}
          </fieldset>
          <div className="mt-4 rounded-control border border-dashed border-line-strong bg-surface-2/60 p-3">
          <p className="font-mono text-micro text-ink-2">Not available in this build</p>
          <ul className="mt-2 flex flex-col gap-2">
            {UNAVAILABLE_LAYERS.map((l) => (
              <li key={l.name} className="text-micro text-ink-3">
                <span className="text-ink-2">{l.name}</span>: {l.reason}
              </li>
            ))}
          </ul>
          </div>
          <p className="mt-3 text-micro text-ink-3">No heatmaps or interpolated surfaces are drawn: the records are too sparse for that to mean anything.</p>
        </Panel>

        <Panel
          id="district-list"
          title="All districts"
          description="Every district with Sachet's latest estimate. Choose one for a place check."
          className="order-7 xl:order-none"
        >
          {!districts.data || !riskApi.data ? (
            riskApi.status === "error" ? (
              <ErrorState title="District estimates could not load" onRetry={riskApi.retry} compact>
                {riskApi.error}
              </ErrorState>
            ) : (
              <Skeleton className="h-40 w-full" />
            )
          ) : (
            <details>
              <summary className="cursor-pointer text-small text-accent">Show the list of {riskApi.data.districts.length} districts</summary>
              <ul className="mt-2 max-h-96 overflow-auto">
                {riskApi.data.districts.map((d) => (
                  <DistrictRow key={d.areaId} d={d} onChoose={() => chooseArea(d.areaId)} />
                ))}
              </ul>
            </details>
          )}
        </Panel>
      </div>
    </div>
  );
}

function DistrictRow({ d, onChoose }: { d: DistrictRisk; onChoose: () => void }) {
  const key = riskKey(d) as keyof typeof RISK_LEVEL_META | "not_assessed" | "expired";
  const text = key === "not_assessed" ? "Not assessed yet" : key === "expired" ? "Assessment expired" : RISK_LEVEL_META[key].label;
  return (
    <li className="border-b border-line last:border-b-0">
      <button type="button" onClick={onChoose} className="flex min-h-10 w-full items-center gap-2 px-1 py-1.5 text-left text-small hover:bg-surface-2">
        <RiskSwatch level={key} />
        <span className="flex-1 text-ink">{d.name}</span>
        <span className="text-right text-micro text-ink-3">
          {text}
          {d.drivers.length ? ` · ${d.drivers.map((h) => HAZARD_LABEL[h] ?? h).join(", ")}` : ""}
        </span>
      </button>
    </li>
  );
}

function RecordsList({
  features,
  unmapped,
  loading,
  onSelect,
}: {
  features: MapFeature[];
  unmapped: FeaturesResponse["unmapped"];
  loading: boolean;
  onSelect: (f: MapFeature) => void;
}) {
  if (loading && !features.length) return <Skeleton className="h-24 w-full" />;
  if (!features.length && !unmapped.length)
    return (
      <EmptyState title="No records in view" compact>
        No records in Sachet&apos;s sources for this view and these filters. That is not the same as no hazards. Zoom out, change the filters or switch on more layers.
      </EmptyState>
    );
  const hasDemo = features.some((f) => f.properties.isDemo);
  return (
    <>
      {hasDemo && <DemoNote className="mb-2" />}
      <ul>
        {features.map((f) => {
          const p = f.properties;
          return (
            <li key={`${p.layer}-${p.id}`} className="border-b border-line last:border-b-0">
              <button type="button" onClick={() => onSelect(f)} className="flex w-full flex-col items-start gap-0.5 py-2 text-left hover:bg-surface-2">
                <span className="flex flex-wrap items-center gap-1.5">
                  <RecordSymbol type={p.recordType as MapRecordType} demo={p.isDemo} size={16} />
                  <span className="text-small font-medium text-ink">{p.title}</span>
                  {p.isDemo && <DemoBadge />}
                </span>
                <span className="text-micro text-ink-2">
                  {p.recordTypeLabel} · {p.hazardLabel} · {p.areaName}
                  {p.verification ? ` · ${p.verification}` : ""}
                  {p.freshness ? ` · ${p.freshness}` : ""}
                  {p.value ? ` · ${p.value}` : ""}
                </span>
                <Timestamp label={p.timeLabel} iso={p.timeIso} />
              </button>
            </li>
          );
        })}
      </ul>
      {unmapped.length > 0 && (
        <div className="mt-3">
          <p className="text-small font-medium text-ink">Not on the map: location unavailable</p>
          <ul className="list-disc pl-4 text-micro text-ink-2">
            {unmapped.map((u) => (
              <li key={u.id}>
                {u.title} ({u.recordTypeLabel}
                {u.areaName ? `, ${u.areaName}` : ""}): {u.reason}
                {u.isDemo ? " · DEMO" : ""}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

function RecordDetail({ s, onClose, onCheck }: { s: { p: MapFeatureProps; at: { lat: number; lon: number } }; onClose: () => void; onCheck: () => void }) {
  const p = s.p;
  const type = p.recordType as MapRecordType;
  const status = Object.entries(VERIFICATION_LABEL).find(([, v]) => v === p.verification)?.[0] ?? "unverified";
  return (
    <Panel
      id="record"
      title={p.title}
      description={`${MAP_RECORD_TYPES[type]?.label ?? p.recordTypeLabel}: ${MAP_RECORD_TYPES[type]?.legend ?? ""}`}
      actions={
        <Button size="sm" variant="ghost" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="flex flex-col gap-2 text-small">
        <div className="flex flex-wrap items-center gap-2">
          <RecordSymbol type={type} demo={p.isDemo} />
          <span className="font-mono text-micro text-ink-2">{p.hazardLabel}</span>
          {p.layer === "incidents" && p.verification && <VerificationBadge status={status} />}
          {p.isDemo && <DemoBadge />}
        </div>
        <dl className="grid grid-cols-1 gap-1.5">
          <div>
            <dt className="font-mono text-micro text-ink-3">Where</dt>
            <dd className="text-ink-2">
              {p.areaName} · {s.at.lat.toFixed(3)}, {s.at.lon.toFixed(3)}{" "}
              {p.layer === "evidence"
                ? "(model grid point: the value describes a cell kilometres wide)"
                : p.approximate
                  ? `(approximate location${p.precisionM > 0 ? `, ±${p.precisionM} m` : ", precision unknown"})`
                  : `(rounded to about 100 m, ±${p.precisionM} m)`}
            </dd>
          </div>
          <div>
            <dt className="font-mono text-micro text-ink-3">When</dt>
            <dd>
              <Timestamp label={p.timeLabel} iso={p.timeIso} />
            </dd>
          </div>
          {p.value && (
            <div>
              <dt className="font-mono text-micro text-ink-3">Value</dt>
              <dd className="font-mono text-ink">{p.value}</dd>
            </div>
          )}
          {p.freshness && (
            <div>
              <dt className="font-mono text-micro text-ink-3">Freshness</dt>
              <dd className="text-ink-2">{p.freshness}</dd>
            </div>
          )}
          {p.severity && p.severity !== "unknown" && (
            <div>
              <dt className="font-mono text-micro text-ink-3">Severity as reported</dt>
              <dd className="text-ink-2">{p.severity}</dd>
            </div>
          )}
          <div>
            <dt className="font-mono text-micro text-ink-3">Source</dt>
            <dd className="text-ink-2">
              {p.sourceName}
              <span className="block text-micro text-ink-3">{p.attribution}</span>
            </dd>
          </div>
        </dl>
        {type === "historical_record" && <p className="text-micro text-ink-3">A historical record is context, not a current event.</p>}
        {type === "unverified_report" && <p className="text-micro text-warning">Nobody has checked this report yet. It may be wrong.</p>}
        {type === "forecast" && <p className="text-micro text-ink-3">A forecast is not an observation, and not an official warning.</p>}
        {p.isDemo && <DemoNote />}
        <div className="flex flex-wrap gap-3">
          <Button size="sm" onClick={onCheck}>
            Check this place
          </Button>
          <Link href="/incidents#timeline" className="inline-flex items-center text-small text-accent hover:underline">
            Open the timeline
          </Link>
        </div>
      </div>
    </Panel>
  );
}
