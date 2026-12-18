import { randomUUID } from "node:crypto";
import { z } from "zod";
import { conversations, getProvider } from "@/ai";
import { AssistantContextSchema } from "@/ai/context";
import { titleFrom } from "@/ai/conversations";
import type { AssistantEvent, ChatMessage } from "@/ai/messages";
import { aiLog } from "@/ai/log";
import { runTurn, TURN_TIMEOUT } from "@/ai/orchestrator";
import { aiConfig } from "@/config/ai";
import { crossSite, owner, withCookie } from "@/server/assistant";
import { apiError, rateLimited } from "@/server/api";

/** Turns being answered by this server instance right now (see AiConfig.maxConcurrentTurns). */
let activeTurns = 0;
/** SSE comment sent while nothing else is flowing, so proxies do not close an idle answer stream. */
const HEARTBEAT_MS = 15_000;

const RecapItem = z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(4000) });

const Body = z
  .object({
    conversationId: z.string().uuid().optional(),
    message: z.string().trim().min(1).max(2000).optional(),
    context: AssistantContextSchema.optional(),
    mode: z.enum(["data", "research"]).default("data"),
    regenerate: z.boolean().optional(),
    /** The browser's copy of the last messages; used only if this server no longer has the conversation */
    history: z.array(RecapItem).max(8).optional(),
  })
  .refine((b) => b.regenerate || b.message, { message: "message is required" })
  .refine((b) => !b.regenerate || b.conversationId, { message: "regenerate needs conversationId" });

/**
 * POST /api/assistant: one question, answered as a server-sent event stream (AssistantEvent).
 * The browser never talks to Gemini; the key stays here. Closing the request stops the turn.
 */
