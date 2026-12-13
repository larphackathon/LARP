import { z } from "zod";
import { EVIDENCE_KINDS, HAZARD_TYPES } from "@/server/db/schema";
import { json } from "@/server/api";
import { Limit, sachetGet, Uuid } from "@/server/sachet-api";
import { listEvidence } from "@/services/sachet/records";

const Query = z
  .object({
    area: Uuid.optional(),
    hazard: z.enum(HAZARD_TYPES).optional(),
    kind: z.enum(EVIDENCE_KINDS).optional(),
    source: z.string().regex(/^[a-z0-9-]{2,40}$/).optional(),
    limit: Limit,
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .strict();

/** GET /api/sachet/evidence: stored observations, model estimates and forecasts, each with its provenance record and freshness. */
export const GET = sachetGet(Query, async (q) => {
  const evidence = await listEvidence(q);
  return json({ count: evidence.length, offset: q.offset, evidence });
});
