import { z } from "zod";
import { ESTIMATE_NOTICE } from "@/core/sachet";
import { json } from "@/server/api";
import { Limit, sachetGet, Uuid } from "@/server/sachet-api";
import { listAssessments } from "@/services/sachet/records";

const Query = z.object({ area: Uuid.optional(), limit: Limit }).strict();

/** GET /api/sachet/assessments: stored risk assessments. The risk engine arrives in Prompt 3. */
export const GET = sachetGet(Query, async (q) => {
  const assessments = await listAssessments(q);
  return json({ notice: ESTIMATE_NOTICE, count: assessments.length, assessments });
});
