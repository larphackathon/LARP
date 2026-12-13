import { z } from "zod";
import { HAZARD_TYPES, VERIFICATION_STATUSES } from "@/server/db/schema";
import { json } from "@/server/api";
import { sachetGet } from "@/server/sachet-api";
import { evidenceFeatures, incidentFeatures } from "@/services/sachet/map-features";
import { evidenceInView, findIncidents } from "@/services/sachet/map";
import type { BBox } from "@/services/geo/geometry";

/** "west,south,east,north" in degrees, limited to the region around Nepal. */
const BBoxParam = z
  .string()
  .transform((s) => s.split(",").map(Number))
  .pipe(z.tuple([z.number().min(75).max(95), z.number().min(20).max(35), z.number().min(75).max(95), z.number().min(20).max(35)]))
  .refine((b) => b[0] < b[2] && b[1] < b[3], { message: "bbox must be west,south,east,north with west < east and south < north." })
  .transform((b) => b as BBox);
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD");

const Query = z
  .object({
    layer: z.enum(["incidents", "evidence"]),
    bbox: BBoxParam.optional(),
    from: Day.optional(),
    to: Day.optional(),
    hazard: z.enum(HAZARD_TYPES).optional(),
    status: z.enum(VERIFICATION_STATUSES).optional(),
    limit: z.coerce.number().int().min(1).max(500).default(300),
  })
  .strict()
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: "from must not be after to." });

/**
 * GET /api/sachet/map/features?layer=incidents|evidence&bbox=w,s,e,n: GeoJSON for the map's current view.
 * Records without coordinates come back in `unmapped`, never at a guessed position. `truncated` says when the
 * view holds more than `limit` records.
 */
export const GET = sachetGet(Query, async (q) => {
  if (q.layer === "incidents") {
    const { total, incidents } = await findIncidents({ bbox: q.bbox, from: q.from, to: q.to ? `${q.to}T23:59:59.999Z` : undefined, hazard: q.hazard, status: q.status, limit: q.limit });
    const set = incidentFeatures(incidents);
    return json({ ...set, total, truncated: total > incidents.length });
  }
  if (q.status) return json({ type: "FeatureCollection", features: [], unmapped: [], total: 0, truncated: false, note: "Verification status applies to incidents only." });
  const evidence = await evidenceInView({ bbox: q.bbox, hazard: q.hazard, limit: q.limit });
  const set = evidenceFeatures(evidence);
  return json({ ...set, total: evidence.length, truncated: evidence.length >= q.limit });
});
