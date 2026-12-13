import { z } from "zod";
import { json } from "@/server/api";
import { sachetAction, sachetRead } from "@/server/sachet-api";
import { AlertPatchInput, getAlertDetail, updateDraft } from "@/services/sachet/alerts/service";

/** GET: one alert with evidence, freshness, geography, validation, deliveries and history. PATCH: edit a draft. */
export const GET = sachetRead(z.object({}).strict(), async ({ ctx, params }) => json(await getAlertDetail(params.id, ctx)));

export const PATCH = sachetAction(AlertPatchInput, async ({ body, ctx, params }) => json(await updateDraft(params.id, body, ctx)));
