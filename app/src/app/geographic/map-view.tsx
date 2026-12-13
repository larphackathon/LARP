"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as MlMap, MapMouseEvent, GeoJSONSource, StyleSpecification, ExpressionSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { LegendSpec } from "@/config/map-layers";
import type { BoundariesResponse, ClientLayer, CountriesResponse, GridResponse, Hotspot, Readout, Selection } from "./map-types";
import { formatValue } from "@/lib/format";

/**
 * The map (MapLibre GL JS, decision 003). Basemap: OpenFreeMap vector tiles (keyless, OSM data);
 * if they cannot load within 10 s the map falls back to a plain background with our own country
 * boundaries, so the data layers still work. Every data layer is drawn from our own API: raster
 * imagery through /api/tiles, values from /api/map/*.
 */

export interface RenderLayer {
  layer: ClientLayer;
  opacity: number;
  /** Date (YYYY-MM-DD) or year for temporal raster layers */
  time?: string;
}

export interface MapViewProps {
  rasters: RenderLayer[];
  country: { layer: ClientLayer; opacity: number; data: CountriesResponse | null } | null;
  grid: { layer: ClientLayer; opacity: number; data: GridResponse | null } | null;
  boundaries: BoundariesResponse | null;
  hotspots: Hotspot[] | null;
  selection: Selection | null;
  flyTo: { lat: number; lon: number; zoom?: number; bbox?: [number, number, number, number]; key: number } | null;
  onSelectPoint: (p: { lat: number; lon: number; iso3?: string; name?: string }) => void;
  onSelectHotspot: (id: string) => void;
  onReadout: (r: Readout | null) => void;
  onTileError: (layerId: string) => void;
  onBasemap: (state: "loading" | "vector" | "fallback") => void;
}

const STYLE = { light: "https://tiles.openfreemap.org/styles/positron", dark: "https://tiles.openfreemap.org/styles/dark" };

function fallbackStyle(dark: boolean): StyleSpecification {
  return {
    version: 8,
    sources: {},
    layers: [{ id: "background", type: "background", paint: { "background-color": dark ? "#0f1a20" : "#e8eef0" } }],
  };
}

export function rampExpression(legend: LegendSpec): ExpressionSpecification | string {
  if (legend.type !== "ramp") return "#888888";
  const stops = legend.stops.flatMap((s) => [s.value, s.color]);
  return ["interpolate", ["linear"], ["get", "value"], ...stops] as unknown as ExpressionSpecification;
}

const OURS = "cip-";
const isDark = () => document.documentElement.getAttribute("data-theme") === "dark";

/** First symbol layer of the basemap, so imagery and fills go under the labels. */
function firstSymbolId(map: MlMap): string | undefined {
  return map.getStyle().layers?.find((l) => l.type === "symbol" && !l.id.startsWith(OURS))?.id;
}

