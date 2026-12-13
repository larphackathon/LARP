import type { ProvenanceRecord } from "@/core/provenance";
import { clusterByDistance, sphericalCentroid } from "./geometry";
import { countryAt } from "./countries";
import { GRID_SPACING_DEG, type GridSnapshot } from "./grid";

/**
 * Environmental hotspot screening (Prompt 05). Fixed, versioned threshold rules applied to the
 * global sample grid. A hotspot means "this value crossed a stated threshold at this sample
 * point"; it does not say why, it is not a warning, and it does not confirm an event on the
 * ground. Adjacent flagged points (one grid step apart) are grouped into one hotspot.
 */
export interface HotspotRule {
  id: string;
  version: string;
  name: string;
  indicator: string;
  /** The rule in one sentence, shown with every hotspot */
  method: string;
  threshold: { value: number; unit: string; basis: string; reference?: string };
  limitations: string[];
}

export const HOTSPOT_RULES: Record<string, HotspotRule> = {
  heat_forecast: {
    id: "heat_forecast",
    version: "1.0",
    name: "Very hot day forecast",
    indicator: "temperature_2m_max",
    method: "Flag a sample point when the forecast daily maximum 2 m temperature reaches 40 °C or more on today or either of the next two UTC days.",
    threshold: {
      value: 40,
      unit: "Cel",
      basis: "Fixed screening threshold. 40 °C is the India Meteorological Department's minimum maximum temperature for declaring a heat wave in the plains; other countries use other criteria.",
      reference: "https://mausam.imd.gov.in/pdfs/heatcolduser/Definition.pdf",
    },
    limitations: [
      "A forecast, not an observation.",
      "One threshold for the whole world ignores local climate: 40 °C is routine in some deserts and unprecedented elsewhere.",
      "Not a heat-health warning; national services issue those.",
    ],
  },
  heavy_rain_forecast: {
    id: "heavy_rain_forecast",
    version: "1.0",
    name: "Heavy rain forecast",
    indicator: "precipitation_sum",
    method: "Flag a sample point when the forecast daily precipitation total reaches 64.5 mm or more on today or either of the next two UTC days.",
    threshold: {
      value: 64.5,
      unit: "mm",
      basis: "64.5 mm in 24 hours is the lower bound of the India Meteorological Department's 'heavy rain' category (64.5 to 124.4 mm in a day, IMD glossary).",
      reference: "https://imdpune.gov.in:443/Reports/glossary.pdf",
    },
    limitations: ["A forecast, not measured rainfall.", "Heavy rain is not a flood prediction: floods depend on soils, rivers and terrain."],
  },
  pm25_who: {
    id: "pm25_who",
    version: "1.0",
    name: "High fine-particle pollution (modelled)",
    indicator: "pm25",
    method: "Flag a sample point when today's mean of hourly modelled PM2.5 reaches 37.5 µg/m³ or more (WHO 2021 interim target 3 for 24-hour means); label interim targets 2 (50) and 1 (75) when reached.",
    threshold: {
      value: 37.5,
      unit: "ug/m3",
      basis: "WHO global air quality guidelines (2021): 24-hour guideline 15 µg/m³; interim targets 75, 50, 37.5 and 25 µg/m³.",
      reference: "https://www.who.int/publications/i/item/9789240034228",
    },
    limitations: [
      "CAMS model estimate on a ~45 km grid, not a station measurement.",
      "WHO targets refer to measured 24-hour means; a modelled UTC-day mean is a screening comparison only.",
    ],
  },
};

/** Rules that need data we do not have, reported so the panel says what is not checked. */
export const UNAVAILABLE_RULES: { id: string; name: string; reason: string }[] = [
  { id: "active_fire", name: "Active fire clusters", reason: "Needs NASA FIRMS fire points (NASA_FIRMS_MAP_KEY not configured). Satellite imagery cannot be counted." },
  { id: "deforestation", name: "Recent deforestation", reason: "Needs Global Forest Watch alert data (GFW_API_KEY not configured). The Hansen loss layer is imagery without numbers." },
  { id: "temperature_anomaly", name: "Unusual temperature for the place", reason: "Needs a per-point climatology (about 216 historical requests per refresh); not run to stay within the free Open-Meteo budget." },
  { id: "water_change", name: "Unusual water-body change", reason: "The JRC water layers are imagery; no per-region numbers are available without Earth Engine (batch only)." },
];

export interface Hotspot {
  id: string;
  rule: { id: string; version: string; name: string; method: string; threshold: HotspotRule["threshold"] };
  /** Location: centroid of the flagged points, with the country under it when there is one */
  location: { lat: number; lon: number; name: string; country: string | null };
  /** Flagged sample points (the boundary of the hotspot is the set of these grid cells) */
  points: { lat: number; lon: number; value: number; recordId: string; country: string | null }[];
  indicator: { code: string; name: string };
  measurement: { peak: number; unit: string; detail: string; level?: string };
  period: { from: string; to: string };
  source: { providerId: string; datasetId: string; attribution: string; url: string };
  kind: ProvenanceRecord["kind"];
  resolution: string;
  freshness: { retrievedAt: string; stale: boolean };
  limitations: string[];
  /** Record ids behind the hotspot, so any claim can be traced */
  evidence: string[];
}

