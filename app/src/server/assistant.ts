import "server-only";
import { newOwnerToken, ownerCookie, ownerHash, readOwnerToken } from "@/ai/conversations";
import { apiError } from "./api";

/** Owner identity for assistant routes: an httpOnly random cookie, hashed before use. */
export function owner(req: Request): { hash: string; setCookie: string | null } {
  const existing = readOwnerToken(req);
  const token = existing ?? newOwnerToken();
  const secure = new URL(req.url).protocol === "https:";
  return { hash: ownerHash(token), setCookie: existing ? null : ownerCookie(token, secure) };
}

/** Rejects cross-site writes: the Origin, when the browser sends one, must be this host. */
export function crossSite(req: Request): Response | null {
  const origin = req.headers.get("origin");
  if (!origin) return null;
  try {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host;
    if (new URL(origin).host === host) return null;
  } catch {
    /* fall through */
  }
  return apiError(403, "cross_site", "Requests must come from this site.");
}

export function withCookie(res: Response, setCookie: string | null): Response {
  if (setCookie) res.headers.append("Set-Cookie", setCookie);
  return res;
}
