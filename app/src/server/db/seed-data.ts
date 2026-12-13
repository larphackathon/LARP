/**
 * Sachet seed data. Two parts, kept apart on purpose:
 *
 * 1. Reference data that is real: Nepal's 7 provinces and 77 districts with boundaries from a
 *    licence-checked file, and the data-source list (mirrors src/core/sources.ts).
 * 2. DEMO data that is fictional: users, reports, one verified demo incident, one wildlife-context
 *    example, illustrative weather and air-quality values, one example risk assessment and one draft
 *    alert. Every one of these rows has is_demo = true and carries DEMO_RECORD_LABEL or
 *    DEMO_VALUE_LABEL. None describes a real event or measurement.
 *
 * Chitwan District is the worked example (ARCHITECTURE D12); Kathmandu is the second district.
 * Relative .ts imports only (loaded by app/scripts with plain Node).
 */
import districts from "../../data/sachet/nepal-districts.json" with { type: "json" };
import { DEMO_RECORD_LABEL, DEMO_VALUE_LABEL } from "../../core/sachet.ts";
import { areaSlug, stableUuid } from "./ids.ts";

type Position = number[];
type PolygonCoords = Position[][];
interface DistrictFeature {
  properties: { district: string; province: number; hq: string };
  geometry: { type: "Polygon"; coordinates: PolygonCoords } | { type: "MultiPolygon"; coordinates: PolygonCoords[] };
}

export const BOUNDARY_SOURCE =
  "nepal-geojson 5.0.0-alpha (npm, MIT licence, (c) 2018 Aashish Manandhar), district polygons simplified at 0.003° by Sachet. " +
  "Indicative boundaries for display and point lookup, not an official survey. Province and country shapes are the union of their districts.";

/** Province numbers as used in the boundary file, with the names adopted by each provincial assembly. */
export const PROVINCES: Record<number, string> = {
  1: "Koshi",
  2: "Madhesh",
  3: "Bagmati",
  4: "Gandaki",
  5: "Lumbini",
  6: "Karnali",
  7: "Sudurpashchim",
};

function polygonsOf(f: DistrictFeature): PolygonCoords[] {
  return f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
}

function bboxOf(polys: PolygonCoords[]) {
  let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity;
  for (const poly of polys)
    for (const ring of poly)
      for (const [x, y] of ring) {
        if (x < minLon) minLon = x;
        if (x > maxLon) maxLon = x;
        if (y < minLat) minLat = y;
        if (y > maxLat) maxLat = y;
      }
  return { minLon, minLat, maxLon, maxLat };
}

export interface AreaSeed {
  id: string;
  slug: string;
  name: string;
  level: "country" | "province" | "district";
  parentId: string | null;
  geometry: { type: "MultiPolygon" | "Polygon"; coordinates: unknown };
  minLon: number;
  minLat: number;
  maxLon: number;
  maxLat: number;
  boundarySource: string;
}

export function buildAreas(): AreaSeed[] {
  const features = (districts as unknown as { features: DistrictFeature[] }).features;
  const countrySlug = areaSlug("country", "Nepal");
  const countryId = stableUuid(`area:${countrySlug}`);
  const all = features.flatMap(polygonsOf);
  const out: AreaSeed[] = [
    { id: countryId, slug: countrySlug, name: "Nepal", level: "country", parentId: null, geometry: { type: "MultiPolygon", coordinates: all }, ...bboxOf(all), boundarySource: BOUNDARY_SOURCE },
  ];
  for (const [num, name] of Object.entries(PROVINCES)) {
    const polys = features.filter((f) => f.properties.province === Number(num)).flatMap(polygonsOf);
    const slug = areaSlug("province", name);
    out.push({ id: stableUuid(`area:${slug}`), slug, name: `${name} Province`, level: "province", parentId: countryId, geometry: { type: "MultiPolygon", coordinates: polys }, ...bboxOf(polys), boundarySource: BOUNDARY_SOURCE });
  }
  for (const f of features) {
    const slug = areaSlug("district", f.properties.district);
    const provinceSlug = areaSlug("province", PROVINCES[f.properties.province]);
    out.push({
      id: stableUuid(`area:${slug}`),
      slug,
      name: `${f.properties.district} District`,
      level: "district",
      parentId: stableUuid(`area:${provinceSlug}`),
      geometry: f.geometry,
      ...bboxOf(polygonsOf(f)),
      boundarySource: BOUNDARY_SOURCE,
    });
  }
  return out;
}

