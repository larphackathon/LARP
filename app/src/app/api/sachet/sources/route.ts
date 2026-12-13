import { z } from "zod";
import { json } from "@/server/api";
import { sachetGet } from "@/server/sachet-api";
import { listSources } from "@/services/sachet/records";

/** GET /api/sachet/sources: every data source, its connection and its feed state. */
export const GET = sachetGet(z.object({}).strict(), async () => {
  const sources = await listSources();
  return json({ count: sources.length, sources });
});
