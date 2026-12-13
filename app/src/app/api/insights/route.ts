import { z } from "zod";
import { runInsights } from "@/services/intelligence";
import { CountryList, Lat, Lon, json, parseParams, rateLimited, tooMany } from "@/server/api";

const Query = z
  .object({
    countries: CountryList.default(["OWID_WRL"]),
    lat: Lat.optional(),
    lon: Lon.optional(),
    place: z.string().trim().max(120).optional(),
  })
  .refine((q) => (q.lat === undefined) === (q.lon === undefined), { message: "lat and lon go together" });

/** GET /api/insights?countries=OWID_WRL,NPL&lat=&lon=&place=: every rule's outcome, and the insights it flagged. */
export async function GET(req: Request) {
  if (rateLimited(req)) return tooMany();
  const p = parseParams(Query, new URL(req.url).searchParams);
  if (!p.ok) return p.res;
  const r = await runInsights({ countries: p.data.countries, lat: p.data.lat, lon: p.data.lon, placeName: p.data.place });
  return json({ query: p.data, ...r }, { maxAge: 600 });
}
