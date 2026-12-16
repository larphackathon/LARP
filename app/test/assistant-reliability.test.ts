import http from "node:http";
import type { AddressInfo } from "node:net";
import { GoogleGenAI } from "@google/genai";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { historyFor, readEvents, requestErrorMessage, SingleFlight } from "@/ai/client";
import { ConversationStore, ownerHash } from "@/ai/conversations";
import { GeminiProvider } from "@/ai/gemini/provider";
import type { AssistantEvent, ChatMessage } from "@/ai/messages";
import { formatWait, runTurn, TURN_TIMEOUT } from "@/ai/orchestrator";
import { AIError, type AIProvider, type ProviderEvent, type TurnRequest } from "@/ai/types";

/**
 * Gemini failure handling (Prompt 1, Gemini reliability). Three layers:
 * 1. The real @google/genai SDK against a local fake Gemini server (no live API, no key), so error
 *    shapes, timeouts and aborts are the SDK's own, not hand-made objects.
 * 2. The turn loop with a scripted provider: which errors are retried, and how often.
 * 3. The /api/assistant route and the browser stream helpers: recovery, terminal events, duplicates.
 */

// ---------------------------------------------------------------- fake Gemini server

type Handler = (req: http.IncomingMessage, res: http.ServerResponse) => void;
let handler: Handler = (_q, r) => r.end();
let hits = 0;
let server: http.Server;
let base = "";
const sockets = new Set<import("node:net").Socket>();

