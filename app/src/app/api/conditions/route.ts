import { z } from "zod";
import { CONDITION_INDICATORS } from "@/config/dashboard";
import { getMany } from "@/services/climate";
import { Lat, Lon, json, parseParams, rateLimited, tooMany } from "@/server/api";


const Query = z.object({ lat: Lat, lon: Lon });

/** GET /api/conditions?lat=&lon=: current values for the dashboard, one result per indicator. */
export async function GET(req: Request) {
  if (rateLimited(req)) return tooMany();
  const p = parseParams(Query, new URL(req.url).searchParams);
  if (!p.ok) return p.res;
  const results = await getMany(CONDITION_INDICATORS.map((indicator) => ({ indicator, mode: "current" as const, lat: p.data.lat, lon: p.data.lon })));
  return json({ query: p.data, results }, { maxAge: 120 });
}
