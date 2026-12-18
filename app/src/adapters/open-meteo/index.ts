import { z } from "zod";
import { defineAdapter, requirePoint, shiftDate, todayUtc } from "../shared/define";
import { nowUtc } from "../shared/record";
import { ProviderError } from "../shared/resilience";
import { currentRecords, dailyRecords, parseOpenMeteo, type VariableSpec } from "./parse";

/**
 * Open-Meteo adapters (keyless). Published free-tier limit: 600/min, 5,000/hour, 10,000/day per
 * IP (open-meteo.com/en/terms). Our token bucket allows 2 requests/s with a burst of 10 per
 * endpoint, and the cache absorbs repeats, so a normal session stays far below the limit.
 * All requests use timezone=GMT so every timestamp is UTC.
 */
const RATE = { ratePerSecond: 2, burst: 10 };

// ── Forecast API: current model conditions and daily forecast ─────────────────
const FORECAST_CURRENT: VariableSpec[] = [
  { variable: "temperature_2m", indicator: "temperature_2m", unit: "Cel" },
  { variable: "relative_humidity_2m", indicator: "relative_humidity_2m", unit: "%" },
  { variable: "surface_pressure", indicator: "surface_pressure", unit: "hPa" },
  { variable: "wind_speed_10m", indicator: "wind_speed_10m", unit: "m/s" },
  { variable: "wind_direction_10m", indicator: "wind_direction_10m", unit: "deg" },
];
const FORECAST_DAILY: VariableSpec[] = [
  { variable: "temperature_2m_max", indicator: "temperature_2m_max", unit: "Cel" },
  { variable: "temperature_2m_min", indicator: "temperature_2m_min", unit: "Cel" },
  { variable: "precipitation_sum", indicator: "precipitation_sum", unit: "mm" },
];

export function forecastUrl(p: { lat: number; lon: number }, days = 7) {
  return (
    `https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}` +
    `&current=${FORECAST_CURRENT.map((v) => v.variable).join(",")}` +
    `&daily=${FORECAST_DAILY.map((v) => v.variable).join(",")}` +
    `&forecast_days=${days}&timezone=GMT&wind_speed_unit=ms`
  );
}

export const openMeteoForecast = defineAdapter({
  id: "open-meteo",
  serves: {
    ...Object.fromEntries(FORECAST_CURRENT.map((v) => [v.indicator, ["current"]])),
    temperature_2m_max: ["forecast"],
    temperature_2m_min: ["forecast"],
    precipitation_sum: ["forecast"],
  },
  client: RATE,
  async fetch(q, client) {
    const p = requirePoint(q);
    // One URL for all variables, so a dashboard asking for five indicators makes one request.
    const url = forecastUrl(p, q.days ?? 7);
    const { text } = await client.getText(url);
    const r = parseOpenMeteo(text);
    const common = {
      sourceId: "open-meteo",
      datasetId: "open-meteo-forecast-best-match",
      url,
      retrievedAt: nowUtc(),
      requested: p,
      spatialResolution: "best-match model grid (about 1 to 25 km)",
      updateFrequency: "PT1H",
    };
    if (q.mode === "current") {
      const spec = FORECAST_CURRENT.filter((v) => v.indicator === q.indicator);
      return currentRecords(r, spec, common, "instant");
    }
    const spec = FORECAST_DAILY.filter((v) => v.indicator === q.indicator);
    return dailyRecords(r, spec, common, {
      forecastFrom: "0000-00-00", // every day returned by the forecast endpoint is a forecast
      limitations: ["The forecast endpoint does not report the model run time; the retrieval time is shown instead."],
    });
  },
  async probe(client) {
    parseOpenMeteo((await client.getText(forecastUrl({ lat: 0, lon: 0 }, 1), 300)).text);
  },
});

