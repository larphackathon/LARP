import { z } from "zod";
import { COUNTRY_LAYER_INDICATORS, countryLayer } from "@/services/geo/region";
import { json, parseParams, rateLimited, tooMany } from "@/server/api";

const Query = z.object({ indicator: z.enum(COUNTRY_LAYER_INDICATORS as [string, ...string[]]), year: z.coerce.number().int().min(1750).max(2100).optional() });

/** GET /api/map/countries?indicator=&year=: one Our World in Data indicator for every country in one year. */
export async function GET(req: Request) {
  if (rateLimited(req)) return tooMany();
  const p = parseParams(Query, new URL(req.url).searchParams);
  if (!p.ok) return p.res;
  const r = await countryLayer(p.data.indicator, p.data.year);
  return json({ query: p.data, attribution: [{ sourceId: "owid", name: "Our World in Data", attribution: "Our World in Data (CC BY 4.0)", url: "https://ourworldindata.org/", licence: "CC BY 4.0" }], ...r }, { maxAge: r.unavailableReason ? 0 : 3600 });
}
