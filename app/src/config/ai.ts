import "server-only";
import { serverEnv } from "@/server/env";

/**
 * AI assistant settings in one place. Model ids live here (or in GEMINI_MODEL), never in code
 * that calls the provider, so a model can be swapped without touching the assistant.
 *
 * Model choice (checked 13 Dec 2026 on aistudio.google.com/docs/models and /docs/pricing):
 * - gemini-3.8-flash: stable, one of the two models Google recommends for new projects, supports
 *   function calling and streaming through the Interactions API, and is free of charge on the
 *   free tier. Paid: $0.75 input / $3.75 output per 1M tokens until 31 Dec 2026, then $1.50 / $7.50.
 * - gemini-3.5-flash-lite is cheaper ($0.30 / $2.50) and is the suggested fallback, but it is
 *   only used when GEMINI_FALLBACK_MODEL names it: the app never switches model on its own.
 * - Google Search grounding is not available on the free tier for these models. Paid: 5,000
 *   free requests a month shared across Gemini 3 models, then $14 per 1,000.
 */
export const DEFAULT_MODEL = "gemini-3.8-flash";
const MODEL_ID = /^[a-z0-9][a-z0-9.\-]{2,63}$/;

export interface AiConfig {
  provider: "gemini";
  configured: boolean;
  model: string;
  fallbackModel: string | null;
  tier: "free" | "paid";
  /** Web research mode (Google Search grounding) is offered only on a paid key, and only when switched on */
  webResearch: boolean;
  /** Response length cap per model call */
  maxOutputTokens: number;
  /** Gemini 3.5+ thinking depth; "low" keeps latency and cost down for data look-ups */
  thinkingLevel: "minimal" | "low" | "medium" | "high";
  /** Model calls per user message (each tool round is one call) */
  maxRounds: number;
  /** Tool calls per user message, across rounds */
  maxToolCalls: number;
  /** Whole-turn timeout */
  turnTimeoutMs: number;
  /** One model call, including its stream */
  callTimeoutMs: number;
  /** Interactions are kept by Google for 1 day on the free tier and 55 days on paid. We keep less. */
  conversationTtlMs: number;
  maxConversationsPerOwner: number;
  maxTurnsPerConversation: number;
  maxMessageChars: number;
  /** Largest JSON a tool may return to the model */
  maxToolResultChars: number;
}

function modelOrNull(v: string | undefined): string | null {
  return v && MODEL_ID.test(v) ? v : null;
}

export function aiConfig(): AiConfig {
  const env = serverEnv();
  const tier = env.GEMINI_TIER;
  return {
    provider: "gemini",
    configured: Boolean(env.GEMINI_API_KEY),
    model: modelOrNull(env.GEMINI_MODEL) ?? DEFAULT_MODEL,
    fallbackModel: modelOrNull(env.GEMINI_FALLBACK_MODEL),
    tier,
    webResearch: tier === "paid" && env.AI_WEB_RESEARCH === "on",
    maxOutputTokens: 2048,
    thinkingLevel: "low",
    maxRounds: 6,
    maxToolCalls: 12,
    turnTimeoutMs: 120_000,
    callTimeoutMs: 60_000,
    conversationTtlMs: 20 * 60 * 60 * 1000,
    maxConversationsPerOwner: 20,
    maxTurnsPerConversation: 40,
    maxMessageChars: 2000,
    maxToolResultChars: 14_000,
  };
}
