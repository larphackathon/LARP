import type { ProvenanceRecord } from "@/core/provenance";
import type { MapLayer, LayerGroup } from "@/config/map-layers";
import type { Hotspot, RuleOutcome, HotspotRule } from "@/services/geo/hotspots";
import type { RegionContext } from "@/services/geo/region";

/** Response shapes of /api/map/* for the client (type-only imports of the server modules). */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type ClientLayer = DistributiveOmit<MapLayer, "upstream" | "legendUpstream"> & {
  productLabel: string;
  hasProviderLegend: boolean;
  latestDate: string | null;
  sourceStatus: string;
};

export interface LayersResponse {
  groups: { id: LayerGroup; label: string; description: string }[];
  layers: ClientLayer[];
}

export interface BoundariesResponse {
  type: "FeatureCollection";
  source: { name: string; licence: string; url: string; note: string };
  features: { type: "Feature"; properties: { iso3: string; name: string; continent: string }; geometry: GeoJSON.Geometry }[];
}

export interface GridResponse {
  status: "ok" | "unavailable";
  records: ProvenanceRecord[];
  sampling: { spacingDeg: number; points: number; note: string };
  unavailableReason?: string;
}

export interface CountriesResponse {
  indicator: string;
  year: number | null;
  years: { first: number; last: number } | null;
  values: { iso3: string; name: string; record: ProvenanceRecord }[];
  missing: string[];
  unavailableReason?: string;
}

export interface HotspotsResponse {
  hotspots: Hotspot[];
  rules: RuleOutcome[];
  ruleDefinitions: HotspotRule[];
  retrievedAt: string;
  sampling: string;
  errors: { sourceId: string; error: string }[];
}

export type { Hotspot, RegionContext };

export interface Selection {
  lat: number;
  lon: number;
  name?: string;
  iso3?: string | null;
  /** When the selection came from a country search, the region panel shows the country */
  mode: "point" | "country";
}

/** Value at a hovered feature, shown in the map's readout box. */
export interface Readout {
  title: string;
  value: string;
  detail: string;
}
