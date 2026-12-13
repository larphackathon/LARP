import { z } from "zod";
import { regionContext } from "@/services/geo/region";
import { CountryCode, Lat, Lon, apiError, json, parseParams, rateLimited, tooMany } from "@/server/api";

const Query = z.object({ lat: Lat.optional(), lon: Lon.optional(), country: CountryCode.optional() });

/** GET /api/map/region?lat=&lon= or ?country=ISO3: the regional investigation context (also used by the assistant). */
export async function GET(req: Request) {
  if (rateLimited(req)) return tooMany();
  const p = parseParams(Query, new URL(req.url).searchParams);
  if (!p.ok) return p.res;
  const q = p.data;
  if ((q.lat === undefined) !== (q.lon === undefined)) return apiError(400, "invalid_input", "Give both lat and lon, or neither.");
  if (q.lat === undefined && !q.country) return apiError(400, "invalid_input", "Give a point (lat and lon) or a country code.");
  return json(await regionContext(q), { maxAge: 600 });
}
