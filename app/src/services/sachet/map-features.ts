import {
  APPROXIMATE_AFTER_M,
  CATEGORY_HAZARD,
  evidenceRecordType,
  FRESHNESS_LABEL,
  incidentDate,
  incidentRecordType,
  MAP_RECORD_TYPES,
  type MapRecordType,
} from "@/core/sachet-map";
import { DEMO_RECORD_LABEL, DEMO_VALUE_LABEL, HAZARD_LABEL, REPORT_CATEGORY_LABEL, VERIFICATION_LABEL } from "@/core/sachet";
import type { EvidenceView, IncidentView } from "./records";

/**
 * Turns Sachet records into GeoJSON features for the map (pure: no I/O, unit-tested). Properties are flat
 * primitives because MapLibre stores feature properties that way. Every feature carries what its popup must
 * show: record type, hazard, place, the right time with its label, source, verification, freshness and the
 * DEMO label. Records without coordinates are never placed at a guessed spot: they are returned in
 * `unmapped` with the reason, and the page lists them under the map.
 */

export interface MapFeatureProps {
  id: string;
  layer: "incidents" | "evidence";
  recordType: MapRecordType;
  recordTypeLabel: string;
  hazard: string;
  hazardLabel: string;
  title: string;
  areaName: string;
  timeIso: string;
  timeLabel: string;
  sourceName: string;
  attribution: string;
  /** Incidents only: verification words; evidence: "" */
  verification: string;
  /** Evidence only: freshness words; incidents: "" (historical context does not go stale) */
  freshness: string;
  freshnessState: string;
  severity: string;
  value: string;
  precisionM: number;
  approximate: boolean;
  isDemo: boolean;
  demoLabel: string;
}

export interface MapFeature {
  type: "Feature";
  id: string;
  geometry: { type: "Point"; coordinates: [number, number] };
  properties: MapFeatureProps;
}

export interface Unmapped {
  id: string;
  title: string;
  recordTypeLabel: string;
  areaName: string | null;
  reason: string;
  isDemo: boolean;
}

export interface FeatureSet {
  type: "FeatureCollection";
  features: MapFeature[];
  unmapped: Unmapped[];
}

const validCoord = (lat: number | null, lon: number | null): lat is number => lat !== null && lon !== null && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

export function incidentFeatures(list: IncidentView[]): FeatureSet {
  const features: MapFeature[] = [];
  const unmapped: Unmapped[] = [];
  for (const i of list) {
    const type = incidentRecordType(i);
    if (!type) continue;
    const { lat, lon, precisionM } = i.location;
    if (!validCoord(lat, lon)) {
      unmapped.push({ id: i.id, title: i.title, recordTypeLabel: MAP_RECORD_TYPES[type].label, areaName: i.area?.name ?? null, reason: i.area ? "Location unavailable: only the area is recorded" : "Location unavailable", isDemo: i.isDemo });
      continue;
    }
    const when = incidentDate(i);
    const hazard = CATEGORY_HAZARD[i.type] ?? "other_environmental";
    features.push({
      type: "Feature",
      id: i.id,
      geometry: { type: "Point", coordinates: [lon!, lat] },
      properties: {
        id: i.id,
        layer: "incidents",
        recordType: type,
        recordTypeLabel: MAP_RECORD_TYPES[type].label,
        hazard,
        hazardLabel: REPORT_CATEGORY_LABEL[i.type] ?? i.type,
        title: i.title,
        areaName: i.area?.name ?? "Area not recorded",
        timeIso: when.iso,
        timeLabel: when.label,
        sourceName: i.source.name,
        attribution: i.source.attribution,
        verification: VERIFICATION_LABEL[i.verificationStatus] ?? i.verificationStatus,
        freshness: "",
        freshnessState: "",
        severity: i.severityReported,
        value: "",
        precisionM: precisionM ?? -1,
        approximate: precisionM === null || precisionM > APPROXIMATE_AFTER_M,
        isDemo: i.isDemo,
        demoLabel: i.isDemo ? DEMO_RECORD_LABEL : "",
      },
    });
  }
  return { type: "FeatureCollection", features, unmapped };
}

export function evidenceFeatures(list: EvidenceView[]): FeatureSet {
  const features: MapFeature[] = [];
  const unmapped: Unmapped[] = [];
  for (const e of list) {
    const type = evidenceRecordType(e);
    const lat = e.record.location.lat;
    const lon = e.record.location.lon;
    if (!validCoord(lat, lon)) {
      unmapped.push({ id: e.id, title: e.record.indicator.name, recordTypeLabel: MAP_RECORD_TYPES[type].label, areaName: e.area?.name ?? null, reason: "Location unavailable", isDemo: e.isDemo });
      continue;
    }
    const forecast = e.kind === "forecast";
    features.push({
      type: "Feature",
      id: e.id,
      geometry: { type: "Point", coordinates: [lon!, lat] },
      properties: {
        id: e.id,
        layer: "evidence",
        recordType: type,
        recordTypeLabel: MAP_RECORD_TYPES[type].label,
        hazard: e.hazardType,
        hazardLabel: HAZARD_LABEL[e.hazardType] ?? e.hazardType,
        title: e.record.indicator.name,
        areaName: e.area?.name ?? "Area not recorded",
        timeIso: e.validFrom,
        timeLabel: forecast ? "Forecast for" : "Valid",
        sourceName: e.source.name,
        attribution: e.record.source.attribution,
        verification: "",
        freshness: FRESHNESS_LABEL[e.freshness] ?? e.freshness,
        freshnessState: e.freshness,
        severity: "",
        value: e.value === null ? "unavailable" : `${Math.round(e.value * 100) / 100} ${e.unit}`,
        // A grid-cell value describes a cell kilometres wide, never a precise spot
        precisionM: -1,
        approximate: true,
        isDemo: e.isDemo,
        demoLabel: e.isDemo ? DEMO_VALUE_LABEL : "",
      },
    });
  }
  return { type: "FeatureCollection", features, unmapped };
}