// ── Historical Weather API (ERA5 / ERA5-Land / IFS best match) ────────────────
const ARCHIVE_DAILY: VariableSpec[] = [
  { variable: "temperature_2m_mean", indicator: "temperature_2m", unit: "Cel" },
  { variable: "precipitation_sum", indicator: "precipitation_sum", unit: "mm" },
];

export function archiveUrl(p: { lat: number; lon: number }, from: string, to: string) {
  return (
    `https://archive-api.open-meteo.com/v1/archive?latitude=${p.lat}&longitude=${p.lon}` +
    `&start_date=${from}&end_date=${to}&daily=${ARCHIVE_DAILY.map((v) => v.variable).join(",")}&timezone=GMT`
  );
}

export const openMeteoArchive = defineAdapter({
  id: "open-meteo-archive",
  serves: { temperature_2m: ["series"], precipitation_sum: ["series"] },
  client: RATE,
  async fetch(q, client) {
    const p = requirePoint(q);
    const yesterday = shiftDate(todayUtc(), -1);
    const to = q.to && q.to < yesterday ? q.to : yesterday;
    const from = q.from ?? shiftDate(to, -29);
    if (from < "1940-01-01") throw new ProviderError("not_supported", "Historical weather starts on 1940-01-01");
    const url = archiveUrl(p, from, to);
    const { text } = await client.getText(url);
    const r = parseOpenMeteo(text);
    return dailyRecords(r, ARCHIVE_DAILY.filter((v) => v.indicator === q.indicator), {
      sourceId: "open-meteo-archive",
      datasetId: "open-meteo-historical-best-match",
      url,
      retrievedAt: nowUtc(),
      requested: p,
      spatialResolution: "ERA5 0.25°, ERA5-Land 0.1°, IFS 9 km (best match)",
      updateFrequency: "P1D",
      expectedLatency: "P5D",
    });
  },
});

// ── Air Quality API (CAMS) ─────────────────────────────────────────────────────
const AQ_LIMITS = ["CAMS model estimate (about 45 km grid outside Europe), not a station measurement."];
const AQ_CURRENT: VariableSpec[] = [
  { variable: "pm2_5", indicator: "pm25", unit: "ug/m3", limitations: AQ_LIMITS },
  { variable: "pm10", indicator: "pm10", unit: "ug/m3", limitations: AQ_LIMITS },
  { variable: "nitrogen_dioxide", indicator: "no2", unit: "ug/m3", limitations: AQ_LIMITS },
  { variable: "ozone", indicator: "o3", unit: "ug/m3", limitations: AQ_LIMITS },
  { variable: "european_aqi", indicator: "european_aqi", unit: "{EAQI}", limitations: [...AQ_LIMITS, "Index computed by Open-Meteo on the European scale."] },
];

export function airQualityUrl(p: { lat: number; lon: number }) {
  return `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${p.lat}&longitude=${p.lon}&current=${AQ_CURRENT.map((v) => v.variable).join(",")}&timezone=GMT`;
}

export const openMeteoAirQuality = defineAdapter({
  id: "open-meteo-air-quality",
  serves: Object.fromEntries(AQ_CURRENT.map((v) => [v.indicator, ["current"]])),
  client: RATE,
  async fetch(q, client) {
    const p = requirePoint(q);
    const url = airQualityUrl(p);
    const { text } = await client.getText(url);
    const r = parseOpenMeteo(text);
    return currentRecords(r, AQ_CURRENT.filter((v) => v.indicator === q.indicator), {
      sourceId: "open-meteo-air-quality",
      datasetId: "cams-global-and-europe-via-open-meteo",
      url,
      retrievedAt: nowUtc(),
      requested: p,
      spatialResolution: "CAMS global 0.4° (~45 km); Europe 0.1° (~11 km)",
      updateFrequency: "PT12H",
    }, "PT1H");
  },
});

// ── Flood API (GloFAS) ─────────────────────────────────────────────────────────
const FLOOD_DAILY: VariableSpec[] = [{ variable: "river_discharge", indicator: "river_discharge", unit: "m3/s" }];

