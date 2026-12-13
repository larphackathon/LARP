import "server-only";
import { z } from "zod";
import { apiError, json, parseParams, rateLimited, tooMany } from "./api";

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
