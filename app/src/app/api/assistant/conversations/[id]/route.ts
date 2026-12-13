import { z } from "zod";
import { conversations } from "@/ai";
import { crossSite, owner } from "@/server/assistant";
import { apiError, json, rateLimited, tooMany } from "@/server/api";

export const dynamic = "force-dynamic";

const Id = z.string().uuid();
type Ctx = { params: Promise<{ id: string }> };

async function find(req: Request, ctx: Ctx): Promise<{ res: Response } | { id: string; owner: string }> {
  const id = Id.safeParse((await ctx.params).id);
  if (!id.success) return { res: apiError(400, "invalid_input", "Invalid conversation id.") };
  return { id: id.data, owner: owner(req).hash };
}

/** GET: one conversation with its messages (owner only; anyone else gets 404). */
export async function GET(req: Request, ctx: Ctx) {
  if (rateLimited(req)) return tooMany();
  const f = await find(req, ctx);
  if ("res" in f) return f.res;
  const c = conversations().get(f.id, f.owner);
  return c ? json(conversations().detail(c)) : apiError(404, "not_found", "This conversation does not exist or has expired.");
}

/** DELETE: removes the conversation from this server. */
export async function DELETE(req: Request, ctx: Ctx) {
  const blocked = crossSite(req);
  if (blocked) return blocked;
  if (rateLimited(req)) return tooMany();
  const f = await find(req, ctx);
  if ("res" in f) return f.res;
  const c = conversations().get(f.id, f.owner);
  if (c?.busy) return apiError(409, "busy", "Stop the answer first.");
  return conversations().delete(f.id, f.owner) ? json({ deleted: true }) : apiError(404, "not_found", "This conversation does not exist or has expired.");
}

const Patch = z.object({ title: z.string().trim().min(1).max(80) });

/** PATCH {title}: renames the conversation. */
export async function PATCH(req: Request, ctx: Ctx) {
  const blocked = crossSite(req);
  if (blocked) return blocked;
  if (rateLimited(req)) return tooMany();
  const f = await find(req, ctx);
  if ("res" in f) return f.res;
  const body = Patch.safeParse(await req.json().catch(() => null));
  if (!body.success) return apiError(400, "invalid_input", "Give a title of 1 to 80 characters.");
  const c = conversations().rename(f.id, f.owner, body.data.title);
  return c ? json(conversations().summary(c)) : apiError(404, "not_found", "This conversation does not exist or has expired.");
}