function sync(map: MlMap, p: MapViewProps) {
  const style = map.getStyle();
  if (!style) return;
  const below = firstSymbolId(map);
  const wanted = new Set<string>();
  const dark = isDark();

  // 1. Raster imagery
  for (const r of p.rasters) {
    const sid = `${OURS}raster-${r.layer.id}-${r.time ?? "static"}`;
    wanted.add(sid);
    if (!map.getSource(sid)) {
      const q = r.time ? `?date=${encodeURIComponent(r.time)}` : "";
      map.addSource(sid, {
        type: "raster",
        tiles: [`${location.origin}/api/tiles/${r.layer.id}/{z}/{x}/{y}${q}`],
        tileSize: 256,
        maxzoom: (r.layer as { maxNativeZoom?: number }).maxNativeZoom ?? 8,
        attribution: r.layer.attribution,
      });
      map.addLayer({ id: sid, type: "raster", source: sid, paint: { "raster-opacity": r.opacity, "raster-fade-duration": 150 } }, map.getLayer(`${OURS}country-fill`) ? `${OURS}country-fill` : below);
    } else map.setPaintProperty(sid, "raster-opacity", r.opacity);
  }

  // 2. Country choropleth (always above imagery)
  if (p.boundaries) {
    const values = new Map((p.country?.data?.values ?? []).map((v) => [v.iso3, v]));
    const fc = {
      type: "FeatureCollection" as const,
      features: p.boundaries.features.map((f) => {
        const v = values.get(f.properties.iso3);
        return { ...f, properties: { ...f.properties, value: v?.record.value ?? null, has: v ? 1 : 0 } };
      }),
    };
    const src = map.getSource(`${OURS}countries`) as GeoJSONSource | undefined;
    if (src) src.setData(fc);
    else map.addSource(`${OURS}countries`, { type: "geojson", data: fc, attribution: "Boundaries: Natural Earth" });
    wanted.add(`${OURS}countries`);
    if (!map.getLayer(`${OURS}country-fill`)) {
      map.addLayer({ id: `${OURS}country-fill`, type: "fill", source: `${OURS}countries`, paint: { "fill-color": "#000000", "fill-opacity": 0 } }, below);
      map.addLayer({ id: `${OURS}country-line`, type: "line", source: `${OURS}countries`, paint: { "line-color": dark ? "#5b7380" : "#7d939b", "line-width": ["interpolate", ["linear"], ["zoom"], 1, 0.5, 6, 1.2] } }, below);
    }
    if (p.country?.data) {
      map.setPaintProperty(`${OURS}country-fill`, "fill-color", ["case", ["==", ["get", "has"], 1], rampExpression(p.country.layer.legend), dark ? "#2a3c45" : "#c9d2d0"] as unknown as ExpressionSpecification);
      map.setPaintProperty(`${OURS}country-fill`, "fill-opacity", ["case", ["==", ["get", "has"], 1], p.country.opacity, 0.35] as unknown as ExpressionSpecification);
    } else {
      // Transparent fill keeps countries clickable and hoverable without a data layer
      map.setPaintProperty(`${OURS}country-fill`, "fill-opacity", 0);
    }
    wanted.add(`${OURS}country-fill`);
    wanted.add(`${OURS}country-line`);
  }

  // 3. Grid sample points
  if (p.grid?.data?.records.length) {
    const fc = {
      type: "FeatureCollection" as const,
      features: p.grid.data.records
        .filter((r) => r.location.lat !== null && r.location.lon !== null)
        .map((r) => ({ type: "Feature" as const, geometry: { type: "Point" as const, coordinates: [r.location.lon!, r.location.lat!] }, properties: { value: r.value, id: r.id } })),
    };
    const src = map.getSource(`${OURS}grid`) as GeoJSONSource | undefined;
    if (src) src.setData(fc);
    else map.addSource(`${OURS}grid`, { type: "geojson", data: fc });
    if (!map.getLayer(`${OURS}grid-pts`)) {
      map.addLayer({
        id: `${OURS}grid-pts`,
        type: "circle",
        source: `${OURS}grid`,
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 0, 5, 3, 9, 6, 14],
          "circle-stroke-width": 1,
          "circle-stroke-color": dark ? "#0f1a20" : "#ffffff",
        },
      }, map.getLayer(`${OURS}hs-ring`) ? `${OURS}hs-ring` : undefined);
    }
    map.setPaintProperty(`${OURS}grid-pts`, "circle-color", ["case", ["==", ["get", "value"], null], dark ? "#3d535d" : "#b4c2be", rampExpression(p.grid.layer.legend)] as unknown as ExpressionSpecification);
    map.setPaintProperty(`${OURS}grid-pts`, "circle-opacity", p.grid.opacity);
    wanted.add(`${OURS}grid`);
    wanted.add(`${OURS}grid-pts`);
  }

  // 4. Hotspots
  if (p.hotspots?.length) {
    const fc = {
      type: "FeatureCollection" as const,
      features: p.hotspots.flatMap((h) => h.points.map((pt) => ({ type: "Feature" as const, geometry: { type: "Point" as const, coordinates: [pt.lon, pt.lat] }, properties: { id: h.id, rule: h.rule.id } }))),
    };
    const src = map.getSource(`${OURS}hotspots`) as GeoJSONSource | undefined;
    if (src) src.setData(fc);
    else map.addSource(`${OURS}hotspots`, { type: "geojson", data: fc });
    if (!map.getLayer(`${OURS}hs-ring`)) {
      map.addLayer({
        id: `${OURS}hs-ring`,
        type: "circle",
        source: `${OURS}hotspots`,
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 0, 11, 3, 16, 6, 24],
          "circle-color": "rgba(0,0,0,0)",
          "circle-stroke-width": 2.5,
          "circle-stroke-color": ["match", ["get", "rule"], "heat_forecast", "#c4532a", "heavy_rain_forecast", "#2f6db0", "pm25_who", "#6b3a5a", "#444444"] as unknown as ExpressionSpecification,
        },
      });
    }
    wanted.add(`${OURS}hotspots`);
    wanted.add(`${OURS}hs-ring`);
  }

  // Remove our layers and sources that are no longer wanted (layers first)
  for (const l of [...(map.getStyle().layers ?? [])]) if (l.id.startsWith(OURS) && !wanted.has(l.id)) map.removeLayer(l.id);
  for (const id of Object.keys(map.getStyle().sources ?? {})) if (id.startsWith(OURS) && !wanted.has(id)) map.removeSource(id);
}

