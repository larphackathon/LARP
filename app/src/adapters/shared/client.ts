import { getSource } from "@/core/sources";
import { TtlLruCache } from "./cache";
import { CircuitBreaker, fetchWithPolicy, ProviderError, redactUrl, TokenBucket, type Fetcher, type FetchPolicy } from "./resilience";
import type { SourceHealth } from "./types";

/** Logs without secrets: URLs are redacted, bodies are never logged. */
function logFailure(sourceId: string, url: string, err: ProviderError) {
  console.warn(`[data-engine] ${sourceId} ${err.code}${err.status ? ` ${err.status}` : ""}: ${err.message} (${redactUrl(url)})`);
}

export interface SourceClientOptions {
  sourceId: string;
  /** Requests per second the token bucket allows, set below the provider's published limit */
  ratePerSecond: number;
  burst: number;
  policy?: Partial<FetchPolicy>;
  fetcher?: Fetcher;
  cache?: TtlLruCache;
  now?: () => number;
}

/** One per source: cache, token bucket, circuit breaker and health counters around fetch. */
export class SourceClient {
  readonly sourceId: string;
  private bucket: TokenBucket;
  readonly breaker: CircuitBreaker;
  private cache: TtlLruCache;
  private stats = { lastSuccessAt: null as string | null, lastFailureAt: null as string | null, lastError: null as string | null, consecutiveFailures: 0, requests: 0, cacheHits: 0 };

  constructor(private opts: SourceClientOptions) {
    this.sourceId = opts.sourceId;
    const now = opts.now ?? Date.now;
    this.bucket = new TokenBucket(opts.burst, opts.ratePerSecond, now);
    this.breaker = new CircuitBreaker(4, 60_000, now);
    this.cache = opts.cache ?? sharedCache;
  }

  /** Fetches text through the cache. ttlSeconds defaults to the source registry's TTL. */
  async getText(url: string, ttlSeconds?: number, init?: RequestInit): Promise<{ text: string; cache: "fresh" | "stale" | "miss"; storedAt: number }> {
    const ttl = (ttlSeconds ?? getSource(this.sourceId)?.cacheTtlSeconds ?? 900) * 1000;
    const key = `${this.sourceId}|${url}`;
    const res = await this.cache.getOrLoad(key, ttl, () => this.load(url, init));
    if (res.state !== "miss") this.stats.cacheHits += 1;
    return { text: res.value, cache: res.state, storedAt: res.storedAt };
  }

  private async load(url: string, init?: RequestInit): Promise<string> {
    if (!this.breaker.canRequest()) throw new ProviderError("circuit_open", "Paused after repeated failures; will retry after a cooldown");
    if (!this.bucket.tryTake()) throw new ProviderError("local_rate_limit", "Local request budget for this source is used up; try again shortly");
    this.stats.requests += 1;
    try {
      const r = await fetchWithPolicy(url, { policy: this.opts.policy, fetcher: this.opts.fetcher, init });
      this.breaker.success();
      this.stats.lastSuccessAt = new Date().toISOString();
      this.stats.consecutiveFailures = 0;
      return r.text;
    } catch (e) {
      const err = e instanceof ProviderError ? e : new ProviderError("network", "Unexpected error");
      this.breaker.failure();
      this.stats.lastFailureAt = new Date().toISOString();
      this.stats.lastError = `${err.code}: ${err.message}`;
      this.stats.consecutiveFailures += 1;
      logFailure(this.sourceId, url, err);
      throw err;
    }
  }

  /** Records a parse failure (bad response) against the source's health. */
  markBadResponse(message: string) {
    this.stats.lastFailureAt = new Date().toISOString();
    this.stats.lastError = `bad_response: ${message}`;
  }

  health(): SourceHealth {
    const src = getSource(this.sourceId);
    const breaker = this.breaker.state;
    let status: SourceHealth["status"] = "unknown";
    if (breaker === "open") status = "down";
    else if (this.stats.consecutiveFailures > 0) status = "degraded";
    else if (this.stats.lastSuccessAt) status = "operational";
    return { sourceId: this.sourceId, integration: src?.integration ?? "not_integrated", status, breaker, ...this.stats };
  }
}

/** Process-wide cache shared by all sources (bounded LRU). */
export const sharedCache = new TtlLruCache(500);
