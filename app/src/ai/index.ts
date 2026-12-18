import "server-only";
import { aiConfig } from "@/config/ai";
import { serverEnv } from "@/server/env";
import { ConversationStore } from "./conversations";
import { GeminiProvider } from "./gemini/provider";
import type { AIProvider } from "./types";

let override: AIProvider | null = null;
let gemini: { key: string; provider: GeminiProvider } | null = null;

/** The configured provider, or null when no API key is set (the page then shows setup steps). */
export function getProvider(): AIProvider | null {
  if (override) return override;
  const key = serverEnv().GEMINI_API_KEY;
  if (!key) return null;
  if (!gemini || gemini.key !== key) gemini = { key, provider: new GeminiProvider(key) };
  return gemini.provider;
}

/** Tests only: replace the provider with a scripted one. Never used by the app. */
export function setProviderForTests(p: AIProvider | null) {
  override = p;
}

/** Mints a single-use Gemini Live token. Replaceable in tests so no live call is made. */
export type LiveTokenMinter = (apiKey: string, apiVersion: string, config: Record<string, unknown>) => Promise<{ name?: string }>;
let minter: LiveTokenMinter | null = null;
export function setLiveTokenMinterForTests(m: LiveTokenMinter | null) {
  minter = m;
}
export function liveTokenMinter(): LiveTokenMinter {
  if (minter) return minter;
  return async (apiKey, apiVersion, config) => {
    const { GoogleGenAI } = await import("@google/genai");
    const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion } });
    return ai.authTokens.create({ config: { ...config, httpOptions: { apiVersion } } as never });
  };
}

let store: ConversationStore | null = null;
export function conversations(): ConversationStore {
  if (!store) {
    const c = aiConfig();
    store = new ConversationStore(c.conversationTtlMs, c.maxConversationsPerOwner);
  }
  return store;
}
