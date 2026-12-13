import { z } from "zod";
import { json } from "@/server/api";
import { sachetRead } from "@/server/sachet-api";
import { getReportForReview } from "@/services/sachet/incidents";

/** GET /api/sachet/reports/:id: one report for review, with duplicates, history, context and audit trail. */
export const GET = sachetRead(z.object({}).strict(), async ({ ctx, params }) => json(await getReportForReview(params.id, ctx)));
