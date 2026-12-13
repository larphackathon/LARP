import { z } from "zod";
import { json } from "@/server/api";
import { Limit, sachetRead } from "@/server/sachet-api";
import { listAudit, requirePermission } from "@/services/sachet/audit";

const Query = z.object({ entity: z.enum(["alert", "incident", "session", "safety_action", "system", "database"]).optional(), entityId: z.string().max(64).optional(), limit: Limit }).strict();

/** GET /api/sachet/audit: read-only audit trail for admins and operators. There is no write, update or delete route. */
export const GET = sachetRead(Query, async ({ q, ctx }) => {
  await requirePermission(ctx, "audit.read", {}, "audit", null);
  const events = await listAudit(q);
  return json({ count: events.length, events });
});
