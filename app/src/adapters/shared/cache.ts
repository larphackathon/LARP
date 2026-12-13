/**
 * In-process LRU cache with TTL, stale-while-revalidate and in-flight de-duplication
 * (decision 006). Two requests for the same key at the same time share one upstream call,
 * which also stops duplicate scheduled refreshes. Moves to KV once there is more than one
 * server instance.
 */
export interface CacheEntry<T> {
  value: T;
  storedAt: number;
  expiresAt: number;
}

export interface CacheResult<T> {
  value: T;
  /** "fresh" from cache, "stale" served while a refresh runs or after a failed refresh, "miss" just fetched */
  state: "fresh" | "stale" | "miss";
  storedAt: number;
}

export class TtlLruCache {
  private map = new Map<string, CacheEntry<unknown>>();
  private inflight = new Map<string, Promise<unknown>>();

  constructor(
    private maxEntries = 500,
    /** How long past expiry a stale value may still be served if the refresh fails */
    private staleGraceMs = 24 * 3600 * 1000,
    private now: () => number = Date.now,
  ) {}

  get size() {
    return this.map.size;
  }

  peek<T>(key: string): CacheEntry<T> | undefined {
    return this.map.get(key) as CacheEntry<T> | undefined;
  }

  set<T>(key: string, value: T, ttlMs: number) {
    const t = this.now();
    this.map.delete(key);
    this.map.set(key, { value, storedAt: t, expiresAt: t + ttlMs });
    while (this.map.size > this.maxEntries) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.map.delete(oldest);
    }
  }

  clear() {
    this.map.clear();
    this.inflight.clear();
  }

  /**
   * Returns a fresh cached value, or loads one. When the cached value has expired, the loader
   * runs; if it fails and the old value is within the grace period, the old value is returned
   * marked "stale" (the caller must show it as stale). Otherwise the error propagates.
   */
  async getOrLoad<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<CacheResult<T>> {
    const hit = this.peek<T>(key);
    const t = this.now();
    if (hit && hit.expiresAt > t) {
      this.map.delete(key);
      this.map.set(key, hit);
      return { value: hit.value, state: "fresh", storedAt: hit.storedAt };
    }
    let p = this.inflight.get(key) as Promise<T> | undefined;
    if (!p) {
      p = loader().finally(() => this.inflight.delete(key));
      this.inflight.set(key, p);
    }
    try {
      const value = await p;
      this.set(key, value, ttlMs);
      return { value, state: "miss", storedAt: this.now() };
    } catch (err) {
      if (hit && t - hit.expiresAt < this.staleGraceMs) return { value: hit.value, state: "stale", storedAt: hit.storedAt };
      throw err;
    }
  }
}