export const areaId = (level: "country" | "province" | "district", name: string) => stableUuid(`area:${areaSlug(level, name)}`);
export const CHITWAN = areaId("district", "Chitwan");
export const KATHMANDU = areaId("district", "Kathmandu");
export const BAGMATI = areaId("province", "Bagmati");

const OPEN_METEO = "Weather data by Open-Meteo.com (CC BY 4.0)";
export const DATA_SOURCES = [
  { id: "open-meteo", name: "Open-Meteo Forecast", provider: "Open-Meteo.com", sourceType: "weather_model", sourceUrl: "https://open-meteo.com/en/docs", description: "Modelled current conditions and daily forecasts. The adapter is built and tested; Sachet ingestion arrives in Prompt 3.", licence: "CC BY 4.0; free tier is non-commercial only", attribution: OPEN_METEO, updateFrequency: "Hourly", connection: "live" },
  { id: "open-meteo-air-quality", name: "Open-Meteo Air Quality (CAMS)", provider: "Open-Meteo.com with Copernicus Atmosphere Monitoring Service", sourceType: "air_quality_model", sourceUrl: "https://open-meteo.com/en/docs/air-quality-api", description: "Modelled pollutant concentrations. Not station measurements.", licence: "CC BY 4.0 (Open-Meteo); CAMS data under the Copernicus licence", attribution: `${OPEN_METEO}; generated using Copernicus Atmosphere Monitoring Service (CAMS) information`, updateFrequency: "Every 12 hours (global domain)", connection: "live" },
  { id: "open-meteo-flood", name: "Open-Meteo Flood (GloFAS)", provider: "Open-Meteo.com with Copernicus Emergency Management Service", sourceType: "hydrology_model", sourceUrl: "https://open-meteo.com/en/docs/flood-api", description: "Simulated daily river discharge. The nearest modelled river may not be the river at a place.", licence: "CC BY 4.0 (Open-Meteo); GloFAS under the Copernicus licence", attribution: `${OPEN_METEO}; generated using Copernicus Emergency Management Service (GloFAS) information`, updateFrequency: "Daily", connection: "live" },
  { id: "nasa-firms", name: "NASA FIRMS", provider: "NASA", sourceType: "satellite_fire", sourceUrl: "https://firms.modaps.eosdis.nasa.gov/api/", description: "Active fire detections. Needs NASA_FIRMS_MAP_KEY; not connected in this build.", licence: "Not verified", attribution: "NASA FIRMS", updateFrequency: "Near real time", connection: "placeholder" },
  { id: "openaq", name: "OpenAQ v3", provider: "OpenAQ", sourceType: "air_quality_stations", sourceUrl: "https://docs.openaq.org/", description: "Air-quality station measurements. Needs OPENAQ_API_KEY; not connected in this build.", licence: "Each upstream provider's licence applies; attribution to OpenAQ required", attribution: "Air-quality data from OpenAQ and its upstream providers", updateFrequency: "Hourly", connection: "placeholder" },
  { id: "bipad-portal", name: "BIPAD Portal (Government of Nepal)", provider: "National Disaster Risk Reduction and Management Authority, Nepal", sourceType: "disaster_records", sourceUrl: "https://bipadportal.gov.np/", description: "Nepal's disaster information portal. Access, terms and API not yet verified (Prompt 3). Not connected.", licence: "Not verified", attribution: "BIPAD Portal, Government of Nepal", updateFrequency: null, connection: "placeholder" },
  { id: "dhm-nepal", name: "Department of Hydrology and Meteorology, Nepal", provider: "Government of Nepal", sourceType: "official_hydromet", sourceUrl: "https://www.dhm.gov.np/", description: "Official forecasts, warnings and station data. Access and terms not yet verified (Prompt 3). Not connected.", licence: "Not verified", attribution: "Department of Hydrology and Meteorology, Nepal", updateFrequency: null, connection: "placeholder" },
  { id: "sachet-boundaries", name: "Nepal district boundaries (nepal-geojson)", provider: "nepal-geojson by Aashish Manandhar", sourceType: "boundaries", sourceUrl: "https://github.com/Acesmndr/nepal-geojson", description: "Province and district polygons stored in the repo. Local-level and ward boundaries need a licensed source and are not loaded.", licence: "MIT", attribution: "District boundaries: nepal-geojson (MIT), simplified", updateFrequency: null, connection: "curated" },
  { id: "nepal-wildlife-compilation-2026", name: "Nepal out-of-habitat wildlife compilation (2000–2026)", provider: "Uploaded compilation PDF; underlying sources listed in its section 7", sourceType: "compiled_secondary", sourceUrl: null, description: "District-level conflict status, species and damage notes for all 77 districts. Compiled secondary synthesis: no coordinates or dated events, and the cited sources were not checked. Licence not stated.", licence: "Not stated in the PDF", attribution: "Nepal Out-of-Habitat Wildlife Encounters & Hotspots (2000–2026), uploaded compilation; cites DNPWC, NTNC, Baral et al. (2022) and others", updateFrequency: null, connection: "curated" },
  { id: "sachet-demo", name: "Sachet demonstration records", provider: "Sachet (this project)", sourceType: "demo", sourceUrl: null, description: "Fictional records that show how the interface handles each kind of information. Never real events or measurements.", licence: "Fictional, written for this project", attribution: DEMO_RECORD_LABEL, updateFrequency: null, connection: "demo" },
] as const;

