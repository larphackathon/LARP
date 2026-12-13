"use client";

import { useEffect, useRef, useState } from "react";
import type { GeoJSONSource, Map as MlMap, StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { AreaSummary } from "@/lib/sachet-types";

export interface AreaCollection {
  type: "FeatureCollection";
  features: { type: "Feature"; id: string; properties: AreaSummary; geometry: unknown }[];
}

const STYLE = { light: "https://tiles.openfreemap.org/styles/positron", dark: "https://tiles.openfreemap.org/styles/dark" };
const NEPAL_BOUNDS: [number, number, number, number] = [80.05, 26.34, 88.21, 30.45];
const isDark = () => document.documentElement.getAttribute("data-theme") === "dark";
const fallbackStyle = (dark: boolean): StyleSpecification => ({
  version: 8,
  sources: {},
  layers: [{ id: "background", type: "background", paint: { "background-color": dark ? "#0f1a20" : "#e8eef0" } }],
});

function addAreas(map: MlMap, data: AreaCollection | null) {
  if (!data || !map.isStyleLoaded()) return;
  const src = map.getSource("sachet-areas") as GeoJSONSource | undefined;
  if (src) {
    src.setData(data as never);
    return;
  }
  map.addSource("sachet-areas", { type: "geojson", data: data as never, promoteId: "id" });
  const dark = isDark();
  map.addLayer({
    id: "sachet-areas-fill",
    type: "fill",
    source: "sachet-areas",
    paint: { "fill-color": dark ? "#7cbcd4" : "#1d5c75", "fill-opacity": ["case", ["boolean", ["feature-state", "selected"], false], 0.28, 0.06] },
  });
  map.addLayer({ id: "sachet-areas-line", type: "line", source: "sachet-areas", paint: { "line-color": dark ? "#a4d2e3" : "#164a5f", "line-width": 0.8 } });
}

/** MapLibre canvas for the Sachet map. Prompt 4 adds hazard layers here. */
export function MapCanvas({ areas, onSelect, onBasemap }: { areas: AreaCollection | null; onSelect: (a: AreaSummary | null) => void; onBasemap: (s: "loading" | "vector" | "fallback") => void }) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const dataRef = useRef<AreaCollection | null>(areas);
  const cb = useRef({ onSelect, onBasemap });
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    cb.current = { onSelect, onBasemap };
  });

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let selectedId: string | null = null;
    (async () => {
      let ml: typeof import("maplibre-gl");
      try {
        ml = await import("maplibre-gl");
      } catch {
        setFailed("The map library could not load. Check the connection and reload the page.");
        return;
      }
      if (cancelled || !el.current) return;
      ml.setWorkerUrl(`${location.origin}/vendor/maplibre-gl-worker.mjs?v=${ml.getVersion()}`);
      let map: MlMap;
      try {
        map = new ml.Map({ container: el.current, style: isDark() ? STYLE.dark : STYLE.light, bounds: NEPAL_BOUNDS, fitBoundsOptions: { padding: 16 }, maxZoom: 13, attributionControl: { compact: true }, dragRotate: false });
      } catch {
        setFailed("This browser cannot show the map (WebGL is unavailable).");
        return;
      }
      mapRef.current = map;
      map.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
      map.addControl(new ml.ScaleControl({ unit: "metric" }), "bottom-left");
      let fallback = false;
      const switchToFallback = () => {
        if (fallback || cancelled) return;
        fallback = true;
        map.setStyle(fallbackStyle(isDark()));
        cb.current.onBasemap("fallback");
      };
      timer = setTimeout(() => {
        if (!map.isStyleLoaded()) switchToFallback();
      }, 10_000);
      // The basemap style failed to load (offline, blocked host): draw our boundaries on a plain background
      map.on("error", (e) => {
        const sid = (e as unknown as { sourceId?: string }).sourceId;
        if (!sid && !map.isStyleLoaded()) switchToFallback();
      });
      let fitted = false;
      map.on("style.load", () => {
        if (!fallback) cb.current.onBasemap("vector");
        if (!fitted) {
          fitted = true;
          map.resize();
          map.fitBounds(NEPAL_BOUNDS, { padding: 12, duration: 0 });
        }
        addAreas(map, dataRef.current);
      });
      map.on("click", (e) => {
        const f = map.queryRenderedFeatures(e.point, { layers: ["sachet-areas-fill"] })[0];
        if (selectedId) map.setFeatureState({ source: "sachet-areas", id: selectedId }, { selected: false });
        selectedId = f ? String(f.id) : null;
        if (selectedId) map.setFeatureState({ source: "sachet-areas", id: selectedId }, { selected: true });
        const props = f ? dataRef.current?.features.find((x) => x.id === selectedId)?.properties ?? null : null;
        cb.current.onSelect(props);
      });
      map.on("mousemove", (e) => {
        const hit = map.queryRenderedFeatures(e.point, { layers: ["sachet-areas-fill"] }).length > 0;
        map.getCanvas().style.cursor = hit ? "pointer" : "";
      });
    })();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    dataRef.current = areas;
    if (mapRef.current) addAreas(mapRef.current, areas);
  }, [areas]);

  if (failed) return <p className="p-4 text-small text-ink-2">{failed}</p>;
  return <div ref={el} className="h-full w-full" role="region" aria-label="Map of Nepal's districts" />;
}
