"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { MapPin } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { ErrorState, EmptyState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { formatTime } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { LayerPanel, type LayerStatus } from "./layer-panel";
import { Legend, type LegendEntry } from "./legend";
import { TimeBar, type AnnualControl } from "./time-bar";
import { RegionPanel } from "./region-panel";
import { HotspotDetail, HotspotList } from "./hotspot-panel";
import { GeoSearch, type SearchHit } from "./geo-search";
import type { MapViewProps, RenderLayer } from "./map-view";
import type { BoundariesResponse, ClientLayer, CountriesResponse, GridResponse, HotspotsResponse, LayersResponse, Readout, RegionContext, Selection } from "./map-types";

const MapView = dynamic(() => import("./map-view").then((m) => m.MapView), {
  ssr: false,
  loading: () => <Skeleton className="h-full min-h-80 w-full" />,
});

const DEFAULT_LAYERS = ["grid-temperature"];
const MAX_RASTERS = 3;

export function GeoWorkspace({ onAsk }: { onAsk?: (ctx: RegionContext) => void }) {
  const params = useSearchParams();
  const layersApi = useApi<LayersResponse>("/api/map/layers");
  const boundariesApi = useApi<BoundariesResponse>("/api/map/boundaries");
  const hotspotsApi = useApi<HotspotsResponse>("/api/map/hotspots");

  const [active, setActive] = useState<string[]>(() => {
    const l = params.get("layer");
    return l ? [l] : DEFAULT_LAYERS;
  });
  const [opacity, setOpacity] = useState<Record<string, number>>({});
  const [date, setDate] = useState<string | null>(params.get("date"));
  const [compare, setCompare] = useState<string | null>(null);
  const [years, setYears] = useState<Record<string, number>>({});
  const [tileErrors, setTileErrors] = useState<Record<string, string>>({});
  const [showHotspots, setShowHotspots] = useState(true);
  const [selection, setSelection] = useState<Selection | null>(() => {
    const lat = Number(params.get("lat"));
    const lon = Number(params.get("lon"));
    if (params.get("lat") && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) return { lat, lon, mode: "point" };
    return null;
  });
  const [hotspotId, setHotspotId] = useState<string | null>(null);
  const [readout, setReadout] = useState<Readout | null>(null);
  const [basemap, setBasemap] = useState<"loading" | "vector" | "fallback">("loading");
  const [flyTo, setFlyTo] = useState<MapViewProps["flyTo"]>(null);

  const byId = useMemo(() => new Map((layersApi.data?.layers ?? []).map((l) => [l.id, l])), [layersApi.data]);
  const activeLayers = active.map((id) => byId.get(id)).filter((l): l is ClientLayer => !!l && l.render !== "placeholder");
  const countryLayer = activeLayers.find((l) => l.render === "country");
  const gridLayer = activeLayers.find((l) => l.render === "grid");
  const rasterLayers = activeLayers.filter((l) => l.render === "raster");
  const dailyLayers = rasterLayers.filter((l) => l.temporal.type === "daily");

  // Country deep link (?country=ISO3) once boundaries are in
  useEffect(() => {
    const c = params.get("country");
    if (!c || !boundariesApi.data) return;
    const f = boundariesApi.data.features.find((x) => x.properties.iso3 === c.toUpperCase());
    if (!f) return;
    const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.type === "MultiPolygon" ? f.geometry.coordinates : [];
    const xs = polys.flatMap((p) => p[0].map((c) => c[0]));
    const ys = polys.flatMap((p) => p[0].map((c) => c[1]));
    const bbox: [number, number, number, number] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    const centre = { lat: (bbox[1] + bbox[3]) / 2, lon: (bbox[0] + bbox[2]) / 2 };
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time deep link after data load
    setSelection((s) => s ?? { ...centre, iso3: f.properties.iso3, name: f.properties.name, mode: "country" });
    setFlyTo({ ...centre, bbox, key: Date.now() });
  }, [boundariesApi.data, params]);

  // Shared imagery date: the newest day every active daily layer is expected to have
  const latestShared = dailyLayers.map((l) => l.latestDate!).filter(Boolean).sort()[0] ?? null;
  const earliestShared = dailyLayers.map((l) => (l.temporal.type === "daily" ? l.temporal.earliest : "")).sort().at(-1) ?? "2000-01-01";
  const shownDate = date && latestShared && date <= latestShared && date >= earliestShared ? date : latestShared;

  const gridApi = useApi<GridResponse>(gridLayer && "indicator" in gridLayer ? `/api/map/grid?indicator=${gridLayer.indicator}` : null);
  const countryYear = countryLayer ? years[countryLayer.id] : undefined;
  const countriesApi = useApi<CountriesResponse>(countryLayer && "indicator" in countryLayer ? `/api/map/countries?indicator=${countryLayer.indicator}${countryYear ? `&year=${countryYear}` : ""}` : null);

  const toggle = useCallback(
    (id: string) => {
      const l = byId.get(id);
      if (!l) return;
      setActive((prev) => {
        if (prev.includes(id)) return prev.filter((x) => x !== id);
        let next = prev.filter((x) => {
          const o = byId.get(x);
          if (!o) return false;
          if (l.render === "country" && o.render === "country") return false;
          if (l.render === "grid" && o.render === "grid") return false;
          return true;
        });
        if (l.render === "raster") {
          const rasters = next.filter((x) => byId.get(x)?.render === "raster");
          if (rasters.length >= MAX_RASTERS) next = next.filter((x) => x !== rasters[0]);
        }
        return [...next, id];
      });
      setTileErrors((e) => ({ ...e, [id]: "" }));
    },
    [byId],
  );

  const status: Record<string, LayerStatus> = {};
  if (gridLayer) status[gridLayer.id] = gridApi.status === "loading" ? { state: "loading" } : gridApi.status === "error" ? { state: "error", message: gridApi.error } : gridApi.data?.status === "unavailable" ? { state: "error", message: gridApi.data.unavailableReason } : { state: "ready" };
  if (countryLayer) status[countryLayer.id] = countriesApi.status === "loading" ? { state: "loading" } : countriesApi.status === "error" ? { state: "error", message: countriesApi.error } : countriesApi.data?.unavailableReason ? { state: "error", message: countriesApi.data.unavailableReason } : { state: "ready" };
  for (const r of rasterLayers) if (tileErrors[r.id]) status[r.id] = { state: "error", message: tileErrors[r.id] };

  const rasterTime = (l: ClientLayer): string | undefined => {
    if (l.temporal.type === "daily") return shownDate ?? undefined;
    if (l.temporal.type === "annual") return String(years[l.id] ?? l.temporal.lastYear);
    return undefined;
  };
  const renderRasters: RenderLayer[] = rasterLayers.map((l) => ({ layer: l, opacity: opacity[l.id] ?? l.defaultOpacity, time: rasterTime(l) }));

  const legend: LegendEntry[] = activeLayers.map((l) => {
    let timeLabel = "";
    let noDataNote: string | undefined;
    if (l.render === "grid") {
      const r = gridApi.data?.records[0];
      timeLabel = r ? `${l.indicator === "precipitation_sum" || l.indicator === "pm25" ? `UTC day ${r.time.validFrom.slice(0, 10)}` : `valid ${formatTime(r.time.validFrom)}`}; retrieved ${formatTime(r.time.retrievedAt)}` : "loading";
      if (gridApi.data) noDataNote = `${gridApi.data.records.filter((x) => x.value === null).length} of ${gridApi.data.records.length} sample points have no value (grey). ${gridApi.data.sampling.note}`;
    } else if (l.render === "country") {
      timeLabel = countriesApi.data?.year ? `${countriesApi.data.year} (latest value per country is not mixed across years)` : "loading";
      if (countriesApi.data) noDataNote = `${countriesApi.data.missing.length} mapped countries have no value for this year and are shown grey, not as zero.`;
    } else if (l.temporal.type === "daily") timeLabel = l.id === "gibs-merra2-temp" ? `month of ${shownDate?.slice(0, 7)}` : `${shownDate} (UTC day)`;
    else if (l.temporal.type === "annual") timeLabel = String(years[l.id] ?? l.temporal.lastYear);
    else if (l.temporal.type === "static") timeLabel = l.temporal.period;
    return { layer: l, opacity: opacity[l.id] ?? l.defaultOpacity, timeLabel, noDataNote };
  });

  const annual: AnnualControl[] = activeLayers.flatMap((l): AnnualControl[] => {
    if (l.render === "country" && countriesApi.data?.years) {
      return [{ id: l.id, name: l.name, first: Math.max(countriesApi.data.years.first, l.temporal.type === "annual" ? l.temporal.firstYear : 1990), last: countriesApi.data.years.last, value: countriesApi.data.year, onChange: (y) => setYears((s) => ({ ...s, [l.id]: y })) }];
    }
    if (l.render === "raster" && l.temporal.type === "annual") {
      return [{ id: l.id, name: l.name, first: l.temporal.firstYear, last: l.temporal.lastYear, value: years[l.id] ?? l.temporal.lastYear, onChange: (y) => setYears((s) => ({ ...s, [l.id]: y })) }];
    }
    return [];
  });

  const onHit = (h: SearchHit) => {
    setHotspotId(null);
    if (h.type === "country") {
      setSelection({ lat: h.lat, lon: h.lon, iso3: h.iso3, name: h.name, mode: "country" });
      setFlyTo({ lat: h.lat, lon: h.lon, bbox: h.bbox, key: Date.now() });
    } else {
      setSelection({ lat: h.lat, lon: h.lon, name: h.name, mode: "point" });
      setFlyTo({ lat: h.lat, lon: h.lon, zoom: 5, key: Date.now() });
    }
  };

  const hotspots = hotspotsApi.data;
  const selectedHotspot = hotspots?.hotspots.find((h) => h.id === hotspotId) ?? null;

  if (layersApi.status === "error") return <ErrorState title="The map layers could not load" onRetry={layersApi.retry}>{layersApi.error}</ErrorState>;

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
      <div className="space-y-5 xl:col-span-8">
        <Panel
          id="map"
          title="Explore the planet"
          description="Click anywhere to investigate that place. Every layer below says what it is, when it is from and who made it."
          bodyClassName="px-0 pb-0"
          footer={
            <p className="font-mono text-micro text-ink-3">
              Basemap: {basemap === "fallback" ? "unavailable (OpenFreeMap did not load), plain background with Natural Earth boundaries" : "OpenFreeMap, © OpenStreetMap contributors"} · Boundaries: Natural Earth (public domain) ·
              {" "}Layers: {activeLayers.map((l) => l.attribution).join("; ") || "none"}
            </p>
          }
        >
          <div className="space-y-2 px-4 pb-3">
            <GeoSearch boundaries={boundariesApi.data} onHit={onHit} />
          </div>
          <div className="relative h-[58vh] min-h-[380px] border-t border-line">
            <MapView
              rasters={renderRasters}
              country={countryLayer ? { layer: countryLayer, opacity: opacity[countryLayer.id] ?? countryLayer.defaultOpacity, data: countriesApi.data } : null}
              grid={gridLayer ? { layer: gridLayer, opacity: opacity[gridLayer.id] ?? gridLayer.defaultOpacity, data: gridApi.data } : null}
              boundaries={boundariesApi.data}
              hotspots={showHotspots ? hotspots?.hotspots ?? null : null}
              selection={selection?.mode === "point" ? selection : null}
              flyTo={flyTo}
              onSelectPoint={(p) => {
                setHotspotId(null);
                setSelection({ lat: p.lat, lon: p.lon, iso3: p.iso3, name: p.name, mode: "point" });
              }}
              onSelectHotspot={(id) => setHotspotId(id)}
              onReadout={setReadout}
              onTileError={(id) => setTileErrors((e) => (e[id] ? e : { ...e, [id]: "Some tiles could not be loaded from the provider. Areas without tiles are not zero." }))}
              onBasemap={setBasemap}
            />
            <div aria-live="polite" className="pointer-events-none absolute top-2 left-2 max-w-[75%] rounded-control border border-line bg-surface/95 px-2.5 py-1.5 shadow-[var(--shadow-overlay)]" hidden={!readout}>
              {readout && (
                <>
                  <p className="text-micro font-medium text-ink-2">{readout.title}</p>
                  {readout.value && <p className="tabular font-mono text-small font-semibold text-ink">{readout.value}</p>}
                  <p className="text-micro text-ink-3">{readout.detail}</p>
                </>
              )}
            </div>
          </div>
          {(dailyLayers.length > 0 || annual.length > 0) && (
            <div className="border-t border-line px-4 py-3">
              <TimeBar
                daily={dailyLayers.length && shownDate && latestShared ? { date: shownDate, earliest: earliestShared, latest: latestShared, onChange: (d) => { setDate(d); setTileErrors({}); }, compare, onCompare: setCompare } : null}
                annual={annual}
              />
            </div>
          )}
        </Panel>

        <Panel id="legend" title="What the map shows" description="Legend, time shown, opacity and source for each layer that is on.">
          <Legend entries={legend} onOpacity={(id, v) => setOpacity((o) => ({ ...o, [id]: v }))} onRemove={toggle} />
        </Panel>
      </div>

      <div className="space-y-5 xl:col-span-4">
        <Panel id="investigate" title={selectedHotspot ? "Hotspot evidence" : "Regional investigation"} description={selectedHotspot ? "Every fact behind this screening flag." : undefined}>
          {selectedHotspot ? (
            <HotspotDetail h={selectedHotspot} />
          ) : selection ? (
            <RegionPanel key={`${selection.mode}-${selection.iso3}-${selection.lat}-${selection.lon}`} selection={selection} onAsk={onAsk} />
          ) : (
            <EmptyState title="Choose a place" icon={MapPin} compact>
              Click the map, search a country or a town, or type coordinates. The panel then lists the values we have there, each with its kind, time and source.
            </EmptyState>
          )}
        </Panel>

        <Panel
          id="hotspots"
          title={hotspots ? `${hotspots.hotspots.length} screening flag${hotspots.hotspots.length === 1 ? "" : "s"} today` : "Screening flags"}
          description="Sample points where a value crossed a stated threshold."
          actions={
            <label className="flex items-center gap-1.5 text-micro text-ink-2">
              <input type="checkbox" checked={showHotspots} onChange={(e) => setShowHotspots(e.target.checked)} className="accent-[var(--accent)]" />
              On map
            </label>
          }
        >
          {hotspotsApi.status === "loading" && !hotspots && <Skeleton className="h-24" />}
          {hotspotsApi.status === "error" && <ErrorState compact title="Hotspot screening unavailable" onRetry={hotspotsApi.retry}>{hotspotsApi.error}</ErrorState>}
          {hotspots && (
            <HotspotList
              data={hotspots}
              selected={hotspotId}
              onSelect={(h) => {
                setHotspotId(h.id);
                setFlyTo({ lat: h.location.lat, lon: h.location.lon, zoom: 3.5, key: Date.now() });
              }}
            />
          )}
        </Panel>

        <Panel id="layers" title="Layers" description="Turn layers on and off. Open a layer for its dataset, resolution and limits.">
          {layersApi.data ? <LayerPanel data={layersApi.data} active={active} status={status} onToggle={toggle} /> : <Skeleton className="h-64" />}
        </Panel>
      </div>
    </div>
  );
}
