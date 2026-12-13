import { z } from "zod";
import { overview } from "@/services/intelligence";
import { CountryCode, Lat, Lon, json, parseParams, rateLimited, tooMany } from "@/server/api";

const Query = z
  .object({ lat: Lat.optional(), lon: Lon.optional(), country: CountryCode.default("OWID_WRL") })
  .refine((q) => (q.lat === undefined) === (q.lon === undefined), { message: "lat and lon go together" });

/**
 * GET /api/overview?lat=&lon=&country=: one structured summary per indicator, grouped by family
 * (atmospheric, climate change, environmental, energy). Pending indicators are listed with the
 * reason. Aggregated on the server so the dashboard makes one request instead of sixteen.
 */
export async function GET(req: Request) {
  if (rateLimited(req)) return tooMany();
  const p = parseParams(Query, new URL(req.url).searchParams);
  if (!p.ok) return p.res;
  const r = await overview(p.data);
  return json(r, { maxAge: 120 });
}
