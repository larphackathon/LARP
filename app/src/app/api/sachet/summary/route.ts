import { z } from "zod";
import { json } from "@/server/api";
import { sachetGet } from "@/server/sachet-api";
import { dashboardSummary } from "@/services/sachet/records";

/** GET /api/sachet/summary: what the dashboard shows. Demo rows are counted and labelled. */
export const GET = sachetGet(z.object({}).strict(), async () => json(await dashboardSummary()));
