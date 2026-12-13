import "server-only";
import { z } from "zod";
import { TokenBucket } from "@/adapters/shared/resilience";

/**
 * Helpers shared by the /api route handlers: input validation, a per-IP rate limit, and one
 * JSON envelope. Errors never include stack traces, provider bodies or secrets.
 */
const buckets = new Map<string, TokenBucket>();

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
}

const LIMITS = {
  /** 60 requests per minute per IP, burst 60 (a dashboard page fans out to about 15 calls) */
  api: { burst: 60, perSecond: 1 },
  /** Map tiles: a view loads 20 to 60 tiles per layer, so 600 a minute with a burst of 300 */
  tiles: { burst: 300, perSecond: 10 },
  /** Assistant messages: each can trigger several model and tool calls (6 a minute, burst 6) */
  assistant: { burst: 6, perSecond: 0.1 },
  /** Sachet governance actions (verify, draft, approve, simulate...): 30 a minute, burst 30 */
  action: { burst: 30, perSecond: 0.5 },
  /** Public report intake: 5 per 10 minutes per IP (Prompt 5) */
  report: { burst: 5, perSecond: 1 / 120 },
  /** Demo sign-in attempts (access-code guessing): 5, then one every 30 s */
  login: { burst: 5, perSecond: 1 / 30 },
} as const;

/** Per-IP limits. Provider budgets are enforced separately per adapter. In-process; moves to KV with the cache. */
export function rateLimited(req: Request, kind: keyof typeof LIMITS = "api"): boolean {
  const key = `${kind}|${clientIp(req)}`;
  let b = buckets.get(key);
  if (!b) {
    if (buckets.size > 10_000) buckets.clear();
    b = new TokenBucket(LIMITS[kind].burst, LIMITS[kind].perSecond);
    buckets.set(key, b);
  }
  return !b.tryTake();
}

export function json(data: unknown, init: { status?: number; maxAge?: number } = {}) {
  return Response.json(data, {
    status: init.status ?? 200,
    headers: {
      "Cache-Control": init.maxAge ? `public, max-age=${init.maxAge}, stale-while-revalidate=${init.maxAge * 2}` : "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export function apiError(status: number, code: string, message: string, issues?: unknown) {
  return json({ error: { code, message, issues } }, { status });
}

export function tooMany() {
  return apiError(429, "rate_limited", "Too many requests from this address. Wait a minute and try again.");
}

/** Reads URLSearchParams into an object, turning numeric strings into numbers where the schema wants them. */
export function parseParams<T extends z.ZodType>(schema: T, params: URLSearchParams): { ok: true; data: z.infer<T> } | { ok: false; res: Response } {
  const raw: Record<string, string> = {};
  for (const [k, v] of params) raw[k] = v;
  const r = schema.safeParse(raw);
  if (!r.success) {
    return {
      ok: false,
      res: apiError(400, "invalid_input", "Some query parameters are missing or invalid.", r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }))),
    };
  }
  return { ok: true, data: r.data };
}

export const Lat = z.coerce.number().min(-90).max(90);
export const Lon = z.coerce.number().min(-180).max(180);
export const Ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD");

/** ISO 3166-1 alpha-3, or an OWID aggregate code such as OWID_WRL. */
export const CountryCode = z
  .string()
  .toUpperCase()
  .regex(/^([A-Z]{3}|OWID_[A-Z]{3,4})$/, "ISO 3166-1 alpha-3 code or OWID_WRL");

/** Comma-separated country codes, 1 to 12, de-duplicated. */
export const CountryList = z
  .string()
  .transform((s) => [...new Set(s.split(",").map((x) => x.trim().toUpperCase()).filter(Boolean))])
  .pipe(z.array(CountryCode).min(1).max(12));
