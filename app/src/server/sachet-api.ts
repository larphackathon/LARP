import "server-only";
import { z } from "zod";
import { apiError, json, parseParams, rateLimited, tooMany } from "./api";
import { crossSite } from "./assistant";
import { getActor } from "./session";
import { GovernanceError, newCtx, type ActionCtx } from "@/services/sachet/audit";

/**
 * Shared wrapper for /api/sachet/* routes (dynamic: they read the request): rate limit, query validation and one
 * error shape. A database failure is a 503 with a plain message, never the driver's error text
 * (it can contain a connection string).
 */
export function sachetGet<T extends z.ZodType>(schema: T, handler: (q: z.infer<T>, req: Request) => Promise<Response>) {
  return async (req: Request) => {
    if (rateLimited(req)) return tooMany();
    const p = parseParams(schema, new URL(req.url).searchParams);
    if (!p.ok) return p.res;
    try {
      return await handler(p.data, req);
    } catch (e) {
      console.error("[sachet-api]", req.url.split("?")[0], e instanceof Error ? e.name : "error");
      return apiError(503, "database_unavailable", "Sachet's database is not available right now. Try again shortly.");
    }
  };
}

export const IdParam = z.string().uuid("Must be a record id (UUID).");
export type IdCtx = { params: Promise<{ id: string }> };

export function sachetGetById(handler: (id: string) => Promise<unknown | null>, what: string) {
  return async (req: Request, ctx: IdCtx) => {
    if (rateLimited(req)) return tooMany();
    const id = IdParam.safeParse((await ctx.params).id);
    if (!id.success) return apiError(400, "invalid_input", `Invalid ${what} id.`);
    try {
      const found = await handler(id.data);
      return found ? json(found) : apiError(404, "not_found", `No ${what} with this id is available.`);
    } catch (e) {
      console.error("[sachet-api]", what, e instanceof Error ? e.name : "error");
      return apiError(503, "database_unavailable", "Sachet's database is not available right now. Try again shortly.");
    }
  };
}

export const Limit = z.coerce.number().int().min(1).max(200).default(50);
export const Uuid = z.string().uuid();

// ---------- Prompt 5: authenticated, audited write routes ----------

/** Bodies are small JSON objects; anything larger is refused before parsing. */
const MAX_BODY_BYTES = 32 * 1024;

export interface ActionArgs<B> {
  body: B;
  ctx: ActionCtx;
  req: Request;
  params: Record<string, string>;
}

type RouteCtx = { params: Promise<Record<string, string>> } | undefined;

/** Maps service errors to the shared error envelope. Never returns driver or stack text. */
export function errorResponse(e: unknown, where: string): Response {
  if (e instanceof GovernanceError) return apiError(e.status, e.code, e.message, e.issues);
  const code = (e as { code?: string; cause?: { code?: string } })?.code ?? (e as { cause?: { code?: string } })?.cause?.code;
  if (code === "42501") return apiError(409, "locked", "The database refused this change because the record is locked or append-only.");
  console.error("[sachet-api]", where, e instanceof Error ? e.name : "error");
  return apiError(503, "database_unavailable", "Sachet's database is not available right now. Try again shortly.");
}

/**
 * Wrapper for every Sachet write route: rate limit, same-site Origin check, size-limited JSON body validated
 * with Zod (strict schemas reject unknown fields such as a client-supplied role or state), the server-side
 * actor from the session cookie, a request id for the audit trail, and one error shape.
 */
export function sachetAction<T extends z.ZodType>(
  schema: T | null,
  handler: (a: ActionArgs<z.infer<T>>) => Promise<Response>,
  opts: { limit?: "action" | "report" | "login" } = {},
) {
  return async (req: Request, routeCtx?: RouteCtx) => {
    if (rateLimited(req, opts.limit ?? "action")) return tooMany();
    const cross = crossSite(req);
    if (cross) return cross;
    let body: unknown = {};
    if (schema) {
      const text = await req.text().catch(() => "");
      if (text.length > MAX_BODY_BYTES) return apiError(413, "too_large", "The request body is too large.");
      try {
        body = text ? JSON.parse(text) : {};
      } catch {
        return apiError(400, "invalid_json", "The request body must be JSON.");
      }
      const r = schema.safeParse(body);
      if (!r.success) {
        return apiError(400, "invalid_input", "Some fields are missing or invalid.", r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
      }
      body = r.data;
    }
    const params = (await routeCtx?.params) ?? {};
    if (params.id !== undefined && !IdParam.safeParse(params.id).success) return apiError(400, "invalid_input", "Invalid record id.");
    try {
      const ctx = newCtx(await getActor(req));
      return await handler({ body: body as z.infer<T>, ctx, req, params });
    } catch (e) {
      return errorResponse(e, req.url.split("?")[0]);
    }
  };
}

/** Wrapper for Sachet reads that depend on who is signed in. */
export function sachetRead<T extends z.ZodType>(schema: T, handler: (a: { q: z.infer<T>; ctx: ActionCtx; params: Record<string, string> }) => Promise<Response>) {
  return async (req: Request, routeCtx?: RouteCtx) => {
    if (rateLimited(req)) return tooMany();
    const p = parseParams(schema, new URL(req.url).searchParams);
    if (!p.ok) return p.res;
    const params = (await routeCtx?.params) ?? {};
    if (params.id !== undefined && !IdParam.safeParse(params.id).success) return apiError(400, "invalid_input", "Invalid record id.");
    try {
      return await handler({ q: p.data, ctx: newCtx(await getActor(req)), params });
    } catch (e) {
      return errorResponse(e, req.url.split("?")[0]);
    }
  };
}
