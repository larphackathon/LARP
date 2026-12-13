import { z } from "zod";
import { HAZARD_TYPES } from "@/server/db/schema";
import { json } from "@/server/api";
import { sachetAction, sachetRead } from "@/server/sachet-api";
import { addSafetyAction, libraryGaps, listSafetyActions, SafetyActionInput } from "@/services/sachet/safety-actions";

/** GET: approved, cited safety actions and the hazards that have none. POST: an admin adds a cited action. */
export const GET = sachetRead(z.object({ hazard: z.enum(HAZARD_TYPES).optional() }).strict(), async ({ q }) => {
  const actions = await listSafetyActions({ hazard: q.hazard });
  const all = q.hazard ? await listSafetyActions() : actions;
  return json({ count: actions.length, actions, gaps: libraryGaps(all) });
});

export const POST = sachetAction(SafetyActionInput, async ({ body, ctx }) => json(await addSafetyAction(body, ctx), { status: 201 }));
