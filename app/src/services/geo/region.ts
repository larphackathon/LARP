import "server-only";
import { z } from "zod";
import { fetchOwidTable, OWID_CHARTS } from "@/adapters/owid";
import { ProviderError } from "@/adapters/shared/resilience";
import type { ProvenanceRecord } from "@/core/provenance";
import { getIndicator } from "@/core/indicators";
import { applyValidation } from "@/core/validation";
import { MAP_LAYERS } from "@/config/map-layers";
import { BOUNDARY_SOURCE, COUNTRY_BOUNDARIES, countryAt, countryByCode } from "./countries";
import { areaWeightedMean, haversineKm, pointInGeometry, withinKm } from "./geometry";
import { gridSnapshot, type GridSnapshot } from "./grid";
import { scanHotspots, type Hotspot } from "./hotspots";

/**
 * Regional investigation (Prompt 05): what the platform knows about a country or a point, as one
 * structured, Zod-validated object. The regional panel renders it, and the Gemini assistant
 * (Prompt 06) reads the same object through a tool, so the AI sees exactly what the user sees.
 */

export const COUNTRY_LAYER_INDICATORS = OWID_CHARTS.map((c) => c.indicator);

export interface CountryLayerResponse {
  indicator: string;
  year: number | null;
  /** First and last year with any country value */
  years: { first: number; last: number } | null;
  values: { iso3: string; name: string; record: ProvenanceRecord }[];
  /** Boundary countries with no value for the year (shown as "no data", never as zero) */
  missing: string[];
  unavailableReason?: string;
}

/** One OWID indicator for every country in one year (default: the latest year most countries report). */
export async function countryLayer(indicator: string, year?: number): Promise<CountryLayerResponse> {
  const base = { indicator, year: null, years: null, values: [], missing: [] };
  let table: Map<string, ProvenanceRecord[]>;
  try {
    table = await fetchOwidTable(indicator);
  } catch (e) {
    return { ...base, unavailableReason: `Data unavailable from Our World in Data right now: ${e instanceof ProviderError ? e.message : "unexpected error"}` };
  }
  let first = Infinity,
    last = -Infinity;
  const counts = new Map<number, number>();
  for (const [code, recs] of table) {
    if (!/^[A-Z]{3}$/.test(code)) continue;
    for (const r of recs) {
      if (r.value === null) continue;
      const y = Number(r.time.validFrom.slice(0, 4));
      first = Math.min(first, y);
      last = Math.max(last, y);
      counts.set(y, (counts.get(y) ?? 0) + 1);
    }
  }
  if (!Number.isFinite(first)) return { ...base, unavailableReason: "The dataset has no country values." };
  // Default year: the most recent year with at least 80% as many countries as the best year.
  const best = Math.max(...counts.values());
  const defaultYear = [...counts.entries()].filter(([, n]) => n >= best * 0.8).map(([y]) => y).sort((a, b) => b - a)[0];
  const chosen = year ?? defaultYear;
  const values: CountryLayerResponse["values"] = [];
  for (const [code, recs] of table) {
    if (!/^[A-Z]{3}$/.test(code)) continue;
    const r = recs.find((x) => x.time.validFrom.startsWith(String(chosen)) && x.value !== null);
    if (r) values.push({ iso3: code, name: r.location.name ?? code, record: applyValidation([r])[0] });
  }
  const have = new Set(values.map((v) => v.iso3));
  const missing = COUNTRY_BOUNDARIES.features.map((f) => f.properties.iso3).filter((c) => !have.has(c));
  return { indicator, year: chosen, years: { first, last }, values, missing };
}

// ── Region context ───────────────────────────────────────────────────────────

const RecordRef = z.object({
  recordId: z.string(),
  indicator: z.string(),
  name: z.string(),
  value: z.number().nullable(),
  unit: z.string(),
  kind: z.string(),
  validFrom: z.string(),
  retrievedAt: z.string(),
  stale: z.boolean(),
  source: z.string(),
  attribution: z.string(),
  url: z.string(),
});
export type RecordRef = z.infer<typeof RecordRef>;

