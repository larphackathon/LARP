import { getSource } from "@/core/sources";
import { MAP_LAYERS, upstreamTileUrl, type RasterLayer } from "@/config/map-layers";
import { CircuitBreaker, ProviderError, TokenBucket, type Fetcher } from "../shared/resilience";
import type { DataAdapter, SourceHealth } from "../shared/types";

/**
 * Tile sources (NASA GIBS, Hansen GFC, JRC Global Surface Water). They serve map images, not
 * numeric records, so these adapters never return ProvenanceRecords: `supports()` is false for
 * every indicator query. They exist so the tile proxy has a timeout, a circuit breaker, a token
 * bucket and health counters per source, and so /api/health can probe them like any source.
 */

/** A 1×1 transparent PNG, returned when the provider has no tile there (ocean, no data). */
export const EMPTY_PNG = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="),
  (c) => c.charCodeAt(0),
);

export interface TileResult {
  status: "ok" | "empty";
  body: Uint8Array;
  contentType: string;
}

const PROBE_TILE: Record<string, { layer: string; z: number; x: number; y: number }> = {
  "nasa-gibs": { layer: "gibs-truecolor", z: 0, x: 0, y: 0 },
  "hansen-gfc": { layer: "hansen-loss", z: 2, x: 1, y: 2 },
  "jrc-gsw": { layer: "jrc-water-occurrence", z: 0, x: 0, y: 0 },
};

export class TileSource implements DataAdapter {
  private breaker: CircuitBreaker;
  private bucket: TokenBucket;
  private stats = { lastSuccessAt: null as string | null, lastFailureAt: null as string | null, lastError: null as string | null, consecutiveFailures: 0, requests: 0, cacheHits: 0 };

  constructor(
    readonly id: string,
    private fetcher: Fetcher = fetch,
    now: () => number = Date.now,
  ) {
    if (!getSource(id)) throw new Error(`Tile source ${id} has no registry entry`);
    this.breaker = new CircuitBreaker(6, 60_000, now);
    // A map view loads 20 to 60 tiles per layer; providers publish no per-user limit, so we cap
    // ourselves at 30 tiles/s with a burst of 120 per source.
    this.bucket = new TokenBucket(120, 30, now);
  }

  describe() {
    return getSource(this.id)!;
  }
  supports() {
    return false;
  }
  async fetch(): Promise<never> {
    throw new ProviderError("not_supported", `${this.describe().name} serves map images, not numeric values`);
  }

  /** Fetches one tile. Upstream 404 means "no data here" and becomes an empty tile. */
  async tile(url: string): Promise<TileResult> {
    if (!this.breaker.canRequest()) throw new ProviderError("circuit_open", "Paused after repeated failures; will retry after a cooldown");
    if (!this.bucket.tryTake()) throw new ProviderError("local_rate_limit", "Tile budget for this source is used up; try again shortly");
    this.stats.requests += 1;
    let lastErr: ProviderError | undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await this.fetcher(url, { signal: AbortSignal.timeout(8000), headers: { "User-Agent": "climate-intelligence-platform/0.1 (server)" } });
        if (res.status === 404 || res.status === 204) {
          this.ok();
          return { status: "empty", body: EMPTY_PNG, contentType: "image/png" };
        }
        if (res.ok) {
          const ct = res.headers.get("content-type") ?? "";
          if (!ct.startsWith("image/")) throw new ProviderError("bad_response", "Provider did not return an image");
          const body = new Uint8Array(await res.arrayBuffer());
          this.ok();
          return { status: "ok", body, contentType: ct };
        }
        lastErr = new ProviderError(res.status === 429 ? "rate_limited" : "upstream_error", `Provider answered HTTP ${res.status}`, res.status);
        if (res.status < 500 && res.status !== 429) break;
      } catch (e) {
        if (e instanceof ProviderError) {
          lastErr = e;
          break;
        }
        const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
        lastErr = new ProviderError(timeout ? "timeout" : "network", timeout ? "Timed out after 8000 ms" : "Network error reaching the provider");
      }
    }
    this.fail(lastErr!);
    throw lastErr!;
  }

  private ok() {
    this.breaker.success();
    this.stats.lastSuccessAt = new Date().toISOString();
    this.stats.consecutiveFailures = 0;
  }
  private fail(err: ProviderError) {
    this.breaker.failure();
    this.stats.lastFailureAt = new Date().toISOString();
    this.stats.lastError = `${err.code}: ${err.message}`;
    this.stats.consecutiveFailures += 1;
    console.warn(`[tiles] ${this.id} ${err.code}: ${err.message}`);
  }

  health(): SourceHealth {
    const breaker = this.breaker.state;
    let status: SourceHealth["status"] = "unknown";
    if (breaker === "open") status = "down";
    else if (this.stats.consecutiveFailures > 0) status = "degraded";
    else if (this.stats.lastSuccessAt) status = "operational";
    return { sourceId: this.id, integration: this.describe().integration, status, breaker, ...this.stats };
  }

  async probe() {
    const p = PROBE_TILE[this.id];
    const layer = MAP_LAYERS.find((l) => l.id === p.layer) as RasterLayer;
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - 1);
    const url = upstreamTileUrl(layer, p.z, p.x, p.y, d.toISOString().slice(0, 10));
    if (!url) throw new ProviderError("not_supported", "No probe tile");
    await this.tile(url);
  }
}

export const nasaGibs = new TileSource("nasa-gibs");
export const hansenGfc = new TileSource("hansen-gfc");
export const jrcGsw = new TileSource("jrc-gsw");
export const TILE_SOURCES: Record<string, TileSource> = { "nasa-gibs": nasaGibs, "hansen-gfc": hansenGfc, "jrc-gsw": jrcGsw };
