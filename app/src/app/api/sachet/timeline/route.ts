import { z } from "zod";
import { HAZARD_TYPES, VERIFICATION_STATUSES } from "@/server/db/schema";
import { json } from "@/server/api";
import { sachetGet, Uuid } from "@/server/sachet-api";
import { timeline } from "@/services/sachet/timeline";

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD");
const Query = z
  .object({
    area: Uuid.optional(),
    hazard: z.enum(HAZARD_TYPES).optional(),
    from: Day.optional(),
    to: Day.optional(),
    family: z.enum(["incident", "evidence", "assessment"]).optional(),
    status: z.enum(VERIFICATION_STATUSES).optional(),
    source: z.string().regex(/^[a-z0-9-]{2,40}$/).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(30),
    offset: z.coerce.number().int().min(0).max(900).default(0),
  })
  .strict()
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: "from must not be after to." });

/**
 * GET /api/sachet/timeline: incidents (at their event date), stored inputs (forecasts at issue time, other
 * values at valid time) and assessments, newest first, each with the label of the time it is placed at.
 */
export const GET = sachetGet(Query, async (q) => {
  const r = await timeline({ ...q, from: q.from ? `${q.from}T00:00:00.000Z` : undefined, to: q.to ? `${q.to}T23:59:59.999Z` : undefined });
  return json({ ...r, offset: q.offset, limit: q.limit });
});