export interface RuleOutcome {
  id: string;
  name: string;
  status: "flagged" | "nothing_flagged" | "not_run";
  reason?: string;
  checkedPoints?: number;
}

export interface HotspotScan {
  hotspots: Hotspot[];
  rules: RuleOutcome[];
  retrievedAt: string;
  sampling: string;
}

type Flag = { lat: number; lon: number; value: number; record: ProvenanceRecord };

function pm25Level(v: number): string {
  if (v >= 75) return "At or above WHO interim target 1 (75 µg/m³)";
  if (v >= 50) return "At or above WHO interim target 2 (50 µg/m³)";
  return "At or above WHO interim target 3 (37.5 µg/m³)";
}

function flagsFor(rule: HotspotRule, snap: GridSnapshot): { flags: Flag[]; checked: number } {
  const flags: Flag[] = [];
  let checked = 0;
  snap.records.forEach((rs) => {
    const recs = rs.filter((r) => r.indicator.code === rule.indicator && r.value !== null);
    if (!recs.length) return;
    checked++;
    const worst = recs.reduce((a, b) => ((b.value as number) > (a.value as number) ? b : a));
    if ((worst.value as number) >= rule.threshold.value) {
      flags.push({ lat: worst.location.lat ?? worst.location.requested!.lat, lon: worst.location.lon ?? worst.location.requested!.lon, value: worst.value as number, record: worst });
    }
  });
  return { flags, checked };
}

/** Applies every rule to the grid snapshot. Pure: the same snapshot always gives the same result. */
export function scanHotspots(snap: GridSnapshot): HotspotScan {
  const hotspots: Hotspot[] = [];
  const rules: RuleOutcome[] = [];
  // Neighbouring sample points are 15° apart: about 1,670 km along a meridian. Link up to 1.25 steps.
  const linkKm = GRID_SPACING_DEG * 111.2 * 1.25;
  for (const rule of Object.values(HOTSPOT_RULES)) {
    const { flags, checked } = flagsFor(rule, snap);
    if (!checked) {
      rules.push({ id: rule.id, name: rule.name, status: "not_run", reason: "The source for this rule did not answer.", checkedPoints: 0 });
      continue;
    }
    rules.push({ id: rule.id, name: rule.name, status: flags.length ? "flagged" : "nothing_flagged", checkedPoints: checked });
    for (const cluster of clusterByDistance(flags, linkKm)) {
      const peak = cluster.reduce((a, b) => (b.value > a.value ? b : a));
      const c = sphericalCentroid(cluster)!;
      const country = countryAt(c);
      const pts = cluster.map((f) => ({ lat: f.lat, lon: f.lon, value: f.value, recordId: f.record.id, country: countryAt(f)?.name ?? null }));
      const countries = [...new Set(pts.map((p) => p.country).filter(Boolean))];
      const from = cluster.map((f) => f.record.time.validFrom).sort()[0];
      const to = cluster.map((f) => f.record.time.validTo ?? f.record.time.validFrom).sort().at(-1)!;
      const r = peak.record;
      hotspots.push({
        id: `hs_${rule.id}_${c.lat.toFixed(1)}_${c.lon.toFixed(1)}`,
        rule: { id: rule.id, version: rule.version, name: rule.name, method: rule.method, threshold: rule.threshold },
        location: { lat: c.lat, lon: c.lon, name: countries.length ? countries.join(", ") : country?.name ?? "Open ocean or unmapped area", country: country?.iso3 ?? null },
        points: pts,
        indicator: r.indicator,
        measurement: {
          peak: peak.value,
          unit: r.unit,
          detail: `${cluster.length} of ${checked} sample points crossed the threshold; peak ${peak.value} ${r.unit} at ${peak.lat.toFixed(1)}°, ${peak.lon.toFixed(1)}°.`,
          level: rule.id === "pm25_who" ? pm25Level(peak.value) : undefined,
        },
        period: { from, to },
        source: { providerId: r.source.providerId, datasetId: r.source.datasetId, attribution: r.source.attribution, url: r.source.url },
        kind: r.kind,
        resolution: `${r.location.spatialResolution ?? "model grid cell"}; sample points 15° apart, so the true extent is unknown`,
        freshness: { retrievedAt: r.time.retrievedAt, stale: cluster.some((f) => f.record.quality.stale) },
        limitations: [...rule.limitations, "Detection by a fixed threshold; it does not identify a cause."],
        evidence: cluster.map((f) => f.record.id),
      });
    }
  }
  for (const u of UNAVAILABLE_RULES) rules.push({ id: u.id, name: u.name, status: "not_run", reason: u.reason });
  hotspots.sort((a, b) => b.points.length - a.points.length);
  return { hotspots, rules, retrievedAt: snap.retrievedAt, sampling: `${snap.points.length} sample points, 15° apart` };
}
