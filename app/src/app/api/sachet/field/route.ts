import { z } from "zod";
import { apiError, json, parseParams, rateLimited, tooMany } from "@/server/api";
import { Uuid } from "@/server/sachet-api";
import { PlaceError } from "@/services/sachet/assess";
import { fieldCheck } from "@/services/sachet/field";

const Query = z
  .object({
    area: Uuid.optional(),
    lat: z.coerce.number().min(26).max(31).optional(),
    lon: z.coerce.number().min(80).max(89).optional(),
  })
  .strict()
  .refine((q) => (q.area ? q.lat === undefined && q.lon === undefined : q.lat !== undefined && q.lon !== undefined), {
    message: "Give either area, or both lat and lon (a point in Nepal).",
  });

/**
 * GET /api/sachet/field?area=<district id> or ?lat=&lon=: plain-language hazard cards for outdoor work, with
 * precautions only from the reviewed safety-action library. A point is never stored.
 */
export async function GET(req: Request) {
  if (rateLimited(req)) return tooMany();
  const p = parseParams(Query, new URL(req.url).searchParams);
  if (!p.ok) return p.res;
  try {
    return json(await fieldCheck(p.data));
  } catch (e) {
    if (e instanceof PlaceError) return apiError(e.status, e.status === 404 ? "not_found" : "unsupported_place", e.message);
    console.error("[sachet-field]", e instanceof Error ? e.name : "error");
    return apiError(503, "field_unavailable", "The field check could not run right now. Try again shortly.");
  }
}