export const RegionContextSchema = z.object({
  schemaVersion: z.literal("1.0"),
  query: z.object({ lat: z.number().optional(), lon: z.number().optional(), country: z.string().optional() }),
  region: z.object({
    type: z.enum(["country", "point"]),
    name: z.string(),
    iso3: z.string().nullable(),
    continent: z.string().nullable(),
    point: z.object({ lat: z.number(), lon: z.number() }).nullable(),
    boundarySource: z.string(),
  }),
  countryIndicators: z.array(RecordRef.extend({ year: z.string() })),
  countryIndicatorsMissing: z.array(z.object({ indicator: z.string(), reason: z.string() })),
  /** Modelled values from the global sample grid: inside the country, or the nearest sample point within 1,200 km */
  gridSummary: z.array(
    z.object({
      indicator: z.string(),
      name: z.string(),
      unit: z.string(),
      method: z.string(),
      value: z.number().nullable(),
      points: z.number(),
      evidence: z.array(z.string()),
      kind: z.string(),
      retrievedAt: z.string().nullable(),
    }),
  ),
  hotspots: z.array(z.object({ id: z.string(), rule: z.string(), indicator: z.string(), peak: z.number(), unit: z.string(), level: z.string().optional(), period: z.string(), distanceKm: z.number() })),
  availableLayers: z.array(z.object({ id: z.string(), name: z.string(), kind: z.string(), product: z.string(), status: z.string(), coverage: z.string() })),
  notes: z.array(z.string()),
});
export type RegionContext = z.infer<typeof RegionContextSchema>;

function ref(r: ProvenanceRecord): RecordRef {
  return {
    recordId: r.id,
    indicator: r.indicator.code,
    name: r.indicator.name,
    value: r.value,
    unit: r.unit,
    kind: r.kind,
    validFrom: r.time.validFrom,
    retrievedAt: r.time.retrievedAt,
    stale: r.quality.stale,
    source: r.source.providerId,
    attribution: r.source.attribution,
    url: r.source.url,
  };
}

const GRID_SUMMARY: { indicator: string; meanable: boolean }[] = [
  { indicator: "temperature_2m", meanable: true },
  { indicator: "relative_humidity_2m", meanable: true },
  { indicator: "wind_speed_10m", meanable: true },
  { indicator: "pm25", meanable: true },
];

