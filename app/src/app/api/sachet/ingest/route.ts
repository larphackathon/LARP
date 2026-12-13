import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { apiError, json, rateLimited, tooMany } from "@/server/api";
import { serverEnv } from "@/server/env";
import { Uuid } from "@/server/sachet-api";
import { defaultIngestAreas, ingest, PlaceError } from "@/services/sachet/assess";

const Body = z.object({ areas: z.array(Uuid).min(1).max(10).optional() }).strict();

function authorised(req: Request, secret: string): boolean {
  const got = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1] ?? "";
  const a = Buffer.from(got);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * POST /api/sachet/ingest (Authorization: Bearer INGEST_SECRET): fetches inputs for the given districts
 * (default Chitwan and Kathmandu), stores evidence and assessments, and writes one ingestion run per source.
 * Disabled (503) until INGEST_SECRET is set. Never called on server start.
 */
export async function POST(req: Request) {
  if (rateLimited(req)) return tooMany();
  const secret = serverEnv().INGEST_SECRET;
  if (!secret) return apiError(503, "ingest_disabled", "Ingestion is switched off: INGEST_SECRET is not set on the server.");
  if (!authorised(req, secret)) return apiError(401, "unauthorised", "A valid ingestion secret is required.");
  const raw = await req.json().catch(() => ({}));
  const body = Body.safeParse(raw ?? {});
  if (!body.success) return apiError(400, "invalid_input", "Body must be {} or { areas: [district ids] }.");
  try {
    const areas = body.data.areas ?? (await defaultIngestAreas());
    return json(await ingest(areas));
  } catch (e) {
    if (e instanceof PlaceError) return apiError(e.status, "unsupported_place", e.message);
    console.error("[sachet-ingest]", e instanceof Error ? e.name : "error");
    return apiError(503, "ingest_failed", "Ingestion failed. Earlier data is unchanged.");
  }
}
