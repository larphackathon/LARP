import { randomUUID } from "node:crypto";
import { z } from "zod";
import { liveTokenMinter } from "@/ai";
import { toAIError } from "@/ai/gemini/provider";
import { aiLog } from "@/ai/log";
import { VOICE_PROMPT_VERSION } from "@/ai/prompts/voice";
import { liveConstraints } from "@/ai/voice/server";
import { voiceConfig } from "@/config/ai";
import { owner, withCookie } from "@/server/assistant";
import { apiError, json, rateLimited } from "@/server/api";
import { serverEnv } from "@/server/env";

const Body = z.object({
  language: z.enum(["auto", "en", "ne"]).default("auto"),
  /** The browser's last text-chat messages, so voice continues the same conversation */
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(4000) })).max(8).optional(),
});

/** Only a same-site browser request may mint a token: Origin must be present and match this host. */
function sameSiteOnly(req: Request): Response | null {
  const origin = req.headers.get("origin");
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return apiError(403, "cross_site", "Voice sessions can only be started from this site.");
  if (!origin) return apiError(403, "cross_site", "Voice sessions can only be started from this site.");
  try {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host;
    if (new URL(origin).host === host) return null;
  } catch {
    /* fall through */
  }
  return apiError(403, "cross_site", "Voice sessions can only be started from this site.");
}

/**
 * POST /api/assistant/voice/token: mints one short-lived, single-use Gemini Live token for a voice
 * conversation the person has just started. The permanent key never leaves the server. The token
 * is locked to the server's model, voice, system instruction and read-only tools; it is returned
 * once, never logged and never stored.
 */
export async function POST(req: Request) {
  const requestId = randomUUID();
  const blocked = sameSiteOnly(req);
  if (blocked) return blocked;
  if (rateLimited(req, "voiceToken")) {
    aiLog({ requestId, event: "turn_rejected", route: "/api/assistant/voice/token", code: "client_rate_limited", outcome: "rejected" });
    return apiError(429, "rate_limited", "Too many voice sessions from this address. Wait a few minutes, or type your question.");
  }
  const cfg = voiceConfig();
  const key = serverEnv().GEMINI_API_KEY;
  if (!cfg.enabled || !key) return apiError(503, "voice_unavailable", "Voice is not available on this server. You can still type your question.");
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) return apiError(415, "unsupported_media_type", "Send JSON.");
  let raw: unknown;
  try {
    const text = await req.text();
    if (text.length > 40_000) return apiError(413, "too_large", "The request is too large.");
    raw = text ? JSON.parse(text) : {};
  } catch {
    return apiError(400, "invalid_input", "The body is not valid JSON.");
  }
  const p = Body.safeParse(raw);
  if (!p.success) return apiError(400, "invalid_input", "The voice settings are invalid.");
  const me = owner(req);

  const now = Date.now();
  const expiresAt = new Date(now + cfg.sessionMs).toISOString();
  const connectBy = new Date(now + cfg.connectWindowMs).toISOString();
  const constraints = liveConstraints(cfg, { today: new Date(now).toISOString().slice(0, 10), language: p.data.language, recap: p.data.history });
  const started = Date.now();
  try {
    const token = await liveTokenMinter()(key, cfg.apiVersion, { uses: 1, expireTime: expiresAt, newSessionExpireTime: connectBy, liveConnectConstraints: constraints });
    if (!token?.name) throw new Error("no token name");
    aiLog({ requestId, event: "voice_token", route: "/api/assistant/voice/token", model: cfg.model, outcome: "ok", ms: Date.now() - started });
    const res = json({
      token: token.name,
      model: cfg.model,
      apiVersion: cfg.apiVersion,
      expiresAt,
      connectBy,
      idleMs: cfg.idleMs,
      promptVersion: VOICE_PROMPT_VERSION,
      audio: { input: { sampleRate: 16000, mimeType: "audio/pcm;rate=16000" }, output: { sampleRate: 24000 } },
    });
    res.headers.set("Cache-Control", "no-store");
    return withCookie(res, me.setCookie);
  } catch (err) {
    const e = toAIError(err);
    aiLog({ requestId, event: "voice_token", route: "/api/assistant/voice/token", model: cfg.model, code: e.code, status: e.httpStatus, outcome: "error", ms: Date.now() - started });
    const status = e.code === "rate_limited" || e.code === "quota_exhausted" ? 429 : e.code === "auth" || e.code === "billing" ? 503 : 502;
    return apiError(status, e.code, e.message);
  }
}
