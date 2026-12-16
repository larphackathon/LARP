import "server-only";
import { GoogleGenAI } from "@google/genai";
import { AIError, isAIError, type AIProvider, type ProviderEvent, type TurnRequest, type Usage, type WebRef } from "../types";

/**
 * Gemini through the Interactions API (@google/genai), streamed with server-sent events.
 * Conversation state lives with Google: each call passes `previous_interaction_id`, so the history
 * is not re-sent. Tools, system instruction and generation config are interaction-scoped and are
 * sent on every call (https://ai.google.dev/gemini-api/docs/interactions).
 *
 * Thought steps are never forwarded: only model text, tool calls and grounding sources leave here.
 */

type Json = Record<string, unknown>;

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export function usageFrom(u: unknown): Usage | null {
  if (!u || typeof u !== "object") return null;
  const o = u as Json;
  return {
    inputTokens: num(o.total_input_tokens),
    outputTokens: num(o.total_output_tokens),
    thoughtTokens: num(o.total_thought_tokens),
    cachedTokens: num(o.total_cached_tokens),
  };
}

/** Seconds to wait, from a Retry-After header or a google.rpc.RetryInfo `retryDelay` ("42s") in the body. */
function retryAfter(e: Json, text: string): number | undefined {
  const h = e.headers as Headers | undefined;
  const v = h && typeof h.get === "function" ? h.get("retry-after") : null;
  const n = v ? Number(v) : NaN;
  if (Number.isFinite(n) && n >= 0) return n;
  const m = /"retrydelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(text);
  return m ? Math.ceil(Number(m[1])) : undefined;
}

function bodyText(e: Json): string {
  if (typeof e.body === "string") return e.body.slice(0, 4000);
  if (e.error && typeof e.error === "object") {
    try {
      return JSON.stringify(e.error).slice(0, 4000);
    } catch {
      return "";
    }
  }
  return "";
}

/** A 429 that waiting seconds will not fix: a per-day quota, or a model with no free-tier quota (limit 0). */
function isQuotaExhausted(text: string): boolean {
  return /per_?day|perday|daily|quota_exceeded|limit: 0\b/.test(text);
}

export const MESSAGES = {
  rateLimited: "Sachet is temporarily busy: Gemini's per-minute limit for this key was reached. Please try again in a minute.",
  quota: "The AI service has used up its Gemini allowance for today (it resets at midnight Pacific time). The rest of Sachet keeps working.",
  billing: "The AI service is currently unavailable: the Gemini account has no credit or billing set up.",
  auth: "The AI service is currently unavailable: Gemini refused the server's API key (check GEMINI_API_KEY and its project).",
  unavailable: "Sachet is temporarily busy: Gemini is overloaded or could not be reached. Please try again.",
  timeout: "Gemini took too long to answer. Please try again, or ask a narrower question.",
  invalid: "Your request could not be completed: Gemini rejected it. Please rephrase and try again.",
  model: "The AI service is currently unavailable: the configured Gemini model was not found (check GEMINI_MODEL).",
  unknown: "Your request could not be completed. Please try again.",
} as const;

/**
 * Turns any SDK or network error into an AIError with a message safe to show. Classification follows
 * Google's API error reference (ai.google.dev/gemini-api/docs/api-errors, checked 14 Dec 2026):
 * 429 rate_limit_exceeded / too_many_requests and 408, 500, 503, 504 are transient; 429
 * quota_exceeded (daily quota), 400, 402, 403 and 404 are not.
 */
