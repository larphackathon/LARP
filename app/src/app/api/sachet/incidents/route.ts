import { z } from "zod";
import { REPORT_CATEGORIES, VERIFICATION_STATUSES } from "@/server/db/schema";
import { json } from "@/server/api";
import { Limit, sachetGet, Uuid } from "@/server/sachet-api";
import { listIncidents } from "@/services/sachet/records";

const Query = z
  .object({ area: Uuid.optional(), type: z.enum(REPORT_CATEGORIES).optional(), status: z.enum(VERIFICATION_STATUSES).optional(), limit: Limit })
  .strict();

/** GET /api/sachet/incidents: verified, historical and labelled demo incidents. Locations rounded. */
export const GET = sachetGet(Query, async (q) => {
  const incidents = await listIncidents(q);
  return json({ count: incidents.length, incidents });
});
