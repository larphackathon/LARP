import { connection } from "next/server";
import { allAdapters, healthOf, isEnabled } from "@/adapters/registry";
import { getSource } from "@/core/sources";
import { json, rateLimited, tooMany } from "@/server/api";
import { databaseHealth } from "@/server/db";

/**
 * GET /api/health: each source's runtime status in this server process.
 * GET /api/health?probe=1: first runs one small real request per probe-capable source (use
 * before demos). Status "unknown" means no request has been made yet since the server started.
 * `database` reports whether Sachet's database answers a trivial query (no connection details).
 */
export async function GET(req: Request) {
  await connection();
  if (rateLimited(req)) return tooMany();
  const probe = new URL(req.url).searchParams.get("probe") === "1";
  if (probe) {
    await Promise.allSettled(allAdapters().filter((a) => a.probe && isEnabled(a.id)).map((a) => a.probe!()));
  }
  const sources = allAdapters().map((a) => ({ name: getSource(a.id)?.name ?? a.id, ...healthOf(a.id)! }));
  const operational = sources.filter((s) => s.integration === "operational");
  const database = await databaseHealth();
  return json({
    database,
    checkedAt: new Date().toISOString(),
    probed: probe,
    summary: {
      operationalAdapters: operational.length,
      reportingOk: operational.filter((s) => s.status === "operational").length,
      degraded: operational.filter((s) => s.status === "degraded").length,
      down: operational.filter((s) => s.status === "down").length,
      notYetChecked: operational.filter((s) => s.status === "unknown").length,
      placeholders: sources.length - operational.length,
    },
    sources,
  });
}