export function toAIError(err: unknown, signal?: AbortSignal, timedOut = false): AIError {
  if (isAIError(err)) return err;
  if (timedOut) return new AIError("timeout", MESSAGES.timeout, true);
  if (signal?.aborted) return new AIError("cancelled", "Stopped.");
  let e = (err && typeof err === "object" ? err : {}) as Json;
  // Automatic continuation wraps the real failure after progress; classify the cause.
  if (String(e.name ?? "") === "ContinuationInterruptedError" && e.cause && typeof e.cause === "object") e = e.cause as Json;
  const name = String(e.name ?? "");
  const code = num(e.code);
  const status = num(e.status) ?? num(e.statusCode) ?? num(e.httpStatus) ?? (code !== null && code >= 100 && code < 600 ? code : null);
  // Used only to classify the error; the provider body is never shown or logged.
  const text = `${String(e.message ?? "")} ${bodyText(e)}`.toLowerCase();
  const s = status ?? undefined;
  if (status === null && (name === "AbortError" || name.includes("Timeout") || text.includes("timed out") || text.includes("deadline"))) {
    return new AIError("timeout", MESSAGES.timeout, true);
  }
  if (status === 429) {
    if (isQuotaExhausted(text)) return new AIError("quota_exhausted", MESSAGES.quota, false, retryAfter(e, text), s);
    return new AIError("rate_limited", MESSAGES.rateLimited, true, retryAfter(e, text), s);
  }
  if (status === 402 || (status === 400 && (text.includes("failed_precondition") || text.includes("billing")))) return new AIError("billing", MESSAGES.billing, false, undefined, s);
  if (status === 401 || status === 403 || text.includes("api_key_invalid") || text.includes("api key not valid")) return new AIError("auth", MESSAGES.auth, false, undefined, s);
  if (status === 404 && text.includes("interaction")) return new AIError("state_expired", "The earlier part of this conversation has expired at Gemini.", false, undefined, s);
  if (status === 404) return new AIError("invalid_request", MESSAGES.model, false, undefined, s);
  if (status === 400) {
    if (text.includes("previous_interaction") || text.includes("interaction")) return new AIError("state_expired", "The earlier part of this conversation is no longer available at Gemini.", false, undefined, s);
    return new AIError("invalid_request", MESSAGES.invalid, false, undefined, s);
  }
  if (status === 499) return new AIError("cancelled", "Stopped.", false, undefined, s);
  if (status === 408 || status === 504) return new AIError("timeout", MESSAGES.timeout, true, undefined, s);
  if (status === 409 || (status !== null && status >= 500)) return new AIError("unavailable", MESSAGES.unavailable, true, retryAfter(e, text), s);
  if (name.includes("Connection") || text.includes("fetch failed") || text.includes("network") || text.includes("terminated") || text.includes("econnreset")) {
    return new AIError("unavailable", MESSAGES.unavailable, true, undefined, s);
  }
  return new AIError("unknown", MESSAGES.unknown, true, undefined, s);
}

/** Default stall limit: no stream event for this long means the call is stuck. */
export const DEFAULT_IDLE_TIMEOUT_MS = 45_000;

export class GeminiProvider implements AIProvider {
  id = "gemini";
  capabilities = { tools: true, streaming: true, statefulConversations: true, webSearch: true };
  private client: GoogleGenAI;

  constructor(apiKey: string) {
    this.client = new GoogleGenAI({ apiKey });
  }

