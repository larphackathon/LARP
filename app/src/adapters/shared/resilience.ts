/**
 * Resilience primitives for every adapter: token bucket (stay below published limits),
 * circuit breaker (stop hammering a failing provider), and a fetch wrapper with timeout and
 * retries with exponential backoff and jitter on 429, 5xx and network errors.
 */

export class TokenBucket {
  private tokens: number;
  private last: number;
  constructor(
    private capacity: number,
    private refillPerSecond: number,
    private now: () => number = Date.now,
  ) {
    this.tokens = capacity;
    this.last = now();
  }
  private refill() {
    const t = this.now();
    this.tokens = Math.min(this.capacity, this.tokens + ((t - this.last) / 1000) * this.refillPerSecond);
    this.last = t;
  }
  /** Takes a token if one is available. Never waits: a full bucket means "try later". */
  tryTake(): boolean {
    this.refill();
    if (this.tokens >= 1) {
      this.tokens -= 1;
      return true;
    }
    return false;
  }
}

export type BreakerState = "closed" | "open" | "half_open";

export class CircuitBreaker {
  private failures = 0;
  private openedAt = 0;
  private _state: BreakerState = "closed";
  constructor(
    private failureThreshold = 4,
    private cooldownMs = 60_000,
    private now: () => number = Date.now,
  ) {}
  get state(): BreakerState {
    if (this._state === "open" && this.now() - this.openedAt >= this.cooldownMs) this._state = "half_open";
    return this._state;
  }
  canRequest(): boolean {
    return this.state !== "open";
  }
  success() {
    this.failures = 0;
    this._state = "closed";
  }
  failure() {
    this.failures += 1;
    if (this._state === "half_open" || this.failures >= this.failureThreshold) {
      this._state = "open";
      this.openedAt = this.now();
    }
  }
}

/** Errors adapters can surface. Raw provider errors never leave the adapter. */
export class ProviderError extends Error {
  constructor(
    public code: "timeout" | "rate_limited" | "upstream_error" | "bad_response" | "network" | "circuit_open" | "local_rate_limit" | "credentials_missing" | "not_supported",
    message: string,
    public status?: number,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

export interface FetchPolicy {
  timeoutMs: number;
  retries: number;
  baseDelayMs: number;
  maxDelayMs: number;
}

export const DEFAULT_POLICY: FetchPolicy = { timeoutMs: 8000, retries: 2, baseDelayMs: 400, maxDelayMs: 4000 };

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Removes credentials from a URL before it is stored or logged. */
export function redactUrl(url: string): string {
  try {
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) {
      if (/key|token|secret|password|auth|signature/i.test(k)) u.searchParams.set(k, "REDACTED");
    }
    u.username = "";
    u.password = "";
    return u.toString();
  } catch {
    return "invalid-url";
  }
}

/**
 * fetch with timeout and retries. Retries on network errors, timeouts, 429 and 5xx; respects
 * Retry-After up to maxDelayMs. Gives up on other 4xx at once. Returns the response body text.
 */
export async function fetchWithPolicy(
  url: string,
  opts: { policy?: Partial<FetchPolicy>; fetcher?: Fetcher; init?: RequestInit; delay?: (ms: number) => Promise<void> } = {},
): Promise<{ status: number; text: string; headers: Headers }> {
  const policy = { ...DEFAULT_POLICY, ...opts.policy };
  const doFetch = opts.fetcher ?? fetch;
  const wait = opts.delay ?? sleep;
  let lastErr: ProviderError | undefined;
  for (let attempt = 0; attempt <= policy.retries; attempt++) {
    if (attempt > 0) {
      const backoff = Math.min(policy.maxDelayMs, policy.baseDelayMs * 2 ** (attempt - 1));
      await wait(backoff / 2 + Math.random() * (backoff / 2));
    }
    let res: Response;
    try {
      res = await doFetch(url, {
        ...opts.init,
        signal: AbortSignal.timeout(policy.timeoutMs),
        headers: { "User-Agent": "climate-intelligence-platform/0.1 (server)", Accept: "*/*", ...(opts.init?.headers ?? {}) },
      });
    } catch (e) {
      const isTimeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
      lastErr = new ProviderError(isTimeout ? "timeout" : "network", isTimeout ? `Timed out after ${policy.timeoutMs} ms` : "Network error reaching the provider");
      continue;
    }
    if (res.ok) return { status: res.status, text: await res.text(), headers: res.headers };
    if (res.status === 429 || res.status >= 500) {
      lastErr = new ProviderError(res.status === 429 ? "rate_limited" : "upstream_error", `Provider answered HTTP ${res.status}`, res.status);
      const ra = Number(res.headers.get("retry-after"));
      if (res.status === 429 && Number.isFinite(ra) && ra * 1000 > policy.maxDelayMs) break; // do not wait minutes inside a request
      if (Number.isFinite(ra) && ra > 0) await wait(Math.min(ra * 1000, policy.maxDelayMs));
      continue;
    }
    throw new ProviderError("upstream_error", `Provider answered HTTP ${res.status}`, res.status);
  }
  throw lastErr ?? new ProviderError("network", "Request failed");
}
