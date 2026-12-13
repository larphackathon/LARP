import "server-only";
import { z } from "zod";
import type { ProvenanceRecord } from "@/core/provenance";
import { getSource } from "@/core/sources";
import { applyValidation } from "@/core/validation";
import { openMeteoAirQuality, openMeteoForecast } from "@/adapters/open-meteo";
import { currentRecords, dailyRecords, OpenMeteoResponse, type VariableSpec } from "@/adapters/open-meteo/parse";
import { addPeriod, makeRecord, nowUtc } from "@/adapters/shared/record";
import { ProviderError } from "@/adapters/shared/resilience";
import type { SourceClient } from "@/adapters/shared/client";

/**
 * Global sample grid (Prompt 05): Open-Meteo values at 216 fixed points, 15° apart, fetched in
 * two multi-location requests (forecast and air quality). The points are a sample, not a field:
 * nothing is interpolated between them, and every value is a normal ProvenanceRecord for one
 * model grid cell.
 *
 * Budget: Open-Meteo counts each location as one call (open-meteo.com/en/terms), so one refresh
 * costs about 432 calls. The snapshot is cached for 90 minutes, which keeps a server that
 * refreshes around the clock at about 6,900 calls a day, under the 10,000/day free limit.
 */
export const GRID_SPACING_DEG = 15;
export const GRID_TTL_SECONDS = 90 * 60;

export function gridPoints(): { lat: number; lon: number }[] {
  const pts: { lat: number; lon: number }[] = [];
  for (let lat = -52.5; lat <= 67.5; lat += GRID_SPACING_DEG) for (let lon = -172.5; lon <= 172.5; lon += GRID_SPACING_DEG) pts.push({ lat, lon });
  return pts;
}

const CURRENT: VariableSpec[] = [
  { variable: "temperature_2m", indicator: "temperature_2m", unit: "Cel" },
  { variable: "relative_humidity_2m", indicator: "relative_humidity_2m", unit: "%" },
  { variable: "wind_speed_10m", indicator: "wind_speed_10m", unit: "m/s" },
  { variable: "wind_direction_10m", indicator: "wind_direction_10m", unit: "deg" },
];
const DAILY: VariableSpec[] = [
  { variable: "temperature_2m_max", indicator: "temperature_2m_max", unit: "Cel" },
  { variable: "precipitation_sum", indicator: "precipitation_sum", unit: "mm" },
];

export const GRID_INDICATORS = ["temperature_2m", "relative_humidity_2m", "wind_speed_10m", "wind_direction_10m", "precipitation_sum", "temperature_2m_max", "pm25"] as const;
export type GridIndicator = (typeof GRID_INDICATORS)[number];

const list = (pts: { lat: number; lon: number }[], k: "lat" | "lon") => pts.map((p) => p[k]).join(",");

export function forecastGridUrl(pts: { lat: number; lon: number }[]) {
  return (
    `https://api.open-meteo.com/v1/forecast?latitude=${list(pts, "lat")}&longitude=${list(pts, "lon")}` +
    `&current=${CURRENT.map((v) => v.variable).join(",")}&daily=${DAILY.map((v) => v.variable).join(",")}` +
    `&forecast_days=3&timezone=GMT&wind_speed_unit=ms`
  );
}

export function airQualityGridUrl(pts: { lat: number; lon: number }[]) {
  return `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${list(pts, "lat")}&longitude=${list(pts, "lon")}&hourly=pm2_5&forecast_days=1&timezone=GMT`;
}

const AqResponse = z.object({
  latitude: z.number(),
  longitude: z.number(),
  elevation: z.number().optional(),
  utc_offset_seconds: z.number(),
  hourly_units: z.record(z.string(), z.string()),
  hourly: z.object({ time: z.array(z.string()), pm2_5: z.array(z.number().nullable()) }),
});

/** Multi-location responses are a JSON array in request order; a single location is an object. */
export function parseMulti<T extends z.ZodType>(text: string, schema: T, expected: number): z.infer<T>[] {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ProviderError("bad_response", "Response was not JSON");
  }
  if (json && typeof json === "object" && !Array.isArray(json) && (json as { error?: unknown }).error === true) {
    throw new ProviderError("bad_response", `Provider error: ${String((json as { reason?: unknown }).reason ?? "unknown")}`);
  }
  const arr = Array.isArray(json) ? json : [json];
  if (arr.length !== expected) throw new ProviderError("bad_response", `Expected ${expected} locations, got ${arr.length}`);
  return arr.map((item) => {
    const r = schema.safeParse(item);
    if (!r.success) throw new ProviderError("bad_response", "Unexpected response shape");
    if ((r.data as { utc_offset_seconds: number }).utc_offset_seconds !== 0) throw new ProviderError("bad_response", "Expected UTC (timezone=GMT) response");
    return r.data;
  });
}

const SPATIAL = "best-match model grid cell (about 1 to 25 km) at a 15° sample point";

/** Turns the forecast response into records per point. Exported for fixture tests. */
export function forecastRecords(text: string, pts: { lat: number; lon: number }[], retrievedAt: string): ProvenanceRecord[][] {
  const rows = parseMulti(text, OpenMeteoResponse, pts.length);
  return rows.map((r, i) => {
    const p = pts[i];
    const common = {
      sourceId: "open-meteo",
      datasetId: "open-meteo-forecast-best-match",
      url: forecastGridUrl([p]),
      retrievedAt,
      requested: p,
      spatialResolution: SPATIAL,
      updateFrequency: "PT1H",
    };
    return [
      ...currentRecords(r, CURRENT, common, "instant"),
      ...dailyRecords(r, DAILY, common, { forecastFrom: "0000-00-00", limitations: ["The forecast endpoint does not report the model run time; the retrieval time is shown instead."] }),
    ];
  });
}

