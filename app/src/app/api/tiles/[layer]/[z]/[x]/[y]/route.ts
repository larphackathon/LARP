import { z } from "zod";
import { getMapLayer, upstreamTileUrl } from "@/config/map-layers";
import { TILE_SOURCES } from "@/adapters/tiles";
import { isEnabled } from "@/adapters/registry";
import { ProviderError } from "@/adapters/shared/resilience";
import { apiError, rateLimited, tooMany } from "@/server/api";

/**
 * GET /api/tiles/<layer>/<z>/<x>/<y>?date=YYYY-MM-DD
 *
 * Tile proxy for the raster layers in src/config/map-layers.ts. The browser never calls the
 * imagery providers: only layers in that registry are served, the URL is built here from the
 * registry template, and z/x/y and the date are validated first. Missing tiles become a
 * transparent tile; provider failures become 502 so the map shows the layer's error state.
 */
const Params = z.object({
  layer: z.string().regex(/^[a-z0-9-]{3,48}$/),
  z: z.coerce.number().int().min(0).max(22),
  x: z.coerce.number().int().min(0),
  y: z.coerce.number().int().min(0),
});

export async function GET(req: Request, ctx: { params: Promise<{ layer: string; z: string; x: string; y: string }> }) {
  if (rateLimited(req, "tiles")) return tooMany();
  const p = Params.safeParse(await ctx.params);
  if (!p.success) return apiError(400, "invalid_input", "Tile coordinates are invalid.");
  const { layer: id, z: zoom, x, y } = p.data;
  const layer = getMapLayer(id);
  if (!layer || layer.render !== "raster") return apiError(404, "unknown_layer", "No raster layer with this id.");
  const max = 2 ** zoom;
  if (x >= max || y >= max) return apiError(400, "invalid_input", "Tile is outside the map at this zoom.");
  if (zoom > layer.maxNativeZoom) return apiError(400, "invalid_input", `This layer has tiles up to zoom ${layer.maxNativeZoom}.`);
  const date = new URL(req.url).searchParams.get("date") ?? undefined;
  const url = upstreamTileUrl(layer, zoom, x, y, date);
  if (!url) return apiError(400, "invalid_input", "This layer needs a valid date within its record.");
  if (!isEnabled(layer.sourceId)) return apiError(503, "disabled", "This source is switched off by configuration.");
  const source = TILE_SOURCES[layer.sourceId];
  if (!source) return apiError(500, "misconfigured", "No tile source for this layer.");
  try {
    const t = await source.tile(url);
    const today = new Date().toISOString().slice(0, 10);
    // Past days and static layers do not change; today's GIBS image fills in during the day.
    const maxAge = date === today ? 900 : 86_400;
    return new Response(t.body as BodyInit, {
      headers: {
        "Content-Type": t.contentType,
        "Cache-Control": `public, max-age=${maxAge}, s-maxage=${maxAge * 7}`,
        "X-Content-Type-Options": "nosniff",
        "X-Tile-Status": t.status,
      },
    });
  } catch (e) {
    const msg = e instanceof ProviderError ? e.message : "Unexpected error";
    return apiError(502, "upstream_unavailable", `Imagery unavailable right now: ${msg}`);
  }
}