export function floodUrl(p: { lat: number; lon: number }, pastDays: number, forecastDays: number) {
  return `https://flood-api.open-meteo.com/v1/flood?latitude=${p.lat}&longitude=${p.lon}&daily=river_discharge&past_days=${pastDays}&forecast_days=${forecastDays}`;
}

/** A fixed historical range (GloFAS v4 reanalysis from 1984-01-01, open-meteo.com/en/docs/flood-api, checked 13 Dec 2026). */
export function floodRangeUrl(p: { lat: number; lon: number }, from: string, to: string) {
  return `https://flood-api.open-meteo.com/v1/flood?latitude=${p.lat}&longitude=${p.lon}&daily=river_discharge&start_date=${from}&end_date=${to}`;
}

export const openMeteoFlood = defineAdapter({
  id: "open-meteo-flood",
  serves: { river_discharge: ["series", "forecast"] },
  client: RATE,
  async fetch(q, client) {
    const p = requirePoint(q);
    // Series with an explicit range (Sachet's flood climatology) uses start/end dates; otherwise the
    // recent window around today, unchanged since Prompt 03.
    const ranged = q.mode === "series" && q.from && q.to;
    if (ranged && q.from! < "1984-01-01") throw new ProviderError("not_supported", "GloFAS river discharge starts on 1984-01-01");
    const url = ranged ? floodRangeUrl(p, q.from!, q.to!) : floodUrl(p, q.mode === "series" ? 30 : 1, q.days ?? 7);
    const { text } = await client.getText(url);
    // The flood endpoint answers in GMT without a timezone parameter (checked 13 Dec 2026).
    const r = parseOpenMeteo(text);
    return dailyRecords(r, FLOOD_DAILY, {
      sourceId: "open-meteo-flood",
      datasetId: "glofas-v4-seamless",
      url,
      retrievedAt: nowUtc(),
      requested: p,
      spatialResolution: "GloFAS 0.05° (~5 km) river network",
      updateFrequency: "P1D",
    }, { forecastFrom: ranged ? "9999-12-31" : todayUtc() });
  },
});

// ── Geocoding (not a climate value: returns places, not records) ──────────────
const GeoResult = z.object({
  results: z
    .array(
      z.object({
        id: z.number(),
        name: z.string(),
        latitude: z.number(),
        longitude: z.number(),
        elevation: z.number().optional(),
        country_code: z.string().optional(),
        country: z.string().optional(),
        admin1: z.string().optional(),
        timezone: z.string().optional(),
        population: z.number().optional(),
      }),
    )
    .optional(),
});

export interface Place {
  id: number;
  name: string;
  lat: number;
  lon: number;
  country?: string;
  countryCode?: string;
  admin1?: string;
  timezone?: string;
}

export const openMeteoGeocoding = defineAdapter({
  id: "open-meteo-geocoding",
  serves: {},
  client: RATE,
  async fetch() {
    throw new ProviderError("not_supported", "Geocoding returns places, not climate records");
  },
});

export function geocodeUrl(name: string, count = 5, countryCode?: string) {
  const country = countryCode ? `&countryCode=${encodeURIComponent(countryCode)}` : "";
  return `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=${count}&language=en&format=json${country}`;
}

export function parseGeocoding(text: string): Place[] {
  const r = GeoResult.safeParse(JSON.parse(text));
  if (!r.success) throw new ProviderError("bad_response", "Unexpected geocoding response");
  return (r.data.results ?? []).map((g) => ({
    id: g.id,
    name: g.name,
    lat: g.latitude,
    lon: g.longitude,
    country: g.country,
    countryCode: g.country_code,
    admin1: g.admin1,
    timezone: g.timezone,
  }));
}

export async function geocode(name: string, countryCode?: string): Promise<Place[]> {
  const { text } = await openMeteoGeocoding.client.getText(geocodeUrl(name, countryCode ? 8 : 5, countryCode));
  return parseGeocoding(text);
}
