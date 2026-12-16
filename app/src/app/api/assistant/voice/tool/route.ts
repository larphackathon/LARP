import { randomUUID } from "node:crypto";
import { z } from "zod";
import { aiLog } from "@/ai/log";
import { executeTool, resultForModel } from "@/ai/tools";
import { isVoiceTool } from "@/ai/voice/server";
import { voiceConfig } from "@/config/ai";
import { crossSite } from "@/server/assistant";
import { apiError, json, rateLimited } from "@/server/api";

const Body = z.object({
  name: z.string().min(1).max(64),
  arguments: z.record(z.string(), z.unknown()).default({}),
});

/**
 * POST /api/assistant/voice/tool: runs one tool call the Live model asked for during a voice
 * conversation. Only the read-only voice allowlist (find a place, current conditions, Sachet
 * assessments, incidents, timeline, feed health) can run; arguments are validated by the tool's
 * schema. Nothing here can write, send, approve or delete. The result goes back to the model as data.
 */
export async function POST(req: Request) {
  const requestId = randomUUID();
  const blocked = crossSite(req);
  if (blocked) return blocked;
  if (rateLimited(req, "voiceTool")) return apiError(429, "rate_limited", "Too many data look-ups. Wait a moment.");
  if (!voiceConfig().enabled) return apiError(503, "voice_unavailable", "Voice is not available on this server.");
  let raw: unknown;
  try {
    const text = await req.text();
    if (text.length > 8_000) return apiError(413, "too_large", "The request is too large.");
    raw = JSON.parse(text);
  } catch {
    return apiError(400, "invalid_input", "The body is not valid JSON.");
  }
  const p = Body.safeParse(raw);
  if (!p.success) return apiError(400, "invalid_input", "The tool call is invalid.");
  if (!isVoiceTool(p.data.name)) return apiError(400, "tool_not_allowed", "That tool is not available in voice conversations.");
  const exec = await executeTool(p.data.name, p.data.arguments);
  const r = resultForModel(exec, voiceConfig().maxToolResultChars);
  aiLog({ requestId, event: "voice_tool", route: "/api/assistant/voice/tool", tool: exec.name, outcome: exec.ok ? "ok" : "error", code: exec.error?.code, ms: exec.ms });
  return json({
    ok: exec.ok,
    name: exec.name,
    activity: exec.activity,
    summary: exec.ok ? exec.output!.summary : exec.error!.message,
    result: r.text,
    isError: r.isError,
    sources: exec.ok ? exec.output!.sources : [],
    ms: exec.ms,
  });
}
