import { z } from "zod";
import { COUNTRY_INDICATORS, compareCountries } from "@/services/intelligence";
import { CountryList, json, parseParams, rateLimited, tooMany } from "@/server/api";

const Query = z.object({
  indicator: z.enum(COUNTRY_INDICATORS as [string, ...string[]]),
  countries: CountryList,
});

/** GET /api/compare?indicator=co2_emissions_per_capita&countries=NPL,IND,OWID_WRL: latest value per country, ranked within one year. */
export async function GET(req: Request) {
  if (rateLimited(req)) return tooMany();
  const p = parseParams(Query, new URL(req.url).searchParams);
  if (!p.ok) return p.res;
  const r = await compareCountries(p.data.indicator, p.data.countries);
  return json({ query: p.data, ...r }, { maxAge: r.unavailableReason ? undefined : 3600 });
}
