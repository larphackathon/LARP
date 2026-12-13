import { z } from "zod";
import { EVIDENCE_KINDS, HAZARD_TYPES } from "@/server/db/schema";
import { json } from "@/server/api";
import { Limit, sachetGet, Uuid } from "@/server/sachet-api";
import { listEvidence } from "@/services/sachet/records";

const Query = z.object({ area: Uuid.optional(), hazard: z.enum(HAZARD_TYPES).optional(), kind: z.enum(EVIDENCE_KINDS).optional(), limit: Limit }).strict();

/** GET /api/sachet/evidence: stored observations, model estimates and forecasts, each with its provenance record. */
export const GET = sachetGet(Query, async (q) => {
  const evidence = await listEvidence(q);
  return json({ count: evidence.length, evidence });
});
