import { z } from "zod";
import { geocode } from "@/adapters/open-meteo";
import { ProviderError } from "@/adapters/shared/resilience";
import { getSource } from "@/core/sources";
import { apiError, json, parseParams, rateLimited, tooMany } from "@/server/api";

const Query = z.object({ q: z.string().trim().min(2).max(80), country: z.string().regex(/^[A-Z]{2}$/).optional() });

/** GET /api/geocode?q=Kathmandu: place search through the server (the browser never calls providers). */
export async function GET(req: Request) {
  if (rateLimited(req)) return tooMany();
  const p = parseParams(Query, new URL(req.url).searchParams);
  if (!p.ok) return p.res;
  const src = getSource("open-meteo-geocoding")!;
  try {
    const places = await geocode(p.data.q, p.data.country);
    return json({ places, attribution: { name: src.name, attribution: src.attribution, url: src.attributionUrl } }, { maxAge: 3600 });
  } catch (e) {
    return apiError(502, "geocoding_unavailable", e instanceof ProviderError ? e.message : "Place search is unavailable right now.");
  }
}