export function MapView(props: MapViewProps) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const propsRef = useRef(props);
  const markerRef = useRef<import("maplibre-gl").Marker | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    propsRef.current = props;
  });

  // Create the map once (MapLibre is loaded only on this page)
  useEffect(() => {
    let cancelled = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
    let observer: MutationObserver | undefined;
    (async () => {
      let ml: typeof import("maplibre-gl");
      try {
        ml = await import("maplibre-gl");
      } catch {
        setFailed("The map library could not load. Check the connection and reload the page.");
        return;
      }
      if (cancelled || !el.current) return;
      // Worker script copied to public/vendor by scripts/copy-maplibre-worker.mjs (bundlers do not emit it)
      ml.setWorkerUrl(`${location.origin}/vendor/maplibre-gl-worker.mjs?v=${ml.getVersion()}`);
      let usingFallback = false;
      propsRef.current.onBasemap("loading");
      let map: MlMap;
      try {
        map = new ml.Map({
          container: el.current,
          style: isDark() ? STYLE.dark : STYLE.light,
          center: [20, 15],
          zoom: 1.3,
          minZoom: 0.8,
          maxZoom: 13,
          attributionControl: { compact: true },
          dragRotate: false,
          pitchWithRotate: false,
        });
      } catch {
        setFailed("This browser cannot show the map (WebGL is unavailable). The layer list, hotspots and region panel still work.");
        return;
      }
      mapRef.current = map;
      map.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
      map.addControl(new ml.ScaleControl({ unit: "metric" }), "bottom-left");
      map.touchZoomRotate.disableRotation();

      const switchToFallback = () => {
        if (usingFallback || cancelled) return;
        usingFallback = true;
        map.setStyle(fallbackStyle(isDark()));
        propsRef.current.onBasemap("fallback");
      };
      fallbackTimer = setTimeout(() => {
        if (!map.isStyleLoaded()) switchToFallback();
      }, 10_000);

      map.on("style.load", () => {
        if (!usingFallback) propsRef.current.onBasemap("vector");
        sync(map, propsRef.current);
        setReady(true);
      });
      map.on("error", (e) => {
        const sid = (e as unknown as { sourceId?: string }).sourceId;
        if (sid?.startsWith(`${OURS}raster-`)) {
          const id = propsRef.current.rasters.find((r) => sid.startsWith(`${OURS}raster-${r.layer.id}-`))?.layer.id;
          if (id) propsRef.current.onTileError(id);
        } else if (!map.isStyleLoaded() && !sid) switchToFallback();
      });

      // Theme changes swap the basemap; our layers are re-added on style.load
      observer = new MutationObserver(() => {
        if (!usingFallback) map.setStyle(isDark() ? STYLE.dark : STYLE.light);
        else map.setStyle(fallbackStyle(isDark()));
      });
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

      map.on("click", (e: MapMouseEvent) => {
        const hs = map.getLayer(`${OURS}hs-ring`) ? map.queryRenderedFeatures(e.point, { layers: [`${OURS}hs-ring`] }) : [];
        if (hs[0]) {
          propsRef.current.onSelectHotspot(String(hs[0].properties.id));
          return;
        }
        const c = map.getLayer(`${OURS}country-fill`) ? map.queryRenderedFeatures(e.point, { layers: [`${OURS}country-fill`] }) : [];
        const props0 = c[0]?.properties as { iso3?: string; name?: string } | undefined;
        propsRef.current.onSelectPoint({ lat: Math.round(e.lngLat.lat * 1e4) / 1e4, lon: Math.round(e.lngLat.wrap().lng * 1e4) / 1e4, iso3: props0?.iso3, name: props0?.name });
      });

      map.on("mousemove", (e: MapMouseEvent) => {
        const p = propsRef.current;
        const layers = [`${OURS}grid-pts`, `${OURS}hs-ring`, `${OURS}country-fill`].filter((id) => map.getLayer(id));
        const f = layers.length ? map.queryRenderedFeatures(e.point, { layers })[0] : undefined;
        map.getCanvas().style.cursor = f && f.layer.id !== `${OURS}country-fill` ? "pointer" : "";
        if (!f) return p.onReadout(null);
        if (f.layer.id === `${OURS}grid-pts` && p.grid?.data) {
          const r = p.grid.data.records.find((x) => x.id === f.properties.id);
          if (r) return p.onReadout({ title: `${p.grid.layer.name}`, value: r.value === null ? "No value" : `${formatValue(r.value)} ${p.grid.layer.legend.type === "ramp" ? p.grid.layer.legend.unitLabel : r.unit}`, detail: `Sample point ${r.location.lat?.toFixed(2)}°, ${r.location.lon?.toFixed(2)}° · ${r.kind} · ${r.time.validFrom.replace("T", " ").replace(":00Z", " UTC")}` });
        }
        if (f.layer.id === `${OURS}hs-ring` && p.hotspots) {
          const h = p.hotspots.find((x) => x.id === f.properties.id);
          if (h) return p.onReadout({ title: h.rule.name, value: `${formatValue(h.measurement.peak)} ${h.measurement.unit}`, detail: `${h.location.name} · screening flag, not a confirmed event · click for evidence` });
        }
        if (f.layer.id === `${OURS}country-fill`) {
          const name = String(f.properties.name);
          if (p.country?.data) {
            const v = p.country.data.values.find((x) => x.iso3 === f.properties.iso3);
            return p.onReadout({
              title: name,
              value: v && v.record.value !== null ? `${formatValue(v.record.value)} ${p.country.layer.legend.type === "ramp" ? p.country.layer.legend.unitLabel : v.record.unit}` : "No data for this year",
              detail: `${p.country.layer.name} · ${p.country.data.year ?? ""} · ${v ? v.record.kind : "unavailable"}`,
            });
          }
          return p.onReadout({ title: name, value: "", detail: "Click to investigate this place" });
        }
      });
      map.on("mouseout", () => propsRef.current.onReadout(null));
    })();
    return () => {
      cancelled = true;
      clearTimeout(fallbackTimer);
      observer?.disconnect();
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  // Keep layers in step with props
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !map.isStyleLoaded()) return;
    try {
      sync(map, props);
    } catch {
      /* style is reloading; style.load will sync */
    }
  }, [props, ready]);

  // Selection marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    (async () => {
      const ml = await import("maplibre-gl");
      markerRef.current?.remove();
      markerRef.current = null;
      if (props.selection) {
        const dot = document.createElement("div");
        dot.className = "size-4 rounded-full border-2 border-white bg-[var(--accent)] shadow-[0_0_0_2px_var(--accent)]";
        dot.setAttribute("aria-hidden", "true");
        markerRef.current = new ml.Marker({ element: dot }).setLngLat([props.selection.lon, props.selection.lat]).addTo(map);
      }
    })();
  }, [props.selection, ready]);

  // Programmatic navigation (search, hotspot, deep links)
  useEffect(() => {
    const map = mapRef.current;
    const f = props.flyTo;
    if (!map || !ready || !f) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (f.bbox) map.fitBounds([[f.bbox[0], f.bbox[1]], [f.bbox[2], f.bbox[3]]], { padding: 40, maxZoom: 6, animate: !reduce });
    else map.flyTo({ center: [f.lon, f.lat], zoom: f.zoom ?? Math.max(map.getZoom(), 4), animate: !reduce });
  }, [props.flyTo, ready]);

  if (failed) {
    return (
      <div className="flex h-full min-h-80 items-center justify-center rounded-control border border-line bg-surface-2 p-6 text-center text-small text-ink-2" role="alert">
        {failed}
      </div>
    );
  }
  return <div ref={el} className="h-full min-h-80 w-full" role="region" aria-label="Interactive map. Use the search box or the region list to choose a place without a mouse." />;
}