  async *stream(req: TurnRequest): AsyncIterable<ProviderEvent> {
    const input =
      req.input.kind === "text"
        ? req.input.text
        : req.input.results.map((r) => ({
            type: "function_result" as const,
            call_id: r.callId,
            name: r.name,
            is_error: r.isError,
            result: [{ type: "text" as const, text: r.result }],
          }));
    const tools: Json[] = req.tools.map((t) => ({ type: "function", name: t.name, description: t.description, parameters: t.parameters }));
    if (req.webSearch) tools.push({ type: "google_search" });

    // The SDK ignores timeout_ms whenever a signal is passed (it was, so calls could hang until the
    // whole turn ran out). One controller carries the person's cancel, a hard per-call limit and a
    // stall timer that restarts on every stream event.
    const ctl = new AbortController();
    let timedOut = false;
    const onAbort = () => ctl.abort(req.signal.reason);
    if (req.signal.aborted) ctl.abort(req.signal.reason);
    else req.signal.addEventListener("abort", onAbort, { once: true });
    const expire = () => {
      timedOut = true;
      ctl.abort(new Error("gemini_call_timeout"));
    };
    const hard = setTimeout(expire, req.timeoutMs);
    const idleMs = Math.min(req.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS, req.timeoutMs);
    let idle = setTimeout(expire, idleMs);
    const alive = () => {
      clearTimeout(idle);
      idle = setTimeout(expire, idleMs);
    };
    const cleanup = () => {
      clearTimeout(hard);
      clearTimeout(idle);
      req.signal.removeEventListener("abort", onAbort);
    };

    let stream: AsyncIterable<unknown>;
    try {
      stream = (await this.client.interactions.create(
        {
          model: req.model,
          input,
          system_instruction: req.system,
          tools,
          previous_interaction_id: req.previousInteractionId ?? undefined,
          store: true,
          stream: true,
          generation_config: { max_output_tokens: req.maxOutputTokens, thinking_level: req.thinkingLevel },
        } as never,
        // Retries happen in one place only (the orchestrator), so the SDK's own retry policy is off.
        { signal: ctl.signal, retries: { strategy: "none" } },
      )) as unknown as AsyncIterable<unknown>;
    } catch (err) {
      cleanup();
      throw toAIError(err, req.signal, timedOut);
    }

    // Function-call arguments can arrive in pieces (arguments_delta); collect them per step index.
    const calls = new Map<number, { id: string; name: string; args: string; initial: Json }>();
    let interactionId: string | null = null;
    let finished = false;
    try {
      for await (const raw of stream) {
        alive();
        if (timedOut) throw new AIError("timeout", MESSAGES.timeout, true);
        if (req.signal.aborted) throw new AIError("cancelled", "Stopped.");
        const ev = raw as Json;
        switch (ev.event_type) {
          case "interaction.created": {
            const id = (ev.interaction as Json | undefined)?.id;
            if (typeof id === "string") {
              interactionId = id;
              yield { type: "interaction", id };
            }
            break;
          }
          case "step.start": {
            const step = (ev.step ?? {}) as Json;
            const index = Number(ev.index);
            if (step.type === "function_call") {
              calls.set(index, { id: String(step.id ?? ""), name: String(step.name ?? ""), args: "", initial: (step.arguments as Json) ?? {} });
            } else if (step.type === "model_output") {
              // A model_output step may carry text already
              for (const t of textParts(step.content)) yield { type: "text", text: t };
            }
            break;
          }
          case "step.delta": {
            const d = (ev.delta ?? {}) as Json;
            const index = Number(ev.index);
            if (d.type === "text" && typeof d.text === "string") yield { type: "text", text: d.text };
            else if (d.type === "arguments_delta" && typeof d.arguments === "string") {
              const c = calls.get(index);
              if (c) c.args += d.arguments;
            } else if (d.type === "google_search_result" && Array.isArray(d.result)) {
              for (const r of d.result as Json[]) {
                if (typeof r?.search_suggestions === "string" && r.search_suggestions) yield { type: "web_suggestions", html: r.search_suggestions };
              }
            } else if (d.type === "text_annotation_delta") {
              const refs = webRefs(d.annotations);
              if (refs.length) yield { type: "web_sources", sources: refs };
            }
            // thought_summary, thought_signature and other step types are deliberately not forwarded
            break;
          }
          case "step.stop": {
            const index = Number(ev.index);
            const c = calls.get(index);
            if (c) {
              calls.delete(index);
              let args: Json = c.initial;
              if (c.args) {
                try {
                  args = JSON.parse(c.args) as Json;
                } catch {
                  throw new AIError("bad_response", "Gemini sent tool arguments that are not valid JSON.", true);
                }
              }
              yield { type: "tool_call", call: { id: c.id, name: c.name, arguments: args } };
            }
            break;
          }
          case "interaction.completed": {
            const it = (ev.interaction ?? {}) as Json;
            // With automatic continuation (SDK default) a long decode arrives as several hops, each
            // ending in interaction.completed with status requires_continuation. Only the last one ends the call.
            if (it.status === "requires_continuation") break;
            finished = true;
            yield { type: "done", interactionId: (typeof it.id === "string" ? it.id : null) ?? interactionId, status: String(it.status ?? "completed"), usage: usageFrom(it.usage) };
            break;
          }
          case "error": {
            const e = (ev.error ?? {}) as Json;
            const code = String(e.code ?? "");
            const detail = `${code} ${String(e.message ?? "")}`.toLowerCase();
            if (code.includes("timeout") || code.includes("deadline")) throw new AIError("timeout", MESSAGES.timeout, true);
            if (isQuotaExhausted(detail)) throw new AIError("quota_exhausted", MESSAGES.quota, false);
            if (code.includes("resource_exhausted") || code.includes("rate") || code.includes("too_many")) throw new AIError("rate_limited", MESSAGES.rateLimited, true);
            if (code.includes("invalid") || code.includes("not_found") || code.includes("permission")) throw new AIError("invalid_request", MESSAGES.invalid, false);
            throw new AIError("unavailable", MESSAGES.unavailable, true);
          }
          default:
            break;
        }
      }
    } catch (err) {
      throw toAIError(err, req.signal, timedOut);
    } finally {
      cleanup();
    }
    if (!finished) {
      if (timedOut) throw new AIError("timeout", MESSAGES.timeout, true);
      if (req.signal.aborted) throw new AIError("cancelled", "Stopped.");
      throw new AIError("bad_response", "The answer was cut off before Gemini finished. Please try again.", true);
    }
  }
}

function textParts(content: unknown): string[] {
  if (!Array.isArray(content)) return [];
  return content.flatMap((c) => (c && typeof c === "object" && (c as Json).type === "text" && typeof (c as Json).text === "string" ? [(c as Json).text as string] : []));
}

/** Only http(s) links with a title are kept; the model cannot add sources here. */
export function webRefs(annotations: unknown): WebRef[] {
  if (!Array.isArray(annotations)) return [];
  const out: WebRef[] = [];
  for (const a of annotations) {
    const o = (a ?? {}) as Json;
    if (o.type !== "url_citation" || typeof o.url !== "string") continue;
    try {
      const u = new URL(o.url);
      if (u.protocol !== "https:" && u.protocol !== "http:") continue;
      out.push({ url: u.toString(), title: typeof o.title === "string" && o.title ? o.title : u.hostname });
    } catch {
      /* skip malformed */
    }
  }
  return out;
}
