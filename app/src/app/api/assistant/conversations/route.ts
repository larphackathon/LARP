import { conversations } from "@/ai";
import { owner, withCookie } from "@/server/assistant";
import { json, rateLimited, tooMany } from "@/server/api";

export const dynamic = "force-dynamic";

/** GET /api/assistant/conversations: this browser's conversations, newest first. */
export async function GET(req: Request) {
  if (rateLimited(req)) return tooMany();
  const me = owner(req);
  return withCookie(json({ conversations: conversations().list(me.hash) }), me.setCookie);
}
