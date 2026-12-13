import { z } from "zod";
import { apiError, json, rateLimited, tooMany, parseParams } from "@/server/api";
import { Uuid } from "@/server/sachet-api";
import { assessPlace, PlaceError } from "@/services/sachet/assess";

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

/** Stores at most one assessment set per place every 15 minutes, so page views do not flood the table. */
const lastStored = new Map<string, number>();
const STORE_EVERY_MS = 15 * 60_000;

/**
 * GET /api/sachet/assess?area=<district id> or ?lat=&lon=: per-hazard assessments with evidence, missing
 * inputs, confidence and expiry, plus a summary that names the hazard driving it. Inputs are fetched live
 * through the adapter cache; a failed provider falls back to the last stored real values.
 */
export async function GET(req: Request) {
  if (rateLimited(req)) return tooMany();
  const p = parseParams(Query, new URL(req.url).searchParams);
  if (!p.ok) return p.res;
  const key = p.data.area ?? `${p.data.lat!.toFixed(3)},${p.data.lon!.toFixed(3)}`;
  const store = Date.now() - (lastStored.get(key) ?? 0) > STORE_EVERY_MS;
  try {
    const result = await assessPlace(p.data, { store });
    if (store) {
      if (lastStored.size > 5000) lastStored.clear();
      lastStored.set(key, Date.now());
    }
    return json({ ...result, stored: store });
  } catch (e) {
    if (e instanceof PlaceError) return apiError(e.status, e.status === 404 ? "not_found" : "unsupported_place", e.message);
    console.error("[sachet-assess]", e instanceof Error ? e.name : "error");
    return apiError(503, "assessment_unavailable", "The assessment could not be made right now. Try again shortly.");
  }
}
