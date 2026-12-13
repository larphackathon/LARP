import { z } from "zod";
import { apiError, json, rateLimited, tooMany } from "@/server/api";
import { ROUTE_LIMITS } from "@/services/geo/spatial";
import { assessRoute, RouteError } from "@/services/sachet/route";

const Body = z
  .object({
    coordinates: z.array(z.tuple([z.number(), z.number()])).min(1).max(ROUTE_LIMITS.maxPoints + 50),
    bufferKm: z.number().min(ROUTE_LIMITS.minBufferKm).max(ROUTE_LIMITS.maxBufferKm).optional(),
  })
  .strict();

/**
 * POST /api/sachet/route {coordinates: [[lon, lat], ...], bufferKm?}: exposure along a manually drawn route.
 * Read-only (POST only because a route does not fit in a URL). Stores nothing, routes along no road and never
 * calls a route safe.
 */
export async function POST(req: Request) {
  if (rateLimited(req)) return tooMany();
  const text = await req.text().catch(() => "");
  if (text.length > 50_000) return apiError(413, "too_large", "The route is too large.");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return apiError(400, "invalid_input", "Send JSON: {\"coordinates\": [[lon, lat], ...]}.");
  }
  const p = Body.safeParse(raw);
  if (!p.success) return apiError(400, "invalid_input", "The route must be a list of [longitude, latitude] pairs.", p.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
  try {
    return json(await assessRoute(p.data));
  } catch (e) {
    if (e instanceof RouteError) return apiError(422, "invalid_route", e.reason);
    console.error("[sachet-route]", e instanceof Error ? e.name : "error");
    return apiError(503, "route_unavailable", "The route check could not run right now. Try again shortly.");
  }
}
