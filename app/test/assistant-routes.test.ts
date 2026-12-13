import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AssistantEvent } from "@/ai/messages";
import { AIError, type AIProvider, type ProviderEvent, type TurnRequest } from "@/ai/types";

/**
 * The assistant API routes and the Gemini stream parser, without a live call. The provider is
 * swapped for a scripted one; the parser is fed events in the shape the Interactions API streaming
 * guide documents (event_type: interaction.created, step.start, step.delta, step.stop,
 * interaction.completed, error).
 */

let ip = 0;
function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/assistant", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `10.2.0.${++ip % 250}`, ...headers },
    body: JSON.stringify(body),
  });
}

async function events(res: Response): Promise<AssistantEvent[]> {
  const text = await res.text();
  return text
    .split("\n\n")
    .filter((b) => b.startsWith("data: "))
    .map((b) => JSON.parse(b.slice(6)) as AssistantEvent);
}

function cookieOf(res: Response): string {
  return (res.headers.get("set-cookie") ?? "").split(";")[0];
}

const answer: AIProvider = {
  id: "scripted",
  capabilities: { tools: true, streaming: true, statefulConversations: true, webSearch: false },
  async *stream(req: TurnRequest): AsyncIterable<ProviderEvent> {
    yield { type: "text", text: req.previousInteractionId ? "Follow-up answer." : "First answer." };
    yield { type: "done", interactionId: `i-${Math.random().toString(36).slice(2)}`, status: "completed", usage: null };
  },
};

