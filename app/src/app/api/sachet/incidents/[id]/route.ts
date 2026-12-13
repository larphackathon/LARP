import { sachetGetById } from "@/server/sachet-api";
import { getIncident } from "@/services/sachet/records";

/** GET /api/sachet/incidents/:id */
export const GET = sachetGetById(getIncident, "incident");
