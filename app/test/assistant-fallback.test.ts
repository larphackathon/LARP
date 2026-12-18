import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConversationStore, ownerHash } from "@/ai/conversations";
import type { AssistantEvent, ChatMessage } from "@/ai/messages";
import { isStrained, resetStrain, runTurn } from "@/ai/orchestrator";
import { AIError, type AIProvider, type ProviderEvent, type TurnRequest } from "@/ai/types";
import { DEFAULT_FALLBACK_MODEL, aiConfig } from "@/config/ai";
import { resetServerEnv } from "@/server/env";

/**
 * Model fallback (16 Dec 2026). Root cause of the "Gemini does not work" reports: the key was valid,
 * but gemini-3.8-flash stalled or answered 503 "high demand" while other models answered in about
 * 1.5 s, and no fallback model was set by default. These tests pin the repaired behaviour.
 */

class Scripted implements AIProvider {
  id = "scripted";
  capabilities = { tools: true, streaming: true, statefulConversations: true, webSearch: false };
  requests: TurnRequest[] = [];
  constructor(private script: ((req: TurnRequest) => ProviderEvent[] | AIError)[]) {}
  async *stream(req: TurnRequest): AsyncIterable<ProviderEvent> {
    this.requests.push(req);
    const out = this.script.shift()?.(req);
    if (!out) throw new AIError("bad_response", "script ended", true);
    if (out instanceof AIError) throw out;
    yield* out;
  }
}

const config = {
  provider: "gemini" as const, configured: true, model: "main-model", fallbackModel: "backup-model", tier: "free" as const,
  webResearch: false, maxOutputTokens: 1000, thinkingLevel: "low" as const, maxRounds: 4, maxToolCalls: 6,
  turnTimeoutMs: 30_000, callTimeoutMs: 30_000, idleTimeoutMs: 30_000, maxAttempts: 3, maxRetryWaitS: 20,
  maxConcurrentTurns: 8, conversationTtlMs: 3_600_000, maxConversationsPerOwner: 5, maxTurnsPerConversation: 10,
  maxMessageChars: 2000, maxToolResultChars: 14_000,
};
const ok = (): ProviderEvent[] => [{ type: "text", text: "Answer." }, { type: "done", interactionId: "n1", status: "completed", usage: null }];
const stalled = () => new AIError("timeout", "slow", true, 0);
const overloaded = () => new AIError("unavailable", "down", true, 0);

function turn(p: AIProvider) {
  const store = new ConversationStore(3_600_000, 5);
  const conv = store.create(ownerHash("c".repeat(32)), "q");
  const assistant: ChatMessage = { id: "a", role: "assistant", text: "", createdAt: "", status: "streaming" };
  const events: AssistantEvent[] = [];
  const run = runTurn({ provider: p, config, conversation: conv, input: { text: "hi", mode: "data" }, assistant, emit: (e) => events.push(e), signal: new AbortController().signal });
  return { run, conv, events };
}

beforeEach(() => {
  resetStrain();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("fallback model", () => {
  it("a stalled main model hands over to the fallback after two attempts, not three", async () => {
    const p = new Scripted([stalled, stalled, ok]);
    const { run, conv, events } = turn(p);
    const msg = await run;
    expect(msg.status).toBe("complete");
    expect(p.requests.map((r) => r.model)).toEqual(["main-model", "main-model", "backup-model"]);
    expect(msg.model).toBe("backup-model");
    expect(conv.model).toBe("backup-model");
    expect(events.some((e) => e.type === "status" && e.text.includes("backup-model"))).toBe(true);
  });

  it("an overloaded (503) main model also falls back", async () => {
    const p = new Scripted([overloaded, overloaded, ok]);
    expect((await turn(p).run).model).toBe("backup-model");
  });

  it("the next new conversation skips the strained main model for two minutes", async () => {
    await turn(new Scripted([stalled, stalled, ok])).run;
    expect(isStrained("main-model")).toBe(true);
    const p2 = new Scripted([ok]);
    const msg = await turn(p2).run;
    expect(p2.requests.map((r) => r.model)).toEqual(["backup-model"]);
    expect(msg.status).toBe("complete");
    expect(isStrained("main-model", Date.now() + 3 * 60_000)).toBe(false);
  });

  it("shows the real error when the fallback fails too, and does not loop", async () => {
    const p = new Scripted([stalled, stalled, stalled, stalled, stalled]);
    const msg = await turn(p).run;
    expect(msg.status).toBe("error");
    expect(msg.error?.code).toBe("timeout");
    expect(p.requests.length).toBeLessThanOrEqual(5);
  });

  it("an auth failure never switches model", async () => {
    const p = new Scripted([() => new AIError("auth", "bad key", false), ok]);
    const msg = await turn(p).run;
    expect(msg.error?.code).toBe("auth");
    expect(p.requests).toHaveLength(1);
  });
});

describe("fallback configuration", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetServerEnv();
  });
  it("defaults to a verified fallback and can be switched off or overridden", () => {
    vi.stubEnv("GEMINI_FALLBACK_MODEL", "");
    resetServerEnv();
    expect(aiConfig().fallbackModel).toBe(DEFAULT_FALLBACK_MODEL);
    vi.stubEnv("GEMINI_FALLBACK_MODEL", "off");
    resetServerEnv();
    expect(aiConfig().fallbackModel).toBeNull();
    vi.stubEnv("GEMINI_FALLBACK_MODEL", "gemini-3.5-flash-lite");
    resetServerEnv();
    expect(aiConfig().fallbackModel).toBe("gemini-3.5-flash-lite");
  });
});