beforeEach(async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("blocked", { status: 503 })));
  const { ConversationStore } = await import("@/ai/conversations");
  ConversationStore.clearAll();
});
afterEach(async () => {
  const { setProviderForTests } = await import("@/ai");
  setProviderForTests(null);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("/api/assistant without a key", () => {
  it("says it is not configured and makes no call", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const { POST } = await import("@/app/api/assistant/route");
    const res = await POST(post({ message: "hello" }));
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe("not_configured");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("status never exposes the key", async () => {
    vi.stubEnv("GEMINI_API_KEY", "AIzaTEST-not-a-real-key-1234567890");
    const { GET } = await import("@/app/api/assistant/status/route");
    const res = await GET(new Request("http://localhost/api/assistant/status", { headers: { "x-forwarded-for": "10.9.9.9" } }));
    const text = await res.text();
    expect(text).not.toContain("AIzaTEST");
    const body = JSON.parse(text);
    expect(body.configured).toBe(true);
    expect(body.model).toBe("gemini-3.8-flash");
    expect(body.webResearch).toBe(false);
  });
});

describe("/api/assistant with a provider", () => {
  beforeEach(async () => {
    const { setProviderForTests } = await import("@/ai");
    setProviderForTests(answer);
  });

  it("validates input and refuses cross-site requests", async () => {
    const { POST } = await import("@/app/api/assistant/route");
    expect((await POST(post({ message: "" }))).status).toBe(400);
    expect((await POST(post({ message: "x".repeat(2001) }))).status).toBe(400);
    expect((await POST(post({ message: "hi", context: { type: "chart", title: "t", data: { s: "y".repeat(7000) } } }))).status).toBe(400);
    expect((await POST(post({ message: "hi", mode: "research" }))).status).toBe(400);
    expect((await POST(post({ message: "hi" }, { origin: "https://evil.example" }))).status).toBe(403);
  });

  it("streams a turn, continues it, and keeps conversations private to their browser", async () => {
    const { POST } = await import("@/app/api/assistant/route");
    const first = await POST(post({ message: "Explain the temperature trend in Nepal." }));
    expect(first.headers.get("content-type")).toContain("text/event-stream");
    const cookie = cookieOf(first);
    expect(cookie).toMatch(/^cip_assistant=/);
    expect(first.headers.get("set-cookie")).toContain("HttpOnly");
    const ev1 = await events(first);
    expect(ev1[0].type).toBe("conversation");
    const convId = ev1[0].type === "conversation" ? ev1[0].conversation.id : "";
    expect(ev1.at(-1)).toMatchObject({ type: "done", message: { text: "First answer.", status: "complete" } });

    const second = await POST(post({ conversationId: convId, message: "Compare it with Bangladesh." }, { cookie }));
    const ev2 = await events(second);
    expect(ev2.at(-1)).toMatchObject({ type: "done", message: { text: "Follow-up answer." } });

    const { GET } = await import("@/app/api/assistant/conversations/[id]/route");
    const ctx = { params: Promise.resolve({ id: convId }) };
    const mine = await GET(new Request(`http://localhost/api/assistant/conversations/${convId}`, { headers: { cookie, "x-forwarded-for": "10.3.0.1" } }), ctx);
    const detail = await mine.json();
    expect(detail.messages.map((m: { role: string }) => m.role)).toEqual(["user", "assistant", "user", "assistant"]);
    expect(JSON.stringify(detail)).not.toMatch(/"i-[a-z0-9]+"/);

    const other = await GET(new Request(`http://localhost/api/assistant/conversations/${convId}`, { headers: { cookie: "cip_assistant=" + "z".repeat(32), "x-forwarded-for": "10.3.0.2" } }), ctx);
    expect(other.status).toBe(404);
    const stolen = await POST(post({ conversationId: convId, message: "hi" }, { cookie: "cip_assistant=" + "z".repeat(32) }));
    expect(stolen.status).toBe(404);

    const regen = await POST(post({ conversationId: convId, regenerate: true }, { cookie }));
    expect((await events(regen)).at(-1)).toMatchObject({ type: "done", message: { text: "Follow-up answer." } });

    const { DELETE } = await import("@/app/api/assistant/conversations/[id]/route");
    const del = await DELETE(new Request(`http://localhost/api/assistant/conversations/${convId}`, { method: "DELETE", headers: { cookie, "x-forwarded-for": "10.3.0.3" } }), ctx);
    expect(del.status).toBe(200);
  });

  it("streams a provider failure as an error event", async () => {
    const { setProviderForTests } = await import("@/ai");
    setProviderForTests({
      ...answer,
      async *stream() {
        throw new AIError("auth", "Gemini refused the API key.");
      },
    });
    const { POST } = await import("@/app/api/assistant/route");
    const ev = await events(await POST(post({ message: "hi" })));
    expect(ev.at(-1)).toMatchObject({ type: "error", code: "auth", retryable: false });
  });
});

describe("Gemini stream parser", () => {
  async function run(script: unknown[] | (() => never)) {
    vi.stubEnv("GEMINI_API_KEY", "test");
    const { GeminiProvider } = await import("@/ai/gemini/provider");
    const p = new GeminiProvider("test");
    const create = vi.fn(async () => {
      if (typeof script === "function") script();
      return (async function* () {
        for (const e of script as unknown[]) yield e;
      })();
    });
    (p as unknown as { client: { interactions: { create: typeof create } } }).client = { interactions: { create } };
    const out: ProviderEvent[] = [];
    const req: TurnRequest = { model: "m", system: "s", input: { kind: "text", text: "q" }, previousInteractionId: "prev", tools: [{ name: "t", description: "d", parameters: { type: "object" } }], webSearch: false, maxOutputTokens: 10, thinkingLevel: "low", signal: new AbortController().signal, timeoutMs: 1000 };
    try {
      for await (const e of p.stream(req)) out.push(e);
    } catch (e) {
      return { out, error: e as AIError, create };
    }
    return { out, error: null, create };
  }

  it("maps text, streamed function-call arguments and completion; drops thoughts", async () => {
    const { out, error, create } = await run([
      { event_type: "interaction.created", interaction: { id: "int-1", status: "in_progress" } },
      { event_type: "step.start", index: 0, step: { type: "thought" } },
      { event_type: "step.delta", index: 0, delta: { type: "thought_summary", content: { text: "secret" } } },
      { event_type: "step.stop", index: 0 },
      { event_type: "step.start", index: 1, step: { type: "model_output" } },
      { event_type: "step.delta", index: 1, delta: { type: "text", text: "Let me check." } },
      { event_type: "step.stop", index: 1 },
      { event_type: "step.start", index: 2, step: { type: "function_call", id: "call-1", name: "list_indicators", arguments: {} } },
      { event_type: "step.delta", index: 2, delta: { type: "arguments_delta", arguments: '{"onlyOper' } },
      { event_type: "step.delta", index: 2, delta: { type: "arguments_delta", arguments: 'ational":true}' } },
      { event_type: "step.stop", index: 2 },
      { event_type: "interaction.completed", interaction: { id: "int-1", status: "requires_action", usage: { total_input_tokens: 50, total_output_tokens: 7 } } },
    ]);
    expect(error).toBeNull();
    expect(out).toEqual([
      { type: "interaction", id: "int-1" },
      { type: "text", text: "Let me check." },
      { type: "tool_call", call: { id: "call-1", name: "list_indicators", arguments: { onlyOperational: true } } },
      { type: "done", interactionId: "int-1", status: "requires_action", usage: { inputTokens: 50, outputTokens: 7, thoughtTokens: null, cachedTokens: null } },
    ]);
    const params = (create.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    expect(params).toMatchObject({ model: "m", previous_interaction_id: "prev", stream: true, store: true, system_instruction: "s" });
    expect(params.tools).toEqual([{ type: "function", name: "t", description: "d", parameters: { type: "object" } }]);
  });

  it("turns stream errors and early ends into AIErrors", async () => {
    const e1 = await run([{ event_type: "error", error: { code: "gateway_timeout", message: "Deadline expired" } }]);
    expect(e1.error?.code).toBe("timeout");
    const e2 = await run([{ event_type: "interaction.created", interaction: { id: "x" } }, { event_type: "step.delta", index: 0, delta: { type: "text", text: "half" } }]);
    expect(e2.error?.code).toBe("bad_response");
    const e3 = await run(() => {
      throw Object.assign(new Error("Too Many Requests"), { status: 429 });
    });
    expect(e3.error?.code).toBe("rate_limited");
    // Shape of the real response to an invalid key (checked against the live API with a fake key)
    const e4 = await run(() => {
      throw Object.assign(new Error("API error occurred"), { name: "BadRequestError", status: 400, body: '{"error":{"code":400,"message":"API key not valid. Please pass a valid API key.","status":"INVALID_ARGUMENT","details":[{"reason":"API_KEY_INVALID"}]}}' });
    });
    expect(e4.error?.code).toBe("auth");
  });

  it("keeps only http(s) citation links", async () => {
    const { webRefs } = await import("@/ai/gemini/provider");
    expect(webRefs([{ type: "url_citation", url: "javascript:alert(1)" }, { type: "url_citation", url: "https://example.org/a", title: "A" }])).toEqual([{ url: "https://example.org/a", title: "A" }]);
  });
});
