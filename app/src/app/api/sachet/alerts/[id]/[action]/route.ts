import { z } from "zod";
import { apiError } from "@/server/api";
import { json } from "@/server/api";
import { sachetAction } from "@/server/sachet-api";
import { approve, ApproveInput, cancel, clearAlert, ReasonInput, reject, simulateDelivery, SimulateInput, submitForApproval, withdrawToDraft } from "@/services/sachet/alerts/service";

/**
 * POST /api/sachet/alerts/:id/{submit|withdraw|approve|reject|cancel|simulate-delivery|clear}
 * One operation per transition. There is no endpoint that sets a state directly.
 */
const Empty = z.object({}).strict();
const handlers = {
  submit: sachetAction(Empty, async ({ ctx, params }) => json(await submitForApproval(params.id, ctx))),
  withdraw: sachetAction(Empty, async ({ ctx, params }) => json(await withdrawToDraft(params.id, ctx))),
  approve: sachetAction(ApproveInput, async ({ body, ctx, params }) => json(await approve(params.id, body, ctx))),
  reject: sachetAction(ReasonInput, async ({ body, ctx, params }) => json(await reject(params.id, body, ctx))),
  cancel: sachetAction(ReasonInput, async ({ body, ctx, params }) => json(await cancel(params.id, body, ctx))),
  "simulate-delivery": sachetAction(SimulateInput, async ({ body, ctx, params }) => json(await simulateDelivery(params.id, body, ctx))),
  clear: sachetAction(ReasonInput, async ({ body, ctx, params }) => json(await clearAlert(params.id, body, ctx))),
} as const;

export async function POST(req: Request, routeCtx: { params: Promise<{ id: string; action: string }> }) {
  const { action } = await routeCtx.params;
  const h = handlers[action as keyof typeof handlers];
  if (!h) return apiError(404, "unknown_action", "Unknown alert action.");
  return h(req, routeCtx);
}