export async function regionContext(q: { lat?: number; lon?: number; country?: string }, deps: { snapshot?: GridSnapshot } = {}): Promise<RegionContext> {
  const notes: string[] = [];
  const point = q.lat !== undefined && q.lon !== undefined ? { lat: q.lat, lon: q.lon } : null;
  const props = q.country ? countryByCode(q.country)?.properties ?? null : point ? countryAt(point) : null;
  const feature = props ? countryByCode(props.iso3) : null;
  if (q.country && !props) notes.push(`No boundary for ${q.country} in Natural Earth 1:110m (small territories are missing).`);
  if (point && !props) notes.push("The point is not inside a mapped country (ocean, or a territory too small for 1:110m boundaries).");

  // Country statistics (OWID)
  const countryIndicators: RegionContext["countryIndicators"] = [];
  const countryIndicatorsMissing: RegionContext["countryIndicatorsMissing"] = [];
  if (props) {
    await Promise.all(
      COUNTRY_LAYER_INDICATORS.map(async (ind) => {
        try {
          const t = await fetchOwidTable(ind);
          const recs = (t.get(props.iso3) ?? []).filter((r) => r.value !== null);
          const latest = recs.at(-1);
          if (latest) countryIndicators.push({ ...ref(applyValidation([latest])[0]), year: latest.time.validFrom.slice(0, 4) });
          else countryIndicatorsMissing.push({ indicator: ind, reason: "Our World in Data has no value for this country." });
        } catch (e) {
          countryIndicatorsMissing.push({ indicator: ind, reason: e instanceof ProviderError ? e.message : "Unexpected error" });
        }
      }),
    );
    countryIndicators.sort((a, b) => a.indicator.localeCompare(b.indicator));
  }

  // Grid values (Open-Meteo sample points)
  const snap = deps.snapshot ?? (await gridSnapshot());
  for (const e of snap.errors) notes.push(`${e.sourceId}: ${e.error}`);
  const gridSummary: RegionContext["gridSummary"] = [];
  const inside = feature ? snap.points.map((p, i) => ({ ...p, i })).filter((p) => pointInGeometry(p, feature.geometry)) : [];
  const anchor = point ?? (feature ? { lat: (feature.bbox[1] + feature.bbox[3]) / 2, lon: (feature.bbox[0] + feature.bbox[2]) / 2 } : null);
  const nearest = anchor ? withinKm(anchor, snap.points.map((p, i) => ({ ...p, i })), 1200)[0] : undefined;
  for (const g of GRID_SUMMARY) {
    const def = getIndicator(g.indicator);
    const pick = (i: number) => snap.records[i]?.find((r) => r.indicator.code === g.indicator);
    const insideRecs = inside.map((p) => pick(p.i)).filter((r): r is ProvenanceRecord => !!r);
    if (inside.length >= 2 && insideRecs.length) {
      const recs = insideRecs;
      const m = areaWeightedMean(recs.map((r) => ({ lat: r.location.lat ?? 0, value: r.value })));
      gridSummary.push({
        indicator: g.indicator,
        name: def?.name ?? g.indicator,
        unit: recs[0]?.unit ?? def?.unit ?? "",
        method: `Area-weighted mean of ${m.used} sample points inside the country (${m.weightNote}); ${m.skipped} without a value.`,
        value: m.mean === null ? null : Math.round(m.mean * 10) / 10,
        points: m.used,
        evidence: recs.map((r) => r.id),
        kind: recs[0]?.kind ?? "modelled",
        retrievedAt: recs[0]?.time.retrievedAt ?? null,
      });
    } else if (nearest && pick(nearest.i)) {
      const r = pick(nearest.i);
      gridSummary.push({
        indicator: g.indicator,
        name: def?.name ?? g.indicator,
        unit: r?.unit ?? def?.unit ?? "",
        method: `Nearest 15° sample point (${nearest.lat}°, ${nearest.lon}°), ${Math.round(nearest.distanceKm)} km away. Not a value for the whole region.`,
        value: r?.value ?? null,
        points: r ? 1 : 0,
        evidence: r ? [r.id] : [],
        kind: r?.kind ?? "modelled",
        retrievedAt: r?.time.retrievedAt ?? null,
      });
    }
  }
  if (!gridSummary.length) notes.push(snap.errors.length ? "Global sample grid values are unavailable right now." : "No sample point of the global grid lies within 1,200 km.");

  // Hotspots in or near the region
  const scan = scanHotspots(snap);
  const near = (h: Hotspot) => {
    const inCountry = feature ? h.points.some((p) => pointInGeometry(p, feature.geometry)) : false;
    const d = anchor ? Math.min(...h.points.map((p) => haversineKm(anchor, p))) : Infinity;
    return { inCountry, d };
  };
  const hotspots = scan.hotspots
    .map((h) => ({ h, ...near(h) }))
    .filter((x) => x.inCountry || x.d <= 1500)
    .map(({ h, d }) => ({
      id: h.id,
      rule: h.rule.name,
      indicator: h.indicator.code,
      peak: h.measurement.peak,
      unit: h.measurement.unit,
      level: h.measurement.level,
      period: `${h.period.from} to ${h.period.to}`,
      distanceKm: Number.isFinite(d) ? Math.round(d) : 0,
    }));

  const availableLayers = MAP_LAYERS.map((l) => ({
    id: l.id,
    name: l.name,
    kind: l.kind,
    product: l.product,
    status: l.render === "placeholder" ? `not available: ${l.reason}` : "available",
    coverage: l.coverage,
  }));

  const ctx: RegionContext = {
    schemaVersion: "1.0",
    query: q,
    region: {
      type: props && !point ? "country" : "point",
      name: props?.name ?? (point ? `${point.lat.toFixed(2)}°, ${point.lon.toFixed(2)}°` : q.country ?? "Unknown"),
      iso3: props?.iso3 ?? null,
      continent: props?.continent ?? null,
      point,
      boundarySource: `${BOUNDARY_SOURCE.name} (${BOUNDARY_SOURCE.licence}). ${BOUNDARY_SOURCE.note}`,
    },
    countryIndicators,
    countryIndicatorsMissing,
    gridSummary,
    hotspots,
    availableLayers,
    notes,
  };
  return RegionContextSchema.parse(ctx);
}
