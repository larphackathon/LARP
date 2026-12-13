import { gridSnapshot } from "@/services/geo/grid";
import { HOTSPOT_RULES, scanHotspots } from "@/services/geo/hotspots";
import { json, rateLimited, tooMany } from "@/server/api";

/** GET /api/map/hotspots: threshold screening of the global sample grid, with every rule's outcome. */
export async function GET(req: Request) {
  if (rateLimited(req)) return tooMany();
  const snap = await gridSnapshot();
  const scan = scanHotspots(snap);
  return json({ ...scan, ruleDefinitions: Object.values(HOTSPOT_RULES), errors: snap.errors }, { maxAge: 600 });
}
