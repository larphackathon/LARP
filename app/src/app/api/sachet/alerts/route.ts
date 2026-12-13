import { z } from "zod";
import { ALERT_DEMO_NOTICE, DEMO_MODE_NOTICE } from "@/core/sachet";
import { ALERT_STATES } from "@/server/db/schema";
import { json } from "@/server/api";
import { Limit, sachetAction, sachetRead } from "@/server/sachet-api";
import { AlertDraftInput, createDraft, listAlertsFor } from "@/services/sachet/alerts/service";

const Query = z.object({ state: z.enum(ALERT_STATES).optional(), limit: Limit }).strict();

/**
 * GET /api/sachet/alerts: demo alerts. Everyone sees active, expired and cleared ones; signed-in authors,
 * approvers and admins also see drafts and pending alerts in their scope. Nothing is ever sent.
 * POST /api/sachet/alerts: an author creates a draft (never approved or active).
 */
export const GET = sachetRead(Query, async ({ q, ctx }) => {
  const { alerts, view } = await listAlertsFor(ctx, q);
  return json({ notice: ALERT_DEMO_NOTICE, demoMode: DEMO_MODE_NOTICE, view, count: alerts.length, alerts });
});

export const POST = sachetAction(AlertDraftInput, async ({ body, ctx }) => json({ ...(await createDraft(body, ctx)), state: "draft", notice: DEMO_MODE_NOTICE }, { status: 201 }));