export const ROLES_SEED = [
  { key: "viewer", displayName: "Demo Viewer", role: "viewer", tier: null, scopes: [] as string[] },
  { key: "reporter", displayName: "Demo Reporter · Chitwan", role: "reporter", tier: null, scopes: [CHITWAN] },
  { key: "verifier", displayName: "Demo Verifier · Chitwan", role: "verifier", tier: null, scopes: [CHITWAN] },
  { key: "author", displayName: "Demo Alert Author · Chitwan", role: "author", tier: null, scopes: [CHITWAN] },
  { key: "approver", displayName: "Demo Approver · Chitwan", role: "approver", tier: "watch", scopes: [CHITWAN] },
  // Prompt 5: the only account that may approve the `warning` tier. A province scope covers the districts inside it.
  { key: "approver-senior", displayName: "Demo Senior Approver · Bagmati Province", role: "approver", tier: "warning", scopes: [BAGMATI] },
  { key: "operator", displayName: "Demo Operator", role: "operator", tier: null, scopes: [] as string[] },
  { key: "admin", displayName: "Demo Admin", role: "admin", tier: null, scopes: [] as string[] },
] as const;
export const userId = (key: string) => stableUuid(`user:${key}`);

/** Fixed times, so the demo is reproducible. They will show as stale, which is correct. */
export const SEED_TIMES = {
  observation: "2026-12-12T06:00:00.000Z",
  forecastIssued: "2026-12-12T00:00:00.000Z",
  forecastFrom: "2026-12-12T00:00:00.000Z",
  forecastTo: "2026-12-13T00:00:00.000Z",
  retrieved: "2026-12-12T06:10:00.000Z",
  verifiedOccurred: "2026-12-11T17:30:00.000Z",
  verifiedReported: "2026-12-11T18:05:00.000Z",
  verifiedDecided: "2026-12-11T20:40:00.000Z",
  unverifiedReported: "2026-12-12T05:20:00.000Z",
  wildlifeContext: "2026-11-20T00:00:00.000Z",
  assessed: "2026-12-12T06:15:00.000Z",
  assessmentValidUntil: "2026-12-12T18:15:00.000Z",
  alertExpires: "2026-12-13T06:00:00.000Z",
};

