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

let store: ConversationStore | null = null;
export function conversations(): ConversationStore {
  if (!store) {
    const c = aiConfig();
    store = new ConversationStore(c.conversationTtlMs, c.maxConversationsPerOwner);
  }
  return store;
}
