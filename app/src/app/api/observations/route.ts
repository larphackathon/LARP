import { z } from "zod";
import { INDICATOR_CODES } from "@/core/indicators";
import { SOURCES } from "@/core/sources";
import { getIndicatorData } from "@/services/climate";
import { Lat, Lon, Ymd, apiError, json, parseParams, rateLimited, tooMany } from "@/server/api";

const MAX_SPAN_DAYS = 3 * 366;

const Query = z
  .object({
    indicator: z.enum(INDICATOR_CODES as [string, ...string[]]),
    mode: z.enum(["current", "forecast", "series"]).default("current"),
    lat: Lat.optional(),
    lon: Lon.optional(),
    country: z
      .string()
      .toUpperCase()
      .regex(/^([A-Z]{3}|OWID_[A-Z]{3,4})$/, "ISO 3166-1 alpha-3 code or OWID_WRL")
      .optional(),
    from: Ymd.optional(),
    to: Ymd.optional(),
    days: z.coerce.number().int().min(1).max(16).optional(),
    aggregate: z.enum(["none", "monthly", "seasonal", "annual"]).default("none"),
    source: z.enum(SOURCES.map((s) => s.id) as [string, ...string[]]).optional(),
  })
  .refine((q) => (q.lat === undefined) === (q.lon === undefined), { message: "lat and lon go together" })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: "from must not be after to" });

/**
 * GET /api/observations?indicator=temperature_2m&mode=series&lat=27.7&lon=85.3&from=2026-11-01&to=2026-11-30
 * Returns provenance records for one indicator, or an explicit unavailable result (HTTP 200 with
 * status "unavailable"; the request itself succeeded).
 */
export async function GET(req: Request) {
  if (rateLimited(req)) return tooMany();
  const p = parseParams(Query, new URL(req.url).searchParams);
  if (!p.ok) return p.res;
  const q = p.data;
  // Daily point series are capped so one request cannot pull decades of data; yearly and
  // monthly datasets (country, global) are small and served whole.
  if (q.from && q.to && q.lat !== undefined && (Date.parse(q.to) - Date.parse(q.from)) / 864e5 > MAX_SPAN_DAYS) {
    return apiError(400, "range_too_long", `Point series are limited to ${MAX_SPAN_DAYS} days per request.`);
  }
  const result = await getIndicatorData(
    { indicator: q.indicator, mode: q.mode, lat: q.lat, lon: q.lon, country: q.country, from: q.from, to: q.to, days: q.days },
    { source: q.source, aggregate: q.aggregate },
  );
  return json({ query: q, ...result }, { maxAge: result.status === "ok" ? 120 : undefined });
}