/** Mean of today's 24 hourly CAMS values, null when fewer than 18 hours are present. Exported for tests. */
export function pm25Records(text: string, pts: { lat: number; lon: number }[], retrievedAt: string): ProvenanceRecord[] {
  const rows = parseMulti(text, AqResponse, pts.length);
  return rows.map((r, i) => {
    const p = pts[i];
    const unit = r.hourly_units.pm2_5;
    if (!/g\/m/.test(unit ?? "")) throw new ProviderError("bad_response", `Unrecognised PM2.5 unit "${unit}"`);
    const vals = r.hourly.pm2_5.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    const day = r.hourly.time[0]?.slice(0, 10);
    if (!day) throw new ProviderError("bad_response", "No hourly times");
    const enough = vals.length >= 18;
    const mean = enough ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null;
    const validFrom = `${day}T00:00:00Z`;
    return makeRecord({
      kind: "modelled",
      sourceId: "open-meteo-air-quality",
      datasetId: "open-meteo-cams-global-hourly",
      url: airQualityGridUrl([p]),
      indicatorCode: "pm25",
      originalVariable: "pm2_5",
      value: mean,
      unit: "ug/m3",
      location: { lat: r.latitude, lon: r.longitude, requested: p, scope: "grid_cell", spatialResolution: "CAMS global grid (about 45 km) at a 15° sample point", elevationM: r.elevation },
      time: { validFrom, validTo: addPeriod(validFrom, "day"), retrievedAt },
      temporalResolution: "P1D",
      updateFrequency: "PT12H",
      processing: { status: "aggregated", steps: [`Mean of ${vals.length} of 24 hourly CAMS values for ${day} (UTC); earlier hours are analysis, later hours forecast`] },
      flags: enough ? [] : [`only ${vals.length} of 24 hourly values present; no daily mean computed`],
      limitations: [
        "CAMS model estimate (about 45 km grid outside Europe), not a station measurement.",
        "The UTC day mixes analysis hours and forecast hours.",
      ],
    });
  });
}

export interface GridSnapshot {
  points: { lat: number; lon: number }[];
  /** records[i] are the records for points[i] */
  records: ProvenanceRecord[][];
  errors: { sourceId: string; error: string }[];
  retrievedAt: string;
}

async function fetchText(client: SourceClient, url: string) {
  // Long multi-location URLs; Open-Meteo accepts them as GET (2 to 3 kB).
  const r = await client.getText(url, GRID_TTL_SECONDS);
  return r;
}

/** Fetches (or serves from cache) the whole grid. Each source fails independently. */
export async function gridSnapshot(opts: { forecastClient?: SourceClient; aqClient?: SourceClient } = {}): Promise<GridSnapshot> {
  const pts = gridPoints();
  const records: ProvenanceRecord[][] = pts.map(() => []);
  const errors: GridSnapshot["errors"] = [];
  const retrievedAt = nowUtc();
  const fc = opts.forecastClient ?? openMeteoForecast.client;
  const aq = opts.aqClient ?? openMeteoAirQuality.client;
  const [f, a] = await Promise.allSettled([fetchText(fc, forecastGridUrl(pts)), fetchText(aq, airQualityGridUrl(pts))]);
  // Retrieval time is when the bytes were fetched, which for a cache hit is earlier than now.
  const at = (storedAt: number) => new Date(storedAt).toISOString().replace(/\.\d{3}Z$/, "Z");
  if (f.status === "fulfilled") {
    try {
      forecastRecords(f.value.text, pts, at(f.value.storedAt)).forEach((rs, i) => records[i].push(...rs));
    } catch (e) {
      errors.push({ sourceId: "open-meteo", error: e instanceof ProviderError ? e.message : "Could not read the response" });
    }
  } else errors.push({ sourceId: "open-meteo", error: f.reason instanceof ProviderError ? f.reason.message : "Unexpected error" });
  if (a.status === "fulfilled") {
    try {
      pm25Records(a.value.text, pts, at(a.value.storedAt)).forEach((r, i) => records[i].push(r));
    } catch (e) {
      errors.push({ sourceId: "open-meteo-air-quality", error: e instanceof ProviderError ? e.message : "Could not read the response" });
    }
  } else errors.push({ sourceId: "open-meteo-air-quality", error: a.reason instanceof ProviderError ? a.reason.message : "Unexpected error" });
  return { points: pts, records: records.map((rs) => (rs.length ? applyValidation(rs) : rs)), errors, retrievedAt };
}

/** One indicator across the grid: the first day for daily values. */
export function gridLayer(snap: GridSnapshot, indicator: GridIndicator, dayOffset = 0): ProvenanceRecord[] {
  const out: ProvenanceRecord[] = [];
  for (const rs of snap.records) {
    const matches = rs.filter((r) => r.indicator.code === indicator);
    const r = matches.length > 1 ? matches[dayOffset] : matches[0];
    if (r) out.push(r);
  }
  return out;
}

export function gridAttribution(indicator: string) {
  const id = indicator === "pm25" ? "open-meteo-air-quality" : "open-meteo";
  const s = getSource(id)!;
  return [{ sourceId: s.id, name: s.name, attribution: s.attribution, url: s.attributionUrl, licence: s.licence }];
}