const DEMO_SOURCE_URL = "https://github.com/larphackathon/larp/blob/main/app/src/server/db/seed-data.ts";

function demoRecord(o: { key: string; kind: "observed" | "forecast"; code: string; name: string; value: number; unit: string; lat: number; lon: number; validFrom: string; validTo?: string; issuedAt?: string; resolution: "instant" | "P1D" | "PT1H" }) {
  return {
    id: `demo-${o.key}`,
    kind: o.kind,
    source: { providerId: "sachet-demo", datasetId: "sachet-demo-seed", url: DEMO_SOURCE_URL, licence: "Fictional, written for this project", attribution: DEMO_VALUE_LABEL },
    indicator: { code: o.code, name: o.name },
    value: o.value,
    unit: o.unit,
    location: { lat: o.lat, lon: o.lon, name: "Chitwan District (demo point)", country: "NPL", scope: "point" as const },
    time: { validFrom: o.validFrom, validTo: o.validTo, issuedAt: o.issuedAt, retrievedAt: SEED_TIMES.retrieved, timezone: "Asia/Kathmandu" },
    temporalResolution: o.resolution,
    updateFrequency: "P1D",
    quality: { flags: ["demo"], limitations: [DEMO_VALUE_LABEL], validation: [], stale: true },
    processing: { status: "as_reported" as const, steps: ["Written by hand for the demo seed"] },
  };
}

/** Demo point near Bharatpur, inside the Chitwan District polygon. */
const CHITWAN_POINT = { lat: 27.6766, lon: 84.4333 };

export const EVIDENCE = [
  {
    id: stableUuid("evidence:demo-temperature"),
    hazardType: "heat",
    indicator: "temperature_2m",
    kind: "observed" as const,
    value: 17.4,
    unit: "Cel",
    validFrom: SEED_TIMES.observation,
    record: demoRecord({ key: "temperature", kind: "observed", code: "temperature_2m", name: "Air temperature at 2 m", value: 17.4, unit: "Cel", ...CHITWAN_POINT, validFrom: SEED_TIMES.observation, resolution: "instant" }),
  },
  {
    id: stableUuid("evidence:demo-rain-forecast"),
    hazardType: "rain",
    indicator: "precipitation_sum",
    kind: "forecast" as const,
    value: 2.5,
    unit: "mm",
    validFrom: SEED_TIMES.forecastFrom,
    validTo: SEED_TIMES.forecastTo,
    issuedAt: SEED_TIMES.forecastIssued,
    record: demoRecord({ key: "rain-forecast", kind: "forecast", code: "precipitation_sum", name: "Daily precipitation total", value: 2.5, unit: "mm", ...CHITWAN_POINT, validFrom: SEED_TIMES.forecastFrom, validTo: SEED_TIMES.forecastTo, issuedAt: SEED_TIMES.forecastIssued, resolution: "P1D" }),
  },
  {
    id: stableUuid("evidence:demo-pm25"),
    hazardType: "air_quality",
    indicator: "pm2_5",
    kind: "observed" as const,
    value: 64,
    unit: "ug/m3",
    validFrom: SEED_TIMES.observation,
    record: demoRecord({ key: "pm25", kind: "observed", code: "pm2_5", name: "PM2.5 concentration (not an AQI)", value: 64, unit: "ug/m3", ...CHITWAN_POINT, validFrom: SEED_TIMES.observation, resolution: "PT1H" }),
  },
].map((e) => ({ ...e, lat: CHITWAN_POINT.lat, lon: CHITWAN_POINT.lon, areaId: CHITWAN, recordId: e.record.id, retrievedAt: SEED_TIMES.retrieved, sourceId: "sachet-demo", isDemo: true }));

