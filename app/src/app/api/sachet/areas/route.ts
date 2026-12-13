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
  if (format === "geojson") return json(await areasGeoJson(q), { maxAge: 3600 });
  const areas = await listAreas(q);
  return json({ count: areas.length, areas }, { maxAge: 3600 });
});
