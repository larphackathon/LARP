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
/**
 * Used when the main model stalls, is overloaded (503 "high demand") or is out of quota. Checked 16 Dec
 * 2026 with this project's own key: gemini-3.8-flash stalled and returned 503 for minutes while
 * gemini-3.6-flash, 3.5-flash and 3.5-flash-lite each answered in about 1.5 s. A fallback that is
 * only configured by hand meant the assistant simply waited on the stalled model (decision 055).
 * Set GEMINI_FALLBACK_MODEL=off to switch the fallback off.
 */
export const DEFAULT_FALLBACK_MODEL = "gemini-3.6-flash";
const MODEL_ID = /^[a-z0-9][a-z0-9.\-]{2,63}$/;

/**
 * Voice (Gemini Live API), checked 14 Dec 2026 on ai.google.dev/gemini-api/docs/live-api:
 * - gemini-3.8-live is the current Live model (3.1 Flash Live is marked legacy). Native audio:
 *   16-bit PCM in at 16 kHz, 16-bit PCM out at 24 kHz, automatic voice activity detection and
 *   barge-in, output only as AUDIO (text comes from output transcription), 99 languages including
 *   Nepali ("ne"), switched automatically (no language code can be set).
 * - Browser sessions use single-use ephemeral tokens minted on the server (v1beta). A connection
 *   lasts about 10 minutes and an audio session 15 minutes; session resumption continues it.
 */
export const DEFAULT_LIVE_MODEL = "gemini-3.8-live";

export interface VoiceConfig {
  enabled: boolean;
  model: string;
  apiVersion: "v1beta" | "v1alpha";
  /** Prebuilt Gemini voice */
  voiceName: string;
  /** Token lifetime: the whole voice session must end before this */
  sessionMs: number;
  /** Window in which the browser must open the session with a new token */
  connectWindowMs: number;
  /** Voice session ends by itself after this long without the person speaking */
  idleMs: number;
  /** Largest tool result sent back to the Live model */
  maxToolResultChars: number;
}

export function voiceConfig(): VoiceConfig {
  const env = serverEnv();
  return {
    enabled: Boolean(env.GEMINI_API_KEY) && env.AI_VOICE === "on",
    model: modelOrNull(env.GEMINI_LIVE_MODEL) ?? DEFAULT_LIVE_MODEL,
    apiVersion: "v1beta",
    voiceName: "Kore",
    sessionMs: 14 * 60_000,
    connectWindowMs: 60_000,
    idleMs: 3 * 60_000,
    maxToolResultChars: 8_000,
  };
}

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
  /** One model call, including its stream (enforced by the provider's own timer, see docs/assistant.md) */
  callTimeoutMs: number;
  /** A model call with no stream event for this long counts as stalled and times out */
  idleTimeoutMs: number;
  /** Model call attempts per round, counting the first one (bounded retries for transient errors only) */
  maxAttempts: number;
  /** Longest provider-requested wait (Retry-After) the server will sit through before telling the person instead */
  maxRetryWaitS: number;
  /** Turns answered at once by one server instance; more get a quick "busy" reply instead of piling onto the key's quota */
  maxConcurrentTurns: number;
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

function fallbackOrNull(v: string | undefined): string | null {
  if (v && /^(off|none|false)$/i.test(v)) return null;
  return modelOrNull(v) ?? DEFAULT_FALLBACK_MODEL;
}

export function aiConfig(): AiConfig {
  const env = serverEnv();
  const tier = env.GEMINI_TIER;
  return {
    provider: "gemini",
    configured: Boolean(env.GEMINI_API_KEY),
    model: modelOrNull(env.GEMINI_MODEL) ?? DEFAULT_MODEL,
    fallbackModel: fallbackOrNull(env.GEMINI_FALLBACK_MODEL),
    tier,
    webResearch: tier === "paid" && env.AI_WEB_RESEARCH === "on",
    maxOutputTokens: 2048,
    thinkingLevel: "low",
    maxRounds: 6,
    maxToolCalls: 12,
    // Vercel Hobby with Fluid compute allows 300 s per function call (vercel.com/docs/functions/
    // configuring-functions/duration, checked 14 Dec 2026); a turn ends well inside that.
    turnTimeoutMs: 170_000,
    callTimeoutMs: 90_000,
    idleTimeoutMs: 35_000,
    maxAttempts: 3,
    maxRetryWaitS: 20,
    maxConcurrentTurns: 8,
    conversationTtlMs: 20 * 60 * 60 * 1000,
    maxConversationsPerOwner: 20,
    maxTurnsPerConversation: 40,
    maxMessageChars: 2000,
    maxToolResultChars: 14_000,
  };
}
