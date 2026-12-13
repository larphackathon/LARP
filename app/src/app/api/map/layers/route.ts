import { MAP_LAYERS, LAYER_GROUPS, PRODUCT_LABEL, latestDate } from "@/config/map-layers";
import { healthOf } from "@/adapters/registry";
import { json, rateLimited, tooMany } from "@/server/api";

/** GET /api/map/layers: the layer registry (without upstream URLs), each layer's newest expected date and its source's runtime status. */
export async function GET(req: Request) {
  if (rateLimited(req)) return tooMany();
  const layers = MAP_LAYERS.map((l) => {
    // Upstream URLs stay on the server: the browser only ever sees /api/tiles paths.
    const rest: Record<string, unknown> = { ...l };
    const hasProviderLegend = Boolean(rest.legendUpstream);
    delete rest.upstream;
    delete rest.legendUpstream;
    return { ...rest, productLabel: PRODUCT_LABEL[l.product], hasProviderLegend, latestDate: latestDate(l), sourceStatus: healthOf(l.sourceId)?.status ?? "unknown" };
  });
  return json({ groups: LAYER_GROUPS, layers }, { maxAge: 300 });
}
