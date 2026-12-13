import { sachetGetById } from "@/server/sachet-api";
import { getArea } from "@/services/sachet/areas";

/** GET /api/sachet/areas/:id: one area with its boundary and parent. */
export const GET = sachetGetById(getArea, "area");
