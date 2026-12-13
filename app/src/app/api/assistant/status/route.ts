import { getProvider } from "@/ai";
import type { AssistantStatus } from "@/ai/messages";
import { PROMPT_VERSION } from "@/ai/prompts/system";
import { TOOLS } from "@/ai/tools";
import { usageSnapshot } from "@/ai/usage";
import { aiConfig } from "@/config/ai";
import { json, rateLimited, tooMany } from "@/server/api";

export const dynamic = "force-dynamic";

/** GET /api/assistant/status: whether the assistant is connected, which model, limits and usage. Never the key. */
export async function GET(req: Request) {
  if (rateLimited(req)) return tooMany();
  const c = aiConfig();
  const body: AssistantStatus = {
    configured: getProvider() !== null,
    provider: "Google Gemini (Interactions API)",
    model: c.model,
    fallbackModel: c.fallbackModel,
    tier: c.tier,
    webResearch: c.webResearch,
    promptVersion: PROMPT_VERSION,
    tools: Object.values(TOOLS).map((t) => ({ name: t.name, activity: t.activity, description: t.description })),
    limits: { messagesPerMinute: 6, maxMessageChars: c.maxMessageChars, maxTurnsPerConversation: c.maxTurnsPerConversation, conversationHours: Math.round(c.conversationTtlMs / 36e5) },
    usage: usageSnapshot(),
    privacy:
      c.tier === "free"
        ? "Free tier: Google may use prompts and answers to improve its products, and keeps interactions for 1 day. Do not enter personal or confidential information."
        : "Paid tier: Google does not use prompts to improve its products; interactions are kept for up to 55 days unless a shorter period is set in AI Studio.",
  };
  return json(body);
}
