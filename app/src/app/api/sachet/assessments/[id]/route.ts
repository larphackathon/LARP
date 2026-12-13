import { sachetGetById } from "@/server/sachet-api";
import { getAssessment } from "@/services/sachet/records";

/** GET /api/sachet/assessments/:id: one stored assessment with its factors and explanation. */
export const GET = sachetGetById((id) => getAssessment(id), "assessment");