export async function POST(req: Request) {
  const requestId = randomUUID();
  const blocked = crossSite(req);
  if (blocked) return blocked;
  if (rateLimited(req, "assistant")) {
    aiLog({ requestId, event: "turn_rejected", route: "/api/assistant", code: "client_rate_limited", outcome: "rejected" });
    return apiError(429, "rate_limited", "Too many questions from this address. Wait a minute and try again.");
  }
  const me = owner(req);
  const config = aiConfig();
  const provider = getProvider();
  if (!provider) {
    return withCookie(apiError(503, "not_configured", "The assistant is not connected: GEMINI_API_KEY is not set on the server. See docs/assistant.md."), me.setCookie);
  }
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) return apiError(415, "unsupported_media_type", "Send JSON.");
  let raw: unknown;
  try {
    const text = await req.text();
    if (text.length > 40_000) return apiError(413, "too_large", "The request is too large.");
    raw = JSON.parse(text);
  } catch {
    return apiError(400, "invalid_input", "The body is not valid JSON.");
  }
  const p = Body.safeParse(raw);
  if (!p.success) return apiError(400, "invalid_input", "The question is missing or invalid.", p.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
  const body = p.data;
  if (body.mode === "research" && !config.webResearch) {
    return apiError(400, "research_unavailable", "Web research mode is off. It needs a paid Gemini key and AI_WEB_RESEARCH=on.");
  }

  const store = conversations();
  let conv = body.conversationId ? store.get(body.conversationId, me.hash) : null;
  let recap: { role: "user" | "assistant"; text: string }[] | undefined;
  let recovered = false;
  if (body.conversationId && !conv) {
    // Conversations live in this server instance's memory. On a host such as Vercel a later request
    // can reach a fresh instance (scale-out, recycle, new deploy), so continue from the browser's copy.
    const history = (body.history ?? []).filter((m) => m.text.trim());
    if (!history.length) return withCookie(apiError(404, "not_found", "This conversation does not exist or has expired. Start a new one."), me.setCookie);
    if (body.regenerate) {
      while (history.length && history.at(-1)!.role === "assistant") history.pop();
      const lastUser = history.pop();
      if (!lastUser) return apiError(400, "nothing_to_regenerate", "There is no answer to regenerate.");
      body.message = lastUser.text.slice(0, 2000);
      body.regenerate = false;
    }
    recap = history;
    recovered = true;
  }
  if (!body.conversationId && !body.regenerate && body.history?.length) {
    // A new server conversation that continues a voice conversation (or other context) the browser kept
    recap = body.history.filter((m) => m.text.trim());
  }
  if (conv?.busy) return apiError(409, "busy", "This conversation is still answering. Wait or press Stop.");
  if (activeTurns >= config.maxConcurrentTurns) {
    aiLog({ requestId, event: "turn_rejected", route: "/api/assistant", code: "server_busy", outcome: "rejected" });
    const res = apiError(503, "busy", "Sachet is temporarily busy. Please try again in a few seconds.");
    res.headers.set("Retry-After", "5");
    return res;
  }

  let userMsg: ChatMessage;
  let text: string;
  let context = body.context;
  if (body.regenerate) {
    const lastAssistant = [...conv!.messages].reverse().find((m) => m.role === "assistant");
    const lastUser = [...conv!.messages].reverse().find((m) => m.role === "user");
    if (!lastAssistant || !lastUser || conv!.messages.at(-1) !== lastAssistant) return apiError(400, "nothing_to_regenerate", "There is no answer to regenerate.");
    conv!.interactionId = conv!.bases[lastAssistant.id] ?? null;
    conv!.messages.pop();
    delete conv!.bases[lastAssistant.id];
    userMsg = lastUser;
    text = lastUser.text;
    context = conv!.contexts?.[lastUser.id];
  } else {
    if (!conv) conv = store.create(me.hash, body.message!);
    if (conv.messages.filter((m) => m.role === "user").length >= config.maxTurnsPerConversation) {
      return apiError(400, "conversation_full", "This conversation is at its length limit. Start a new conversation.");
    }
    text = body.message!;
    userMsg = { id: randomUUID(), role: "user", text, createdAt: new Date().toISOString(), mode: body.mode, context: context ? { type: context.type, title: context.title } : undefined };
    conv.messages.push(userMsg);
    if (context) (conv.contexts ??= {})[userMsg.id] = context;
    if (conv.messages.length === 1) conv.title = titleFrom(text);
  }

  const c = conv!;
  const assistant: ChatMessage = { id: randomUUID(), role: "assistant", text: "", createdAt: new Date().toISOString(), status: "streaming", mode: body.mode };
  c.bases[assistant.id] = c.interactionId;
  c.busy = true;
  store.touch(c);
  activeTurns++;

  const abort = new AbortController();
  const onAbort = () => abort.abort();
  req.signal.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => abort.abort(TURN_TIMEOUT), config.turnTimeoutMs);
  const enc = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const emit = (e: AssistantEvent) => {
        if (!open) return;
        try {
          controller.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`));
        } catch {
          open = false;
        }
      };
      let last = Date.now();
      const beat = setInterval(() => {
        if (!open || Date.now() - last < HEARTBEAT_MS) return;
        try {
          controller.enqueue(enc.encode(": keep-alive\n\n"));
        } catch {
          open = false;
        }
      }, 5_000);
      const send = emit;
      const tracked = (e: AssistantEvent) => {
        last = Date.now();
        send(e);
      };
      tracked({ type: "conversation", conversation: store.summary(c), userMessage: userMsg, assistantMessageId: assistant.id });
      if (recovered) tracked({ type: "status", text: "This server no longer had the conversation (it restarted or was updated), so Sachet is continuing from a short recap of the last messages." });
      try {
        const msg = await runTurn({ provider, config, conversation: c, input: { text, context, mode: body.mode, recap }, assistant, emit: tracked, signal: abort.signal, requestId });
        c.messages.push(msg);
        if (msg.status === "error") tracked({ type: "error", code: msg.error!.code, message: msg.error!.message, retryable: msg.error!.retryable, message_: msg });
        else tracked({ type: "done", message: msg });
      } catch {
        // runTurn handles provider errors itself; this is a last guard so the stream never ends without a final event.
        assistant.status = "error";
        assistant.error = { code: "unknown", message: "Your request could not be completed. Please try again.", retryable: true };
        c.messages.push(assistant);
        aiLog({ requestId, event: "turn_done", route: "/api/assistant", code: "internal", outcome: "error" });
        tracked({ type: "error", code: "unknown", message: assistant.error.message, retryable: true, message_: assistant });
      } finally {
        clearInterval(beat);
        activeTurns--;
        c.busy = false;
        store.touch(c);
        clearTimeout(timer);
        req.signal.removeEventListener("abort", onAbort);
        if (open) {
          open = false;
          controller.close();
        }
      }
    },
    cancel() {
      abort.abort();
    },
  });

  const res = new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Content-Type-Options": "nosniff",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      "X-Request-Id": requestId,
    },
  });
  return withCookie(res, me.setCookie);
}
