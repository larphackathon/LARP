import { getMapLayer } from "@/config/map-layers";
import { apiError, rateLimited, tooMany } from "@/server/api";

/** GET /api/map/legend/<layer>: the provider's own legend image (GIBS SVG), proxied from the registry URL only. */
export async function GET(req: Request, ctx: { params: Promise<{ layer: string }> }) {
  if (rateLimited(req)) return tooMany();
  const { layer: id } = await ctx.params;
  const layer = getMapLayer(id);
  if (!layer || layer.render !== "raster" || !layer.legendUpstream) return apiError(404, "unknown_layer", "This layer has no provider legend.");
  try {
    const res = await fetch(layer.legendUpstream, { signal: AbortSignal.timeout(8000) });
    const ct = res.headers.get("content-type") ?? "";
    if (!res.ok || !/svg|image/.test(ct)) return apiError(502, "upstream_unavailable", "Legend unavailable right now.");
    const svg = await res.text();
    // Served as an image (<img src>), which cannot run scripts; strip any script anyway.
    const safe = svg.replace(/<script[\s\S]*?<\/script>/gi, "");
    return new Response(safe, {
      headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=604800", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'" },
    });
  } catch {
    return apiError(502, "upstream_unavailable", "Legend unavailable right now.");
  }
}