export const INCIDENTS = [
  {
    id: stableUuid("incident:demo-verified-wildlife"),
    incidentType: "wildlife",
    title: "DEMO: wild elephant reported at a field edge",
    description: `${DEMO_RECORD_LABEL}. A fictional report used to show a verified incident: a reporter describes an elephant at the edge of farmland after dusk. No one was hurt in this fictional example.`,
    origin: "demo",
    verificationStatus: "verified",
    occurredAt: SEED_TIMES.verifiedOccurred,
    reportedAt: SEED_TIMES.verifiedReported,
    lat: 27.592,
    lon: 84.497,
    locationPrecisionM: 500,
    areaId: CHITWAN,
    severityReported: "moderate",
    reporterKey: "reporter",
  },
  {
    id: stableUuid("incident:demo-unverified-flood"),
    incidentType: "flood",
    title: "DEMO: water reported over a local road",
    description: `${DEMO_RECORD_LABEL}. A fictional community report that has not been checked. It shows how an unverified report is displayed: labelled, and never used for an alert.`,
    origin: "demo",
    verificationStatus: "unverified",
    occurredAt: null,
    reportedAt: SEED_TIMES.unverifiedReported,
    lat: 27.705,
    lon: 84.402,
    locationPrecisionM: 1000,
    areaId: CHITWAN,
    severityReported: "unknown",
    reporterKey: "reporter",
  },
  {
    id: stableUuid("incident:demo-wildlife-context"),
    incidentType: "wildlife",
    title: "DEMO: wildlife-context example (curated history placeholder)",
    description: `${DEMO_RECORD_LABEL}. Stands in for a row from a curated historical wildlife-conflict dataset, which Prompt 3 will add only with a citation and a licence check. It shows how past records are presented as context, never as a prediction.`,
    origin: "demo",
    verificationStatus: "verified",
    occurredAt: SEED_TIMES.wildlifeContext,
    reportedAt: SEED_TIMES.wildlifeContext,
    lat: 27.55,
    lon: 84.35,
    locationPrecisionM: 5000,
    areaId: CHITWAN,
    severityReported: "unknown",
    reporterKey: null,
  },
];

export const VERIFICATION = {
  id: stableUuid("verification:demo-verified-wildlife"),
  incidentId: INCIDENTS[0].id,
  verifierKey: "verifier",
  decision: "verified",
  reason: `${DEMO_RECORD_LABEL}. Fictional verification: the demo verifier is shown confirming the report with a second demo source.`,
  decidedAt: SEED_TIMES.verifiedDecided,
};

export const RISK_ASSESSMENT = {
  id: stableUuid("risk:demo-rain-chitwan"),
  areaId: CHITWAN,
  hazardType: "rain",
  level: "low",
  ruleSet: "demo-example",
  ruleVersion: "0",
  contributingFactors: [{ factor: "forecast daily rain", value: 2.5, unit: "mm", evidenceId: stableUuid("evidence:demo-rain-forecast") }],
  evidenceIds: [stableUuid("evidence:demo-rain-forecast")],
  missingInputs: ["Station rainfall (DHM): not connected", "Official warnings: not connected"],
  confidence: "low",
  confidenceReason: "Example record seeded to show the interface. It was not produced by the risk engine (Prompt 3) and its input is a demo value.",
  explanation: `${DEMO_RECORD_LABEL}. Example only: one demo rain forecast of 2.5 mm for the day. Shown as low concern, which is not a safety guarantee. Missing: station rainfall and official warnings.`,
  assessedAt: SEED_TIMES.assessed,
  validUntil: SEED_TIMES.assessmentValidUntil,
};

export const ALERT = {
  id: stableUuid("alert:demo-draft-wildlife"),
  hazardType: "wildlife",
  tier: "advisory",
  title: "DEMO: wildlife advisory draft for Chitwan District",
  message: `${DEMO_RECORD_LABEL}. Draft text for a demonstration advisory. It has not been approved and has not been sent to anyone. Safety actions are added from the cited library in Prompt 5.`,
  state: "draft",
  authorKey: "author",
  expiresAt: SEED_TIMES.alertExpires,
  targets: [CHITWAN],
  evidenceIncidentId: INCIDENTS[0].id,
};
