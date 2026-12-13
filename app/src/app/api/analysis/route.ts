import { z } from "zod";
import { INDICATOR_CODES } from "@/core/indicators";
import { SOURCES } from "@/core/sources";
import { analyseIndicator } from "@/services/intelligence";
import { CountryCode, Lat, Lon, Ymd, apiError, json, parseParams, rateLimited, tooMany } from "@/server/api";

const MAX_SPAN_DAYS = 3 * 366;
const Year = z.coerce.number().int().min(1850).max(2100);

const Query = z
  .object({
    indicator: z.enum(INDICATOR_CODES as [string, ...string[]]),
    mode: z.enum(["current", "forecast", "series"]).default("series"),
    lat: Lat.optional(),
    lon: Lon.optional(),
    country: CountryCode.optional(),
    from: Ymd.optional(),
    to: Ymd.optional(),
    aggregate: z.enum(["none", "monthly", "seasonal", "annual"]).default("none"),
    source: z.enum(SOURCES.map((s) => s.id) as [string, ...string[]]).optional(),
    baselineFrom: Year.optional(),
    baselineTo: Year.optional(),
    window: z.coerce.number().int().min(2).max(60).optional(),
    /** records=0 leaves the records out (summaries only, smaller responses for AI tools) */
    records: z.enum(["0", "1"]).default("1"),
  })
  .refine((q) => (q.lat === undefined) === (q.lon === undefined), { message: "lat and lon go together" })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: "from must not be after to" })
  .refine((q) => (q.baselineFrom === undefined) === (q.baselineTo === undefined), { message: "baselineFrom and baselineTo go together" })
  .refine((q) => q.baselineFrom === undefined || q.baselineFrom <= q.baselineTo!, { message: "baselineFrom must not be after baselineTo" });

/**
 * GET /api/analysis?indicator=global_temperature_anomaly&aggregate=annual&from=1995-01-01
 * One indicator's records plus the server-side analysis (comparisons, trend, moving average,
 * outliers, distribution, seasonality) and the structured summary the AI assistant will use.
 */
export async function GET(req: Request) {
  if (rateLimited(req)) return tooMany();
  const p = parseParams(Query, new URL(req.url).searchParams);
  if (!p.ok) return p.res;
  const q = p.data;
  if (q.from && q.to && q.lat !== undefined && (Date.parse(q.to) - Date.parse(q.from)) / 864e5 > MAX_SPAN_DAYS) {
    return apiError(400, "range_too_long", `Point series are limited to ${MAX_SPAN_DAYS} days per request.`);
  }
  const r = await analyseIndicator(
    { indicator: q.indicator, mode: q.mode, lat: q.lat, lon: q.lon, country: q.country, from: q.from, to: q.to },
    {
      source: q.source,
      aggregate: q.aggregate,
      baseline: q.baselineFrom !== undefined ? [q.baselineFrom, q.baselineTo!] : undefined,
      movingAverageWindow: q.window,
    },
  );
  const body = q.records === "0" ? { query: q, summary: r.summary, analysis: r.analysis } : { query: q, ...r };
  return json(body, { maxAge: r.result.status === "ok" ? 300 : undefined });
}
