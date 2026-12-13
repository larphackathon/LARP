import { z } from "zod";
import { COUNTRY_INDICATORS, crossSection } from "@/services/intelligence";
import { json, parseParams, rateLimited, tooMany } from "@/server/api";

const Ind = z.enum(COUNTRY_INDICATORS as [string, ...string[]]);
const Query = z
  .object({ x: Ind, y: Ind, year: z.string().regex(/^\d{4}$/).optional() })
  .refine((q) => q.x !== q.y, { message: "x and y must be different indicators" });

/** GET /api/cross-section?x=renewable_share_electricity&y=carbon_intensity_electricity: one point per country for one year, with Pearson r. */
export async function GET(req: Request) {
  if (rateLimited(req)) return tooMany();
  const p = parseParams(Query, new URL(req.url).searchParams);
  if (!p.ok) return p.res;
  const r = await crossSection(p.data.x, p.data.y, p.data.year);
  return json({ query: p.data, ...r }, { maxAge: r.unavailableReason ? undefined : 3600 });
}
