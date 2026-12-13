import { z } from "zod";
import { ESTIMATE_NOTICE } from "@/core/sachet";
import { HAZARD_TYPES } from "@/server/db/schema";
import { json } from "@/server/api";
import { Limit, sachetGet, Uuid } from "@/server/sachet-api";
import { listAssessments } from "@/services/sachet/records";

const Query = z
  .object({ area: Uuid.optional(), hazard: z.enum(HAZARD_TYPES).optional(), latest: z.enum(["true", "false"]).default("false"), limit: Limit })
  .strict();

/** GET /api/sachet/assessments: stored risk assessments, newest first; latest=true keeps the newest per area and hazard. */
export const GET = sachetGet(Query, async (q) => {
  const assessments = await listAssessments({ ...q, latest: q.latest === "true" });
  return json({ notice: ESTIMATE_NOTICE, count: assessments.length, assessments });
});
