import { z } from "zod";
import { AREA_LEVELS } from "@/server/db/schema";
import { json } from "@/server/api";
import { sachetGet, Uuid } from "@/server/sachet-api";
import { areasGeoJson, listAreas } from "@/services/sachet/areas";

const Query = z
  .object({
    level: z.enum(AREA_LEVELS).optional(),
    parent: Uuid.optional(),
    q: z.string().trim().min(1).max(60).optional(),
    format: z.enum(["json", "geojson"]).default("json"),
  })
  .strict();

/** GET /api/sachet/areas: Nepal's areas. format=geojson adds boundaries (for the map). */
export const GET = sachetGet(Query, async ({ format, ...q }) => {
  if (format === "geojson") {
    // Boundaries are reference data that change only with a new seed or migration: let the CDN answer
    // repeat requests, so most map loads never wait for a cold database (s-maxage; browsers keep max-age).
    const res = json(await areasGeoJson(q), { maxAge: 3600 });
    res.headers.set("Cache-Control", "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800");
    return res;
  }
  const areas = await listAreas(q);
  return json({ count: areas.length, areas }, { maxAge: 3600 });
});
