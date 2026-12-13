import { connection } from "next/server";
import { healthOf } from "@/adapters/registry";
import { SOURCES, indicatorsForSource } from "@/core/sources";
import { json, rateLimited, tooMany } from "@/server/api";

/** GET /api/sources: the data source registry joined with runtime health. */
export async function GET(req: Request) {
  await connection();
  if (rateLimited(req)) return tooMany();
  return json({
    sources: SOURCES.map((s) => ({
      ...s,
      indicators: indicatorsForSource(s.id),
      runtime: healthOf(s.id) ?? null,
    })),
  });
}
