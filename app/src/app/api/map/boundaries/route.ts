import { BOUNDARY_SOURCE, COUNTRY_BOUNDARIES } from "@/services/geo/countries";
import { json, rateLimited, tooMany } from "@/server/api";

/** GET /api/map/boundaries: Natural Earth 1:110m country polygons (public domain), cached for a week. */
export async function GET(req: Request) {
  if (rateLimited(req)) return tooMany();
  return json({ source: BOUNDARY_SOURCE, ...COUNTRY_BOUNDARIES }, { maxAge: 604_800 });
}
