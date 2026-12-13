import { z } from "zod";
import { ALERT_DEMO_NOTICE } from "@/core/sachet";
import { ALERT_STATES } from "@/server/db/schema";
import { json } from "@/server/api";
import { Limit, sachetGet } from "@/server/sachet-api";
import { listAlerts } from "@/services/sachet/records";

const Query = z.object({ state: z.enum(ALERT_STATES).optional(), limit: Limit }).strict();

/** GET /api/sachet/alerts: demo alerts only. Nothing is ever sent (ARCHITECTURE §8). */
export const GET = sachetGet(Query, async (q) => {
  const alerts = await listAlerts(q);
  return json({ notice: ALERT_DEMO_NOTICE, count: alerts.length, alerts });
});
