import { z } from "zod";
import { GRID_INDICATORS, gridAttribution, gridLayer, gridSnapshot } from "@/services/geo/grid";
import { json, parseParams, rateLimited, tooMany } from "@/server/api";

const Query = z.object({ indicator: z.enum(GRID_INDICATORS), day: z.coerce.number().int().min(0).max(2).default(0) });

/** GET /api/map/grid?indicator=&day=: one indicator at the 216 global sample points, as provenance records. */
export async function GET(req: Request) {
  if (rateLimited(req)) return tooMany();
  const p = parseParams(Query, new URL(req.url).searchParams);
  if (!p.ok) return p.res;
  const snap = await gridSnapshot();
  const records = gridLayer(snap, p.data.indicator, p.data.day);
  const srcId = p.data.indicator === "pm25" ? "open-meteo-air-quality" : "open-meteo";
  const err = snap.errors.find((e) => e.sourceId === srcId);
  return json(
    {
      query: p.data,
      status: records.length ? "ok" : "unavailable",
      records,
      attribution: gridAttribution(p.data.indicator),
      sampling: { spacingDeg: 15, points: snap.points.length, note: "Values exist only at the sample points; nothing is interpolated between them." },
      unavailableReason: records.length ? undefined : `Data unavailable right now${err ? `: ${err.error}` : "."}`,
    },
    { maxAge: records.length ? 600 : 0 },
  );
}
