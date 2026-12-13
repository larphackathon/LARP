import { z } from "zod";
import { json } from "@/server/api";
import { sachetRead } from "@/server/sachet-api";
import { systemHealth } from "@/services/sachet/health";

/** GET /api/sachet/system/health: heartbeat and feed health for operators and admins. */
export const GET = sachetRead(z.object({}).strict(), async ({ ctx }) => json(await systemHealth(ctx)));
