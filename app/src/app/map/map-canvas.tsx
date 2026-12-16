"use client";

import { useEffect, useRef, useState } from "react";
import type { GeoJSONSource, Map as MlMap, MapGeoJSONFeature, StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { AreaSummary } from "@/lib/sachet-types";
import type { DistrictRisk, FeatureSet, MapFeatureProps } from "@/lib/sachet-map-types";
import { MAP_RECORD_TYPES, type MapRecordType } from "@/core/sachet-map";
import { RISK_LEVEL_META, type RiskLevel } from "@/core/sachet";
import { pointInGeometry, type BBox, type Geometry } from "@/services/geo/geometry";
import type { LonLat } from "@/services/geo/spatial";
import { loadMapLibre } from "@/lib/maplibre";
import { NEPAL_BOUNDS } from "./map-requests";
import { iconName, markerImage, patternImage, patternName, RISK_FILL } from "@/modules/sachet/map-symbols";

export { NEPAL_BOUNDS };

export interface AreaCollection {
  type: "FeatureCollection";
  features: { type: "Feature"; id: string; properties: AreaSummary; geometry: unknown }[];
}

export interface MapLayersOn {
  risk: boolean;
  boundaries: boolean;
  incidents: boolean;
  evidence: boolean;
}

export interface MapCanvasProps {
  districts: AreaCollection | null;
  risk: Record<string, DistrictRisk> | null;
  incidents: FeatureSet | null;
  evidence: FeatureSet | null;
  layers: MapLayersOn;
  route: LonLat[];
  drawing: boolean;
  selectedAreaId: string | null;
  placePoint: { lat: number; lon: number } | null;
  focus: { bbox: BBox; key: number } | null;
  onAreaClick: (areaId: string, at: { lat: number; lon: number }) => void;
  onFeatureClick: (p: MapFeatureProps, at: { lat: number; lon: number }) => void;
  onRouteClick: (at: { lat: number; lon: number }) => void;
  onView: (bbox: BBox) => void;
  onBasemap: (s: "loading" | "vector" | "fallback") => void;
  onFail: (reason: string) => void;
}

const STYLE = { light: "https://tiles.openfreemap.org/styles/positron", dark: "https://tiles.openfreemap.org/styles/dark" };
const isDark = () => document.documentElement.getAttribute("data-scheme") === "dark";
const fallbackStyle = (dark: boolean): StyleSpecification => ({
  version: 8,
  sources: {},
  layers: [{ id: "background", type: "background", paint: { "background-color": dark ? "#0f1a20" : "#e8eef0" } }],
});

const RECORD_TYPES = Object.keys(MAP_RECORD_TYPES) as MapRecordType[];
const LEVELS = Object.keys(RISK_LEVEL_META) as RiskLevel[];
const EMPTY = { type: "FeatureCollection" as const, features: [] as never[] };

/** A point inside a district for its label: the bbox centre if inside, otherwise the first grid point that is. */
function labelPoint(f: AreaCollection["features"][number]): [number, number] | null {
  const b = f.properties.bbox;
  if (!b) return null;
  const g = f.geometry as Geometry;
  const c = { lon: (b[0] + b[2]) / 2, lat: (b[1] + b[3]) / 2 };
  if (pointInGeometry(c, g)) return [c.lon, c.lat];
  for (let i = 1; i < 8; i++)
    for (let j = 1; j < 8; j++) {
      const p = { lat: b[1] + ((b[3] - b[1]) * i) / 8, lon: b[0] + ((b[2] - b[0]) * j) / 8 };
      if (pointInGeometry(p, g)) return [p.lon, p.lat];
    }
  return [c.lon, c.lat];
}

export function riskKey(r: DistrictRisk | undefined): string {
  if (!r || r.state === "not_assessed") return "not_assessed";
  if (r.state === "expired") return "expired";
  return r.highest ?? "insufficient_data";
}
const RISK_TEXT: Record<string, string> = {
  not_assessed: "Not assessed",
  expired: "Expired",
  insufficient_data: "No level",
  low: "Low concern",
  moderate: "Moderate",
  high: "High",
  critical: "Critical",
};

function districtData(d: AreaCollection | null, risk: Record<string, DistrictRisk> | null) {
  if (!d) return { areas: EMPTY, labels: EMPTY };
  const areas = { type: "FeatureCollection" as const, features: d.features.map((f) => ({ ...f, properties: { ...f.properties, bbox: undefined, riskKey: riskKey(risk?.[f.id]) } })) };
  const labels = {
    type: "FeatureCollection" as const,
    features: d.features.flatMap((f) => {
      const p = labelPoint(f);
      const key = riskKey(risk?.[f.id]);
      return p ? [{ type: "Feature" as const, id: f.id, properties: { name: f.properties.name.replace(/ District$/, ""), risk: RISK_TEXT[key] }, geometry: { type: "Point" as const, coordinates: p } }] : [];
    }),
  };
  return { areas, labels };
}

const routeData = (route: LonLat[]) => ({
  type: "FeatureCollection" as const,
  features: [
    ...(route.length > 1 ? [{ type: "Feature" as const, properties: { kind: "line" }, geometry: { type: "LineString" as const, coordinates: route } }] : []),
    // A at the start, B at the end, numbers between, so a drawn route always shows where it begins and ends
    ...route.map((c, i) => ({
      type: "Feature" as const,
      properties: { kind: "vertex", n: i + 1, label: route.length > 1 && i === route.length - 1 ? "B" : i === 0 ? "A" : String(i + 1), end: i === 0 || i === route.length - 1 ? 1 : 0 },
      geometry: { type: "Point" as const, coordinates: c },
    })),
  ],
});

const pointData = (p: { lat: number; lon: number } | null) => ({
  type: "FeatureCollection" as const,
  features: p ? [{ type: "Feature" as const, properties: {}, geometry: { type: "Point" as const, coordinates: [p.lon, p.lat] } }] : [],
});

/**
 * Standard User Timing marks for the map's load stages (read by the performance check in
 * docs/sachet/MAP_PERFORMANCE_OPTIMIZATION.md). Local to the browser: nothing is sent anywhere.
 */
function mark(name: string) {
  try {
    if (performance.getEntriesByName(`sachet-map:${name}`).length < 20) performance.mark(`sachet-map:${name}`);
  } catch {
    /* User Timing unavailable */
  }
}

/** Sources whose new data should be marked as drawn at the map's next idle. */
const drawnPending = new WeakMap<MlMap, Set<string>>();
function markWhenDrawn(map: MlMap, what: string) {
  let set = drawnPending.get(map);
  if (!set) drawnPending.set(map, (set = new Set()));
  set.add(what);
}

function setData(map: MlMap, id: string, data: unknown) {
  (map.getSource(id) as GeoJSONSource | undefined)?.setData(data as never);
}

/** Adds every Sachet source, image and layer that the current style lacks. Safe to call repeatedly. */
function ensureLayers(map: MlMap, p: MapCanvasProps) {
  if (!map.isStyleLoaded() || map.getSource("sachet-areas")) return;
  const glyphs = !!map.getStyle().glyphs;
  for (const t of RECORD_TYPES)
    for (const demo of [false, true]) {
      const img = markerImage(t, demo);
      if (img && !map.hasImage(iconName(t, demo))) map.addImage(iconName(t, demo), img, { pixelRatio: 2 });
    }
  for (const l of LEVELS) {
    const img = patternImage(l);
    if (img && !map.hasImage(patternName(l))) map.addImage(patternName(l), img, { pixelRatio: 2 });
  }
  const dark = isDark();
  const { areas, labels } = districtData(p.districts, p.risk);
  map.addSource("sachet-areas", { type: "geojson", data: areas as never, promoteId: "id" });
  map.addSource("sachet-area-labels", { type: "geojson", data: labels as never });
  map.addSource("sachet-incidents", { type: "geojson", data: (p.incidents ?? EMPTY) as never, cluster: glyphs, clusterRadius: 36, clusterMaxZoom: 10 });
  map.addSource("sachet-evidence", { type: "geojson", data: (p.evidence ?? EMPTY) as never });
  map.addSource("sachet-route", { type: "geojson", data: routeData(p.route) as never });
  map.addSource("sachet-place", { type: "geojson", data: pointData(p.placePoint) as never });

  const fillColor = ["match", ["get", "riskKey"], ...LEVELS.flatMap((l) => [l, RISK_FILL[l]]), "rgba(0,0,0,0)"];
  map.addLayer({ id: "sachet-risk-tint", type: "fill", source: "sachet-areas", paint: { "fill-color": fillColor as never, "fill-opacity": ["case", ["==", ["get", "riskKey"], "insufficient_data"], 0.22, 0.16] } });
  map.addLayer({
    id: "sachet-risk-pattern",
    type: "fill",
    source: "sachet-areas",
    filter: ["in", ["get", "riskKey"], ["literal", ["low", "moderate", "high", "critical"]]],
    paint: { "fill-pattern": ["match", ["get", "riskKey"], ...LEVELS.filter((l) => l !== "insufficient_data").flatMap((l) => [l, patternName(l)]), patternName("low")] as never },
  });
  // Transparent hit area so a district can be selected with the risk layer off
  map.addLayer({ id: "sachet-areas-hit", type: "fill", source: "sachet-areas", paint: { "fill-color": "#000000", "fill-opacity": 0 } });
  map.addLayer({ id: "sachet-areas-line", type: "line", source: "sachet-areas", paint: { "line-color": dark ? "#a4d2e3" : "#164a5f", "line-width": 0.8, "line-opacity": 0.85 } });
  map.addLayer({ id: "sachet-areas-selected", type: "line", source: "sachet-areas", filter: ["==", ["get", "id"], p.selectedAreaId ?? ""], paint: { "line-color": dark ? "#ffffff" : "#0b2a36", "line-width": 3 } });
  if (glyphs) {
    map.addLayer({
      id: "sachet-risk-labels",
      type: "symbol",
      source: "sachet-area-labels",
      minzoom: 7.4,
      layout: { "text-field": ["format", ["get", "name"], {}, "\n", {}, ["get", "risk"], { "font-scale": 0.85 }], "text-size": 11, "text-max-width": 8 },
      paint: { "text-color": dark ? "#e6eef0" : "#16262d", "text-halo-color": dark ? "#0f1a20" : "#ffffff", "text-halo-width": 1.4 },
    });
  }
  map.addLayer({
    id: "sachet-evidence-symbols",
    type: "symbol",
    source: "sachet-evidence",
    layout: { "icon-image": ["concat", "sachet-", ["get", "recordType"], ["case", ["get", "isDemo"], "-demo", ""]], "icon-allow-overlap": true, "icon-size": 0.9 },
  });
  if (glyphs) {
    map.addLayer({ id: "sachet-clusters", type: "circle", source: "sachet-incidents", filter: ["has", "point_count"], paint: { "circle-color": "#ffffff", "circle-stroke-color": "#1f3640", "circle-stroke-width": 2, "circle-radius": ["step", ["get", "point_count"], 13, 10, 17, 50, 22] } });
    map.addLayer({ id: "sachet-cluster-count", type: "symbol", source: "sachet-incidents", filter: ["has", "point_count"], layout: { "text-field": ["get", "point_count_abbreviated"], "text-size": 12 }, paint: { "text-color": "#1f3640" } });
  }
  map.addLayer({
    id: "sachet-incident-symbols",
    type: "symbol",
    source: "sachet-incidents",
    filter: ["!", ["has", "point_count"]],
    layout: { "icon-image": ["concat", "sachet-", ["get", "recordType"], ["case", ["get", "isDemo"], "-demo", ""]], "icon-allow-overlap": true },
  });
  const routeColor = dark ? "#7CBCD4" : "#1D5C75";
  const halo = dark ? "#0F1A20" : "#FFFFFF";
  map.addLayer({ id: "sachet-route-casing", type: "line", source: "sachet-route", filter: ["==", ["get", "kind"], "line"], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": halo, "line-width": 8, "line-opacity": 0.85 } });
  map.addLayer({ id: "sachet-route-line", type: "line", source: "sachet-route", filter: ["==", ["get", "kind"], "line"], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": routeColor, "line-width": 4.5 } });
  map.addLayer({ id: "sachet-route-vertices", type: "circle", source: "sachet-route", filter: ["==", ["get", "kind"], "vertex"], paint: { "circle-radius": ["case", ["==", ["get", "end"], 1], 12, 8], "circle-color": ["case", ["==", ["get", "end"], 1], routeColor, halo], "circle-stroke-color": ["case", ["==", ["get", "end"], 1], halo, routeColor], "circle-stroke-width": 3 } });
  if (glyphs) map.addLayer({ id: "sachet-route-labels", type: "symbol", source: "sachet-route", filter: ["all", ["==", ["get", "kind"], "vertex"], ["==", ["get", "end"], 1]], layout: { "text-field": ["get", "label"], "text-size": 13, "text-allow-overlap": true, "text-ignore-placement": true }, paint: { "text-color": halo } });
  // Place pin: a filled dot with a halo, so a searched or clicked place is easy to see on any basemap
  map.addLayer({ id: "sachet-place-halo", type: "circle", source: "sachet-place", paint: { "circle-radius": 16, "circle-color": routeColor, "circle-opacity": 0.22 } });
  map.addLayer({ id: "sachet-place-point", type: "circle", source: "sachet-place", paint: { "circle-radius": 8, "circle-color": routeColor, "circle-stroke-color": halo, "circle-stroke-width": 3 } });
  applyVisibility(map, p.layers);
  mark("layers");
  if (p.districts) markWhenDrawn(map, "areas");
  if (p.incidents) markWhenDrawn(map, "incidents");
  if (p.evidence) markWhenDrawn(map, "evidence");
}

function applyVisibility(map: MlMap, l: MapLayersOn) {
  const vis = (id: string, on: boolean) => map.getLayer(id) && map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
  vis("sachet-risk-tint", l.risk);
  vis("sachet-risk-pattern", l.risk);
  vis("sachet-risk-labels", l.risk || l.boundaries);
  vis("sachet-areas-line", l.boundaries);
  for (const id of ["sachet-incident-symbols", "sachet-clusters", "sachet-cluster-count"]) vis(id, l.incidents);
  vis("sachet-evidence-symbols", l.evidence);
}

const CLICKABLE = ["sachet-incident-symbols", "sachet-evidence-symbols", "sachet-clusters"];

/** MapLibre canvas for the Sachet hazard map. All data comes from props (fetched from /api/sachet/*). */
export function MapCanvas(props: MapCanvasProps) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const propsRef = useRef(props);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    propsRef.current = props;
  });

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fail = (reason: string) => {
      setFailed(reason);
      propsRef.current.onFail(reason);
    };
    (async () => {
      let ml: typeof import("maplibre-gl");
      try {
        ml = await loadMapLibre();
      } catch {
        fail("The map library could not load. The lists and checks beside the map still work.");
        return;
      }
      mark("lib");
      if (cancelled || !el.current) return;
      let map: MlMap;
      try {
        map = new ml.Map({ container: el.current, style: isDark() ? STYLE.dark : STYLE.light, bounds: NEPAL_BOUNDS, fitBoundsOptions: { padding: 16 }, maxZoom: 14, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false });
      } catch {
        fail("This browser cannot show the map (WebGL is unavailable). The lists and checks beside the map still work.");
        return;
      }
      mapRef.current = map;
      mark("created");
      map.on("idle", () => {
        const set = drawnPending.get(map);
        if (!set?.size) return;
        for (const w of set) mark(`${w}-drawn`);
        set.clear();
      });
      map.touchZoomRotate.disableRotation();
      map.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
      map.addControl(new ml.ScaleControl({ unit: "metric" }), "bottom-left");
      let fallback = false;
      const switchToFallback = () => {
        if (fallback || cancelled) return;
        fallback = true;
        map.setStyle(fallbackStyle(isDark()));
        propsRef.current.onBasemap("fallback");
      };
      timer = setTimeout(() => {
        if (!map.isStyleLoaded()) switchToFallback();
      }, 10_000);
      map.on("error", (e) => {
        const sid = (e as unknown as { sourceId?: string }).sourceId;
        if (!sid && !map.isStyleLoaded()) switchToFallback();
      });
      let fitted = false;
      map.on("style.load", () => {
        mark(fallback ? "style-fallback" : "style");
        if (!fallback) propsRef.current.onBasemap("vector");
        if (!fitted) {
          fitted = true;
          map.resize();
          map.fitBounds(NEPAL_BOUNDS, { padding: 12, duration: 0 });
        }
        ensureLayers(map, propsRef.current);
      });
      map.on("moveend", () => {
        const b = map.getBounds();
        propsRef.current.onView([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]);
      });
      map.on("click", (e) => {
        const at = { lat: e.lngLat.lat, lon: e.lngLat.lng };
        if (propsRef.current.drawing) {
          propsRef.current.onRouteClick(at);
          return;
        }
        const layers = CLICKABLE.filter((id) => map.getLayer(id));
        const hit: MapGeoJSONFeature | undefined = layers.length ? map.queryRenderedFeatures(e.point, { layers })[0] : undefined;
        if (hit?.layer.id === "sachet-clusters") {
          const src = map.getSource("sachet-incidents") as GeoJSONSource;
          src.getClusterExpansionZoom(hit.properties.cluster_id as number).then((z) => map.easeTo({ center: e.lngLat, zoom: z }));
          return;
        }
        if (hit) {
          const c = hit.geometry.type === "Point" ? (hit.geometry.coordinates as [number, number]) : [at.lon, at.lat];
          propsRef.current.onFeatureClick(hit.properties as unknown as MapFeatureProps, { lon: c[0], lat: c[1] });
          return;
        }
        const area = map.getLayer("sachet-areas-hit") ? map.queryRenderedFeatures(e.point, { layers: ["sachet-areas-hit"] })[0] : undefined;
        if (area) propsRef.current.onAreaClick(String(area.id ?? area.properties.id), at);
      });
      map.on("mousemove", (e) => {
        if (propsRef.current.drawing) {
          map.getCanvas().style.cursor = "crosshair";
          return;
        }
        const layers = [...CLICKABLE, "sachet-areas-hit"].filter((id) => map.getLayer(id));
        map.getCanvas().style.cursor = layers.length && map.queryRenderedFeatures(e.point, { layers }).length ? "pointer" : "";
      });
    })();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  const { districts, risk, incidents, evidence, route, placePoint, layers, selectedAreaId, focus } = props;

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!map.getSource("sachet-areas")) return ensureLayers(map, propsRef.current);
    const { areas, labels } = districtData(districts, risk);
    setData(map, "sachet-areas", areas);
    setData(map, "sachet-area-labels", labels);
    if (districts) markWhenDrawn(map, "areas");
  }, [districts, risk]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map?.getSource("sachet-incidents")) return;
    setData(map, "sachet-incidents", incidents ?? EMPTY);
    if (incidents) markWhenDrawn(map, "incidents");
  }, [incidents]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map?.getSource("sachet-evidence")) return;
    setData(map, "sachet-evidence", evidence ?? EMPTY);
    if (evidence) markWhenDrawn(map, "evidence");
  }, [evidence]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map?.getSource("sachet-route")) return;
    setData(map, "sachet-route", routeData(route));
    // Bring the whole route into view, but only when part of it is off screen (no jumping while drawing)
    if (route.length > 1) {
      const view = map.getBounds();
      if (route.some(([lon, lat]) => !view.contains([lon, lat]))) {
        const lons = route.map((c) => c[0]);
        const lats = route.map((c) => c[1]);
        map.fitBounds([Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)], { padding: 60, maxZoom: 12, duration: 500 });
      }
    }
  }, [route]);
  useEffect(() => {
    const map = mapRef.current;
    if (map?.getSource("sachet-place")) setData(map, "sachet-place", pointData(placePoint));
  }, [placePoint]);
  useEffect(() => {
    if (mapRef.current?.isStyleLoaded()) applyVisibility(mapRef.current, layers);
  }, [layers]);
  useEffect(() => {
    const map = mapRef.current;
    if (map?.getLayer("sachet-areas-selected")) map.setFilter("sachet-areas-selected", ["==", ["get", "id"], selectedAreaId ?? ""]);
  }, [selectedAreaId]);
  useEffect(() => {
    if (focus && mapRef.current) mapRef.current.fitBounds(focus.bbox, { padding: 40, maxZoom: 11, duration: 600 });
  }, [focus]);

  if (failed) return <p className="p-4 text-small text-ink-2">{failed}</p>;
  return <div ref={el} className="h-full w-full" role="region" aria-label="Hazard map of Nepal. The lists beside the map give the same information without the map." />;
}
