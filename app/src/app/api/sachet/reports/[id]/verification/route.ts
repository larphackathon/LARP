import { json } from "@/server/api";
import { sachetAction } from "@/server/sachet-api";
import { decideVerification, VerificationInput } from "@/services/sachet/incidents";

/** POST /api/sachet/reports/:id/verification: a verifier's decision, with a reason. Never by the reporter. */
export const POST = sachetAction(VerificationInput, async ({ body, ctx, params }) => json(await decideVerification(params.id, body, ctx), { status: 201 }));