beforeAll(async () => {
  server = http.createServer((req, res) => {
    hits++;
    req.resume();
    req.on("end", () => handler(req, res));
  });
  server.on("connection", (s) => {
    sockets.add(s);
    s.on("close", () => sockets.delete(s));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  for (const s of sockets) s.destroy();
  await new Promise<void>((r) => server.close(() => r()));
});

const sse = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;
const jsonError = (status: number, body: unknown, headers: Record<string, string> = {}): Handler => (_q, res) => {
  res.writeHead(status, { "content-type": "application/json", ...headers });
  res.end(JSON.stringify(body));
};

function provider(): GeminiProvider {
  const p = new GeminiProvider("test-key-not-real");
  (p as unknown as { client: GoogleGenAI }).client = new GoogleGenAI({ apiKey: "test-key-not-real", httpOptions: { baseUrl: base } });
  return p;
}

function request(over: Partial<TurnRequest> = {}): TurnRequest {
  return { model: "gemini-test", system: "s", input: { kind: "text", text: "q" }, previousInteractionId: null, tools: [], webSearch: false, maxOutputTokens: 10, thinkingLevel: "low", signal: new AbortController().signal, timeoutMs: 5_000, idleTimeoutMs: 2_000, ...over };
}

async function drain(p: AIProvider, req: TurnRequest) {
  const out: ProviderEvent[] = [];
  const t0 = Date.now();
  try {
    for await (const e of p.stream(req)) out.push(e);
    return { out, error: null as AIError | null, ms: Date.now() - t0 };
  } catch (e) {
    return { out, error: e as AIError, ms: Date.now() - t0 };
  }
}

beforeEach(() => {
  hits = 0;
});

describe("Gemini provider with the real SDK (fake server)", () => {
  it("1. streams a normal answer", async () => {
    handler = (_q, res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(sse({ event_type: "interaction.created", interaction: { id: "i1" } }));
      res.write(sse({ event_type: "step.delta", index: 0, delta: { type: "text", text: "Namaste." } }));
      res.end(sse({ event_type: "interaction.completed", interaction: { id: "i1", status: "completed" } }));
    };
    const r = await drain(provider(), request());
    expect(r.error).toBeNull();
    expect(r.out.map((e) => e.type)).toEqual(["interaction", "text", "done"]);
    expect(hits).toBe(1);
  });

  it("2. a dropped connection is a retryable 'unavailable', made once (no SDK retry layer)", async () => {
    handler = (_q, res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(sse({ event_type: "interaction.created", interaction: { id: "i1" } }));
      res.write(sse({ event_type: "step.delta", index: 0, delta: { type: "text", text: "Half" } }));
      setTimeout(() => res.destroy(), 20);
    };
    const r = await drain(provider(), request());
    expect(r.error).toMatchObject({ code: "unavailable", retryable: true });
    expect(r.out.some((e) => e.type === "text")).toBe(true);
    expect(hits).toBe(1);
  });

  it("3. a per-minute 429 is retryable and carries Retry-After", async () => {
    handler = jsonError(429, { error: { code: 429, message: "Resource has been exhausted (e.g. check quota).", status: "RESOURCE_EXHAUSTED" } }, { "retry-after": "7" });
    const r = await drain(provider(), request());
    expect(r.error).toMatchObject({ code: "rate_limited", retryable: true, retryAfterS: 7, httpStatus: 429 });
    expect(hits).toBe(1);
  });

  it("3b. a daily-quota 429 is not retryable, and RetryInfo in the body is read", async () => {
    handler = jsonError(429, {
      error: {
        code: 429,
        message: "You exceeded your current quota. Quota exceeded for metric: generativelanguage.googleapis.com/generate_requests_per_model_per_day",
        status: "RESOURCE_EXHAUSTED",
        details: [{ "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "42s" }],
      },
    });
    const r = await drain(provider(), request());
    expect(r.error).toMatchObject({ code: "quota_exhausted", retryable: false, retryAfterS: 42 });
  });

  it("4. a 503 or 500 is a retryable 'unavailable'", async () => {
    handler = jsonError(503, { error: { code: 503, message: "The model is overloaded.", status: "UNAVAILABLE" } });
    expect((await drain(provider(), request())).error).toMatchObject({ code: "unavailable", retryable: true, httpStatus: 503 });
    handler = jsonError(500, { error: { code: 500, message: "Internal error", status: "INTERNAL" } });
    expect((await drain(provider(), request())).error).toMatchObject({ code: "unavailable", retryable: true });
  });

  it("5. authentication and billing failures are permanent", async () => {
    handler = jsonError(400, { error: { code: 400, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT" } });
    expect((await drain(provider(), request())).error).toMatchObject({ code: "auth", retryable: false });
    handler = jsonError(403, { error: { code: 403, message: "Permission denied", status: "PERMISSION_DENIED" } });
    expect((await drain(provider(), request())).error).toMatchObject({ code: "auth", retryable: false });
    handler = jsonError(402, { error: { code: 402, message: "Prepay credits depleted", status: "PAYMENT_REQUIRED" } });
    expect((await drain(provider(), request())).error).toMatchObject({ code: "billing", retryable: false });
  });

  it("6. invalid requests and unknown models are permanent", async () => {
    handler = jsonError(400, { error: { code: 400, message: "Invalid value at generation_config.max_output_tokens", status: "INVALID_ARGUMENT" } });
    expect((await drain(provider(), request())).error).toMatchObject({ code: "invalid_request", retryable: false });
    handler = jsonError(404, { error: { code: 404, message: "models/gemini-test is not found", status: "NOT_FOUND" } });
    const r = await drain(provider(), request());
    expect(r.error).toMatchObject({ code: "invalid_request", retryable: false });
    expect(r.error!.message).toContain("GEMINI_MODEL");
  });

  it("7. a call that never answers times out on its own timer, even though a cancel signal is passed", async () => {
    handler = () => {
      /* never respond */
    };
    const r = await drain(provider(), request({ timeoutMs: 5_000, idleTimeoutMs: 300 }));
    expect(r.error).toMatchObject({ code: "timeout", retryable: true });
    expect(r.ms).toBeLessThan(2_000);
  });

  it("7b. a stream that stalls after some text times out instead of hanging", async () => {
    handler = (_q, res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(sse({ event_type: "interaction.created", interaction: { id: "i1" } }));
      res.write(sse({ event_type: "step.delta", index: 0, delta: { type: "text", text: "Partial" } }));
    };
    const r = await drain(provider(), request({ idleTimeoutMs: 300 }));
    expect(r.error).toMatchObject({ code: "timeout" });
    expect(r.ms).toBeLessThan(2_000);
  });

  it("8. cancelling stops the call quickly and reports 'cancelled'", async () => {
    handler = () => {
      /* never respond */
    };
    const ctl = new AbortController();
    setTimeout(() => ctl.abort(), 100);
    const r = await drain(provider(), request({ signal: ctl.signal }));
    expect(r.error).toMatchObject({ code: "cancelled" });
    expect(r.ms).toBeLessThan(1_500);
  });

  it("9. a stream that ends early, an error event and broken tool JSON are clean errors", async () => {
    handler = (_q, res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(sse({ event_type: "interaction.created", interaction: { id: "i1" } }));
    };
    expect((await drain(provider(), request())).error).toMatchObject({ code: "bad_response", retryable: true });
    handler = (_q, res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(sse({ event_type: "error", error: { code: "resource_exhausted", message: "quota" } }));
    };
    expect((await drain(provider(), request())).error).toMatchObject({ code: "rate_limited" });
    handler = (_q, res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(sse({ event_type: "step.start", index: 0, step: { type: "function_call", id: "c1", name: "t" } }));
      res.write(sse({ event_type: "step.delta", index: 0, delta: { type: "arguments_delta", arguments: "{not json" } }));
      res.end(sse({ event_type: "step.stop", index: 0 }));
    };
    expect((await drain(provider(), request())).error).toMatchObject({ code: "bad_response" });
  });

  it("9b. intermediate requires_continuation completions do not end the answer early", async () => {
    const { GeminiProvider: P } = await import("@/ai/gemini/provider");
    const p = new P("k");
    const events = [
      { event_type: "interaction.created", interaction: { id: "h1" } },
      { event_type: "step.delta", index: 0, delta: { type: "text", text: "Part one. " } },
      { event_type: "interaction.completed", interaction: { id: "h1", status: "requires_continuation" } },
      { event_type: "interaction.created", interaction: { id: "h2" } },
      { event_type: "step.delta", index: 0, delta: { type: "text", text: "Part two." } },
      { event_type: "interaction.completed", interaction: { id: "h2", status: "completed" } },
    ];
    (p as unknown as { client: unknown }).client = {
      interactions: {
        create: async () =>
          (async function* () {
            for (const e of events) yield e;
          })(),
      },
    };
    const r = await drain(p, request());
    const done = r.out.filter((e) => e.type === "done");
    expect(done).toEqual([{ type: "done", interactionId: "h2", status: "completed", usage: null }]);
    expect(r.out.filter((e) => e.type === "text").map((e) => (e as { text: string }).text).join("")).toBe("Part one. Part two.");
  });
});

// ---------------------------------------------------------------- turn loop

class Scripted implements AIProvider {
  id = "scripted";
  capabilities = { tools: true, streaming: true, statefulConversations: true, webSearch: false };
  requests: TurnRequest[] = [];
  constructor(private script: ((req: TurnRequest) => ProviderEvent[] | AIError | Promise<ProviderEvent[] | AIError>)[]) {}
  async *stream(req: TurnRequest): AsyncIterable<ProviderEvent> {
    this.requests.push(req);
    const step = this.script.shift();
    if (!step) throw new AIError("bad_response", "script ended", true);
    const out = await step(req);
    if (out instanceof AIError) throw out;
    for (const ev of out) {
      if (req.signal.aborted) throw new AIError("cancelled", "Stopped.");
      yield ev;
    }
  }
}

const config = {
  provider: "gemini" as const,
  configured: true,
  model: "test-model",
  fallbackModel: null,
  tier: "free" as const,
  webResearch: false,
  maxOutputTokens: 1000,
  thinkingLevel: "low" as const,
  maxRounds: 4,
  maxToolCalls: 6,
  turnTimeoutMs: 30_000,
  callTimeoutMs: 30_000,
  idleTimeoutMs: 30_000,
  maxAttempts: 3,
  maxRetryWaitS: 20,
  maxConcurrentTurns: 8,
  conversationTtlMs: 3_600_000,
  maxConversationsPerOwner: 5,
  maxTurnsPerConversation: 10,
  maxMessageChars: 2000,
  maxToolResultChars: 14_000,
};

function turn(p: AIProvider, signal = new AbortController().signal, interactionId: string | null = null) {
  const store = new ConversationStore(3_600_000, 5);
  const conv = store.create(ownerHash("b".repeat(32)), "q");
  conv.interactionId = interactionId;
  const assistant: ChatMessage = { id: "a1", role: "assistant", text: "", createdAt: "", status: "streaming" };
  const events: AssistantEvent[] = [];
  const run = runTurn({ provider: p, config, conversation: conv, input: { text: "hi", mode: "data" }, assistant, emit: (e) => events.push(e), signal });
  return { run, conv, events };
}

const ok = (): ProviderEvent[] => [
  { type: "text", text: "Answer." },
  { type: "done", interactionId: "n1", status: "completed", usage: null },
];

describe("turn loop retry policy", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it("retries a temporary 5xx then answers", async () => {
    const p = new Scripted([() => new AIError("unavailable", "down", true, 0), ok]);
    const { run } = turn(p);
    expect((await run).status).toBe("complete");
    expect(p.requests).toHaveLength(2);
  });

  it("retries a timeout then answers, and bounds retries for a provider that stays down", async () => {
    const p1 = new Scripted([() => new AIError("timeout", "slow", true, 0), ok]);
    expect((await turn(p1).run).status).toBe("complete");
    const down = () => new AIError("rate_limited", "limit", true, 0);
    const p2 = new Scripted([down, down, down, down, down]);
    const msg = await turn(p2).run;
    expect(msg.error).toMatchObject({ code: "rate_limited", retryable: true });
    expect(p2.requests).toHaveLength(config.maxAttempts);
  });

  it.each([
    ["auth", false],
    ["quota_exhausted", false],
    ["billing", false],
    ["invalid_request", false],
    ["unknown", true],
  ] as const)("does not retry %s", async (code, retryable) => {
    const p = new Scripted([() => new AIError(code, `fail ${code}`, retryable), ok]);
    const msg = await turn(p).run;
    expect(msg.status).toBe("error");
    expect(msg.error?.code).toBe(code);
    expect(p.requests).toHaveLength(1);
  });

  it("does not sit through a long Retry-After; it says how long instead", async () => {
    const p = new Scripted([() => new AIError("rate_limited", "Sachet is temporarily busy.", true, 55), ok]);
    const t0 = Date.now();
    const msg = await turn(p).run;
    expect(Date.now() - t0).toBeLessThan(1_000);
    expect(msg.error?.message).toContain("55 s");
    expect(p.requests).toHaveLength(1);
  });

  it("calls a wait of hours a used-up allowance, not a per-minute limit", async () => {
    // Seen on a laptop on 15 Dec 2026: a 429 whose Retry-After was 20437 s (the free tier's daily reset).
    const p = new Scripted([() => new AIError("rate_limited", "Sachet is temporarily busy: per-minute limit.", true, 20_437), ok]);
    const msg = await turn(p).run;
    expect(msg.error).toMatchObject({ code: "quota_exhausted", retryable: false });
    expect(msg.error?.message).toContain("5.7 hours");
    expect(msg.error?.message).toContain("midnight Pacific");
    expect(msg.error?.message).not.toContain("minute");
    expect(p.requests).toHaveLength(1);
  });

  it("formats waits in words", () => {
    expect(formatWait(55)).toBe("55 s");
    expect(formatWait(600)).toBe("10 minutes");
    expect(formatWait(20_437)).toBe("5.7 hours");
  });

  it("never retries after text reached the person (no duplicated answer)", async () => {
    const failing = new Scripted([ok]);
    failing.stream = async function* (this: Scripted, req: TurnRequest) {
      this.requests.push(req);
      yield { type: "text", text: "Half" } as ProviderEvent;
      throw new AIError("unavailable", "dropped", true);
    };
    const msg = await turn(failing).run;
    expect(msg.status).toBe("error");
    expect(msg.text).toBe("Half");
    expect(failing.requests).toHaveLength(1);
  });

  it("reports a whole-turn timeout as a timeout, not as 'Stopped'", async () => {
    const ctl = new AbortController();
    const p = new Scripted([
      () => {
        ctl.abort(TURN_TIMEOUT);
        return ok();
      },
    ]);
    const msg = await turn(p, ctl.signal).run;
    expect(msg.status).toBe("error");
    expect(msg.error?.code).toBe("timeout");
  });

  it("treats an empty completed answer as a retryable error and does not keep its state", async () => {
    const p = new Scripted([() => [{ type: "done", interactionId: "empty", status: "completed", usage: null }]]);
    const t = turn(p, new AbortController().signal, "i0");
    const msg = await t.run;
    expect(msg.error).toMatchObject({ code: "empty", retryable: true });
    expect(t.conv.interactionId).toBe("i0");
  });
});

// ---------------------------------------------------------------- route

let ip = 0;
function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/assistant", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `10.9.${++ip % 250}.1`, ...headers },
    body: JSON.stringify(body),
  });
}
async function events(res: Response): Promise<AssistantEvent[]> {
  const out: AssistantEvent[] = [];
  await readEvents(res, (e) => out.push(e));
  return out;
}

describe("/api/assistant reliability", () => {
  beforeEach(async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.stubEnv("GEMINI_API_KEY", "test");
    const { ConversationStore: S } = await import("@/ai/conversations");
    S.clearAll();
  });
  afterEach(async () => {
    const { setProviderForTests } = await import("@/ai");
    setProviderForTests(null);
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("continues a conversation this server lost, from the browser's recap", async () => {
    const seen: TurnRequest[] = [];
    const { setProviderForTests } = await import("@/ai");
    setProviderForTests({
      id: "s",
      capabilities: { tools: true, streaming: true, statefulConversations: true, webSearch: false },
      async *stream(req) {
        seen.push(req);
        yield { type: "text", text: "Continuing." };
        yield { type: "done", interactionId: "z1", status: "completed", usage: null };
      },
    });
    const { POST } = await import("@/app/api/assistant/route");
    const lostId = "00000000-0000-4000-8000-000000000000";
    const none = await POST(post({ conversationId: lostId, message: "and tomorrow?" }));
    expect(none.status).toBe(404);
    const res = await POST(post({ conversationId: lostId, message: "and tomorrow?", history: [{ role: "user", text: "Rain in Chitwan today?" }, { role: "assistant", text: "Light rain is forecast." }] }));
    expect(res.status).toBe(200);
    const ev = await events(res);
    expect(ev[0]).toMatchObject({ type: "conversation" });
    expect((ev[0] as { conversation: { id: string } }).conversation.id).not.toBe(lostId);
    expect(ev.some((e) => e.type === "status" && e.text.includes("recap"))).toBe(true);
    expect(ev.at(-1)).toMatchObject({ type: "done" });
    const sent = seen[0].input.kind === "text" ? seen[0].input.text : "";
    expect(sent).toContain("Rain in Chitwan today?");
    expect(sent.endsWith("and tomorrow?")).toBe(true);
  });

  it("regenerates on a lost conversation by re-asking the last question from the recap", async () => {
    const seen: TurnRequest[] = [];
    const { setProviderForTests } = await import("@/ai");
    setProviderForTests({
      id: "s",
      capabilities: { tools: true, streaming: true, statefulConversations: true, webSearch: false },
      async *stream(req) {
        seen.push(req);
        yield { type: "text", text: "Again." };
        yield { type: "done", interactionId: "z2", status: "completed", usage: null };
      },
    });
    const { POST } = await import("@/app/api/assistant/route");
    const res = await POST(post({ conversationId: "00000000-0000-4000-8000-000000000001", regenerate: true, history: [{ role: "user", text: "First?" }, { role: "assistant", text: "One." }, { role: "user", text: "Second?" }] }));
    const ev = await events(res);
    expect(ev.at(-1)).toMatchObject({ type: "done" });
    const sent = seen[0].input.kind === "text" ? seen[0].input.text : "";
    expect(sent.endsWith("Second?")).toBe(true);
    expect(sent).toContain("First?");
  });

  it("11. answers concurrent questions independently and refuses a duplicate on a busy conversation", async () => {
    const { setProviderForTests } = await import("@/ai");
    setProviderForTests({
      id: "s",
      capabilities: { tools: true, streaming: true, statefulConversations: true, webSearch: false },
      async *stream(req) {
        await new Promise((r) => setTimeout(r, 150));
        const q = req.input.kind === "text" ? req.input.text : "";
        yield { type: "text", text: `Answer to ${q}` };
        yield { type: "done", interactionId: `i-${q}`, status: "completed", usage: null };
      },
    });
    const { POST } = await import("@/app/api/assistant/route");
    const results = await Promise.all(["a", "b", "c", "d"].map(async (q) => events(await POST(post({ message: q })))));
    for (const [i, q] of ["a", "b", "c", "d"].entries()) {
      expect(results[i].at(-1)).toMatchObject({ type: "done", message: { text: `Answer to ${q}`, status: "complete" } });
    }
    // A second question on the same conversation while the first is still answering
    const cookie = "cip_assistant=" + "c".repeat(32);
    const first = await POST(post({ message: "slow" }, { cookie }));
    const reader = first.body!.getReader();
    const { value } = await reader.read();
    const convId = JSON.parse(new TextDecoder().decode(value).slice(6).split("\n\n")[0]).conversation.id;
    const dup = await POST(post({ conversationId: convId, message: "again" }, { cookie }));
    expect(dup.status).toBe(409);
    while (!(await reader.read()).done) {
      /* drain */
    }
  });

  it("caps concurrent turns per server instance with a quick 503", async () => {
    const { setProviderForTests } = await import("@/ai");
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    setProviderForTests({
      id: "s",
      capabilities: { tools: true, streaming: true, statefulConversations: true, webSearch: false },
      async *stream() {
        await gate;
        yield { type: "text", text: "ok" };
        yield { type: "done", interactionId: "x", status: "completed", usage: null };
      },
    });
    const { POST } = await import("@/app/api/assistant/route");
    const open = await Promise.all(Array.from({ length: 8 }, (_, i) => POST(post({ message: `q${i}` }))));
    const extra = await POST(post({ message: "one too many" }));
    expect(extra.status).toBe(503);
    expect(extra.headers.get("retry-after")).toBe("5");
    release();
    await Promise.all(open.map((r) => events(r)));
    const after = await POST(post({ message: "now" }));
    expect(after.status).toBe(200);
    await events(after);
  });

  it("always ends the stream with a final event, with a request id header and no internals", async () => {
    const { setProviderForTests } = await import("@/ai");
    setProviderForTests({
      id: "s",
      capabilities: { tools: true, streaming: true, statefulConversations: true, webSearch: false },
      async *stream() {
        throw new AIError("quota_exhausted", "The AI service has used up its Gemini allowance for today.", false);
      },
    });
    const { POST } = await import("@/app/api/assistant/route");
    const res = await POST(post({ message: "hi" }));
    expect(res.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
    const raw = await res.clone().text();
    expect(raw).not.toMatch(/stack|test-key|GEMINI_API_KEY=/i);
    const ev = await events(res);
    expect(ev.at(-1)).toMatchObject({ type: "error", code: "quota_exhausted", retryable: false });
  });
});

// ---------------------------------------------------------------- browser helpers

function streamOf(chunks: string[]): Response {
  const enc = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(c) {
        for (const ch of chunks) c.enqueue(enc.encode(ch));
        c.close();
      },
    }),
  );
}

describe("browser stream helpers (frontend recovery)", () => {
  it("10/12. tells a finished stream from an interrupted one, across split chunks, CRLF and keep-alives", async () => {
    const got: AssistantEvent[] = [];
    const done = await readEvents(streamOf([": keep-alive\n\n", 'data: {"type":"text","de', 'lta":"Hi"}\r\n\r\n', 'data: {"type":"done","message":{"id":"m","role":"assistant","text":"Hi","createdAt":""}}\n\n']), (e) => got.push(e));
    expect(done.terminal).toBe(true);
    expect(got.map((e) => e.type)).toEqual(["text", "done"]);
    const cut = await readEvents(streamOf(['data: {"type":"text","delta":"Hal'], ), () => {});
    expect(cut.terminal).toBe(false);
    const garbage = await readEvents(streamOf(["data: not json\n\n", 'data: {"type":"error","code":"x","message":"m","retryable":true}']), () => {});
    expect(garbage.terminal).toBe(true);
  });

  it("maps refused requests to plain messages without internals", () => {
    expect(requestErrorMessage(429, null)).toMatchObject({ retryable: true, message: expect.stringContaining("busy") });
    expect(requestErrorMessage(503, { error: { code: "not_configured", message: "The assistant is not connected" } })).toMatchObject({ retryable: false });
    expect(requestErrorMessage(500, { error: { message: "TypeError at foo.ts:12" } }).message).toBe("Your request could not be completed. Please try again.");
    expect(requestErrorMessage(413, null).retryable).toBe(false);
  });

  it("13. lets only one request through at a time", () => {
    const f = new SingleFlight();
    expect(f.begin()).toBe(true);
    expect(f.begin()).toBe(false);
    expect(f.busy).toBe(true);
    f.end();
    expect(f.begin()).toBe(true);
  });

  it("14. sends only finished messages as the recap", () => {
    const ms: ChatMessage[] = [
      { id: "1", role: "user", text: "Q1", createdAt: "" },
      { id: "2", role: "assistant", text: "A1", createdAt: "", status: "complete" },
      { id: "3", role: "user", text: "Q2", createdAt: "" },
      { id: "4", role: "assistant", text: "partial", createdAt: "", status: "error" },
      { id: "5", role: "assistant", text: "", createdAt: "", status: "streaming" },
    ];
    expect(historyFor(ms)).toEqual([
      { role: "user", text: "Q1" },
      { role: "assistant", text: "A1" },
      { role: "user", text: "Q2" },
    ]);
  });
});
