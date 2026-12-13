import { z } from "zod";
import { json } from "@/server/api";
import { VERIFICATION_STATUSES } from "@/server/db/schema";
import { Limit, sachetAction, sachetRead } from "@/server/sachet-api";
import { listReviewQueue, ReportInput, submitReport } from "@/services/sachet/incidents";

/**
 * GET /api/sachet/reports: the review queue within the signed-in actor's scope (reporters: their own).
 * POST /api/sachet/reports: public report intake. Always stored unverified; rate limited; no contact details.
 */
export const GET = sachetRead(z.object({ status: z.enum(VERIFICATION_STATUSES).optional(), limit: Limit }).strict(), async ({ q, ctx }) => {
  const reports = await listReviewQueue(ctx, q);
  return json({ count: reports.length, reports });
});

export const POST = sachetAction(ReportInput, async ({ body, ctx }) => json(await submitReport(body, ctx), { status: 201 }), { limit: "report" });
