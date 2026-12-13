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

function retryAfter(e: Json): number | undefined {
  const h = e.headers as Headers | undefined;
  const v = h && typeof h.get === "function" ? h.get("retry-after") : null;
  const n = v ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
}

/** Turns any SDK or network error into an AIError with a message safe to show. */
export function toAIError(err: unknown, signal?: AbortSignal): AIError {
  if (isAIError(err)) return err;
  if (signal?.aborted) return new AIError("cancelled", "Stopped.");
  const e = (err && typeof err === "object" ? err : {}) as Json;
  const name = String(e.name ?? "");
  const status = num(e.status) ?? num(e.httpStatus) ?? num(e.code);
  // Used only to classify the error; the provider body is never shown or logged.
  const msg = `${String(e.message ?? "")} ${typeof e.body === "string" ? e.body.slice(0, 2000) : ""}`.toLowerCase();
  if (name === "AbortError" || name.includes("Timeout") || msg.includes("timed out") || msg.includes("deadline")) {
    return new AIError("timeout", "Gemini took too long to answer.", true);
  }
  if (status === 429) return new AIError("rate_limited", "Gemini's rate limit for this API key was reached (free keys allow only a few requests per minute and a daily total). Wait a minute and press Retry, or use a key with billing.", true, retryAfter(e));
  if (status === 401 || status === 403 || msg.includes("api_key_invalid") || msg.includes("api key not valid")) return new AIError("auth", "Gemini refused the API key. Check GEMINI_API_KEY and its project.");
  if (status === 404 && msg.includes("interaction")) return new AIError("state_expired", "The earlier part of this conversation has expired at Gemini.");
  if (status === 404) return new AIError("invalid_request", "The configured Gemini model was not found. Check GEMINI_MODEL.");
  if (status === 400) {
    if (msg.includes("previous_interaction") || msg.includes("interaction")) return new AIError("state_expired", "The earlier part of this conversation is no longer available at Gemini.");
    return new AIError("invalid_request", "Gemini rejected the request.");
  }
  if (status !== null && status >= 500) return new AIError("unavailable", "Gemini is overloaded or unavailable right now. This is on Google's side; press Retry in a moment.", true);
  if (name.includes("Connection") || msg.includes("fetch failed") || msg.includes("network")) {
    return new AIError("unavailable", "Could not reach Gemini.", true);
  }
  return new AIError("unknown", "Gemini returned an unexpected error.", true);
}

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
        { timeout_ms: req.timeoutMs, fetch_options: { signal: req.signal }, retries: { strategy: "none" } },
      )) as unknown as AsyncIterable<unknown>;
    } catch (err) {
      throw toAIError(err, req.signal);
    }

    // Function-call arguments can arrive in pieces (arguments_delta); collect them per step index.
    const calls = new Map<number, { id: string; name: string; args: string; initial: Json }>();
    let interactionId: string | null = null;
    let finished = false;
    try {
      for await (const raw of stream) {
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
            finished = true;
            yield { type: "done", interactionId: (typeof it.id === "string" ? it.id : null) ?? interactionId, status: String(it.status ?? "completed"), usage: usageFrom(it.usage) };
            break;
          }
          case "error": {
            const e = (ev.error ?? {}) as Json;
            const code = String(e.code ?? "");
            if (code.includes("timeout") || code.includes("deadline")) throw new AIError("timeout", "Gemini took too long to answer.", true);
            if (code.includes("resource_exhausted") || code.includes("rate")) throw new AIError("rate_limited", "Gemini's rate limit for this API key was reached (free keys allow only a few requests per minute and a daily total). Wait a minute and press Retry, or use a key with billing.", true);
            throw new AIError("unavailable", "Gemini reported an error while answering.", true);
          }
          default:
            break;
        }
      }
    } catch (err) {
      throw toAIError(err, req.signal);
    }
    if (!finished) {
      if (req.signal.aborted) throw new AIError("cancelled", "Stopped.");
      throw new AIError("bad_response", "The answer stream ended before Gemini finished.", true);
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
