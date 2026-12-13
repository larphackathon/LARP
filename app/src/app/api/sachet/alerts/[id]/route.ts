import { sachetGetById } from "@/server/sachet-api";
import { getAlert } from "@/services/sachet/records";

/** GET /api/sachet/alerts/:id */
export const GET = sachetGetById(getAlert, "alert");
