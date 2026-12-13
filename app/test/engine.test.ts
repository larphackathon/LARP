import { describe, expect, it, vi } from "vitest";
import { TtlLruCache } from "@/adapters/shared/cache";
import { CircuitBreaker, fetchWithPolicy, ProviderError, redactUrl, TokenBucket } from "@/adapters/shared/resilience";
import { SourceClient } from "@/adapters/shared/client";
import { fixture, replay } from "./helpers";

const noDelay = async () => {};

describe("fetchWithPolicy", () => {
  it("retries a real Open-Meteo 429 and succeeds on the next attempt", async () => {
    const { fetcher, calls } = replay([
      { status: 429, body: fixture("open-meteo-archive-429.json") },
      { status: 200, body: fixture("open-meteo-archive.json") },
    ]);
    const r = await fetchWithPolicy("https://archive-api.open-meteo.com/v1/archive", { fetcher, delay: noDelay });
    expect(calls).toHaveLength(2);
    expect(JSON.parse(r.text).daily.temperature_2m_mean[0]).toBe(18.2);
  });

  it("gives up after the retry budget with a rate_limited error", async () => {
    const { fetcher, calls } = replay([{ status: 429, body: fixture("open-meteo-archive-429.json") }]);
    await expect(fetchWithPolicy("https://x.test/a", { fetcher, delay: noDelay, policy: { retries: 2 } })).rejects.toMatchObject({ code: "rate_limited", status: 429 });
    expect(calls).toHaveLength(3);
  });

  it("does not retry other 4xx errors", async () => {
    const { fetcher, calls } = replay([{ status: 400, body: '{"error":true,"reason":"bad"}' }]);
    await expect(fetchWithPolicy("https://x.test/a", { fetcher, delay: noDelay })).rejects.toMatchObject({ code: "upstream_error", status: 400 });
    expect(calls).toHaveLength(1);
  });

  it("does not wait minutes inside a request when Retry-After is long", async () => {
    const { fetcher, calls } = replay([{ status: 429, body: "", headers: { "retry-after": "3600" } }]);
    await expect(fetchWithPolicy("https://x.test/a", { fetcher, delay: noDelay })).rejects.toMatchObject({ code: "rate_limited" });
    expect(calls).toHaveLength(1);
  });

  it("times out a hanging provider", async () => {
    const hang = (_u: string, init?: RequestInit) =>
      new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(Object.assign(new Error("t"), { name: "TimeoutError" }))));
    await expect(fetchWithPolicy("https://x.test/a", { fetcher: hang, delay: noDelay, policy: { timeoutMs: 20, retries: 0 } })).rejects.toMatchObject({ code: "timeout" });
  });

  it("maps network failures to a ProviderError without leaking the raw error", async () => {
    const boom = async () => {
      throw new TypeError("getaddrinfo ENOTFOUND secret-host");
    };
    const err = await fetchWithPolicy("https://x.test/a", { fetcher: boom, delay: noDelay, policy: { retries: 0 } }).catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.message).not.toMatch(/secret-host/);
  });
});

describe("redactUrl", () => {
  it("removes keys and tokens from stored URLs", () => {
    const u = redactUrl("https://api.example.org/v3?api_key=abc123&MAP_KEY=zzz&token=t&lat=1");
    expect(u).not.toMatch(/abc123|zzz|=t&/);
    expect(u).toMatch(/lat=1/);
  });
});

describe("TokenBucket and CircuitBreaker", () => {
  it("refuses requests beyond the budget, then refills", () => {
    let t = 0;
    const b = new TokenBucket(2, 1, () => t);
    expect([b.tryTake(), b.tryTake(), b.tryTake()]).toEqual([true, true, false]);
    t += 1000;
    expect(b.tryTake()).toBe(true);
  });

  it("opens after repeated failures, half-opens after the cooldown, closes on success", () => {
    let t = 0;
    const c = new CircuitBreaker(3, 1000, () => t);
    c.failure();
    c.failure();
    expect(c.canRequest()).toBe(true);
    c.failure();
    expect(c.state).toBe("open");
    t += 1000;
    expect(c.state).toBe("half_open");
    c.success();
    expect(c.state).toBe("closed");
  });
});

describe("TtlLruCache", () => {
  it("serves fresh values without calling the loader again", async () => {
    const t = 0;
    const cache = new TtlLruCache(10, 10_000, () => t);
    const loader = vi.fn(async () => "v1");
    await cache.getOrLoad("k", 1000, loader);
    const r = await cache.getOrLoad("k", 1000, loader);
    expect(r.state).toBe("fresh");
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("shares one upstream call between concurrent requests", async () => {
    const cache = new TtlLruCache();
    const loader = vi.fn(() => new Promise<string>((res) => setTimeout(() => res("v"), 5)));
    await Promise.all([cache.getOrLoad("k", 1000, loader), cache.getOrLoad("k", 1000, loader), cache.getOrLoad("k", 1000, loader)]);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("serves the expired value marked stale when the refresh fails, within the grace period", async () => {
    let t = 0;
    const cache = new TtlLruCache(10, 5000, () => t);
    await cache.getOrLoad("k", 1000, async () => "old");
    t = 2000;
    const r = await cache.getOrLoad("k", 1000, async () => {
      throw new ProviderError("upstream_error", "down");
    });
    expect(r).toMatchObject({ value: "old", state: "stale" });
    t = 10_000;
    await expect(cache.getOrLoad("k", 1000, async () => Promise.reject(new ProviderError("upstream_error", "down")))).rejects.toThrow("down");
  });

  it("evicts the least recently used entry", () => {
    const cache = new TtlLruCache(2);
    cache.set("a", 1, 1000);
    cache.set("b", 2, 1000);
    cache.set("c", 3, 1000);
    expect(cache.peek("a")).toBeUndefined();
    expect(cache.size).toBe(2);
  });
});

describe("SourceClient health", () => {
  it("reports degraded after a failure and opens the circuit after four", async () => {
    const { fetcher } = replay([{ status: 503, body: "" }]);
    const client = new SourceClient({ sourceId: "open-meteo", ratePerSecond: 100, burst: 100, fetcher, cache: new TtlLruCache(), policy: { retries: 0 } });
    await expect(client.getText("https://x.test/1")).rejects.toMatchObject({ code: "upstream_error" });
    expect(client.health().status).toBe("degraded");
    for (const n of [2, 3, 4]) await client.getText(`https://x.test/${n}`).catch(() => {});
    expect(client.health()).toMatchObject({ status: "down", breaker: "open" });
    await expect(client.getText("https://x.test/5")).rejects.toMatchObject({ code: "circuit_open" });
  });

  it("caches successful responses and counts cache hits", async () => {
    const { fetcher, calls } = replay([{ status: 200, body: "ok" }]);
    const client = new SourceClient({ sourceId: "nasa-power", ratePerSecond: 100, burst: 100, fetcher, cache: new TtlLruCache() });
    await client.getText("https://x.test/a");
    await client.getText("https://x.test/a");
    expect(calls).toHaveLength(1);
    expect(client.health()).toMatchObject({ status: "operational", cacheHits: 1, requests: 1 });
  });

  it("stops at the local rate budget instead of exceeding provider limits", async () => {
    const { fetcher } = replay([{ status: 200, body: "ok" }]);
    const client = new SourceClient({ sourceId: "owid", ratePerSecond: 0.001, burst: 1, fetcher, cache: new TtlLruCache() });
    await client.getText("https://x.test/a");
    await expect(client.getText("https://x.test/b")).rejects.toMatchObject({ code: "local_rate_limit" });
  });
});
