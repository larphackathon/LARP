import "server-only";
import { randomUUID } from "node:crypto";
import type { AiConfig } from "@/config/ai";
import type { AssistantContext } from "./context";
import type { Conversation } from "./conversations";
import { checkAnswer } from "./evidence";
import type { AssistantEvent, ChatMessage, ToolActivity } from "./messages";
import { contextBlock, PROMPT_VERSION, systemInstruction } from "./prompts/system";
import { executeTool, resultForModel, toolDeclarations, TOOLS } from "./tools";
import { AIError, isAIError, type AIProvider, type ProviderEvent, type SourceRef, type ToolCall, type ToolResultInput, type TurnRequest, type WebRef } from "./types";
import { aiLog } from "./log";
import { recordCall, recordError } from "./usage";

/**
 * One user turn: send the question, stream text, run any tool calls the model asks for through
 * the allowlist, send the results back (chained with previous_interaction_id), and repeat up to
 * a fixed number of rounds. Sources shown under the answer come only from executed tool results.
 */


/** "45 s", "12 minutes", "5.7 hours": a wait in words a person can act on. */
export function formatWait(seconds: number): string {
  const s = Math.max(1, Math.ceil(seconds));
  if (s < 90) return `${s} s`;
  if (s < 90 * 60) return `${Math.round(s / 60)} minutes`;
  return `${Math.round((s / 3600) * 10) / 10} hours`;
}

/**
 * The error to show when the provider asks for a wait longer than we will hold the turn open.
 * A wait of 15 minutes or more is a used-up quota (Gemini's free tier resets daily at midnight
 * Pacific time), not a per-minute limit, so it says so instead of "try again in a minute".
 */
export function longWaitError(e: AIError, retryAfterS: number): AIError {
  const wait = formatWait(retryAfterS);
  if (retryAfterS >= 15 * 60) {
    return new AIError(
      "quota_exhausted",
      `The AI service has used up its Gemini allowance for now: Gemini asked to wait about ${wait}. The free tier resets daily at midnight Pacific time. The rest of Sachet keeps working.`,
      false,
      retryAfterS,
      e.httpStatus,
    );
  }
  const why = e.code === "rate_limited" ? "Gemini's rate limit for this key was reached" : "Gemini is overloaded";
  return new AIError(e.code, `Sachet is temporarily busy: ${why}. Please try again in about ${wait}.`, true, retryAfterS, e.httpStatus);
}

export interface TurnInput {
  text: string;
  context?: AssistantContext;
  mode: "data" | "research";
  /**
   * Last messages as the browser remembers them. Used only when this server has no state for the
   * conversation (a new server instance after a restart or deploy), so a follow-up keeps its context.
   */
  recap?: { role: "user" | "assistant"; text: string }[];
}

type Emit = (e: AssistantEvent) => void;

/**
 * Models that failed or stalled recently, by id, with the time (ms) until which new conversations skip
 * them. Without this every new question would first wait out the stalled model's timeouts again.
 */
const strained = new Map<string, number>();
const STRAIN_MS = 2 * 60_000;
export function markStrained(model: string, now = Date.now()) {
  strained.set(model, now + STRAIN_MS);
}
export function isStrained(model: string, now = Date.now()) {
  const until = strained.get(model);
  if (until === undefined) return false;
  if (until <= now) {
    strained.delete(model);
    return false;
  }
  return true;
}
/** Tests only */
export function resetStrain() {
  strained.clear();
}

/** Abort reason the route uses when the whole turn runs out of time (so it is not shown as "Stopped"). */
export const TURN_TIMEOUT = "turn_timeout";

/** Errors worth an automatic retry: transient by Google's error reference. Everything else is shown at once. */
const RETRYABLE = new Set(["rate_limited", "unavailable", "timeout", "bad_response"]);

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new AIError("cancelled", "Stopped."));
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new AIError("cancelled", "Stopped."));
    }, { once: true });
  });

/**
 * Exponential backoff with jitter: about 1 to 2 s, 2 to 4 s, 4 to 8 s, or Retry-After (up to 30 s).
 * Rate limits get a longer base (4 s) because free-tier limits are per minute, so 1 s retries just fail again.
 */
export function backoffMs(attempt: number, retryAfterS?: number, rand = Math.random, rateLimited = false): number {
  if (retryAfterS !== undefined) return Math.min(retryAfterS, 30) * 1000;
  const base = (rateLimited ? 4000 : 1000) * 2 ** attempt;
  return Math.round(base / 2 + rand() * (base / 2));
}

function recapBlock(items: { role: string; text: string }[], why: string): string {
  const last = items.filter((m) => m.text.trim()).slice(-6);
  if (!last.length) return "";
  const lines = last.map((m) => `${m.role === "user" ? "Person" : "Assistant"}: ${m.text.replace(/\s+/g, " ").replace(/<\/?earlier_conversation_recap>/g, "").slice(0, 600)}`);
  return `<earlier_conversation_recap>\n${why} Numbers in it must be re-checked with tools before reuse.\n${lines.join("\n")}\n</earlier_conversation_recap>\n\n`;
}

function recap(c: Conversation): string {
  return recapBlock(c.messages.filter((m) => m.status !== "error"), "The stored conversation state expired, so here is a short recap of the last messages.");
}

export async function runTurn(opts: {
  provider: AIProvider;
  config: AiConfig;
  conversation: Conversation;
  input: TurnInput;
  assistant: ChatMessage;
  emit: Emit;
  signal: AbortSignal;
  now?: () => Date;
  /** Correlates log lines for this turn; never shown */
  requestId?: string;
}): Promise<ChatMessage> {
  const { provider, config, conversation: conv, input, assistant: msg, emit, signal } = opts;
  const requestId = opts.requestId ?? randomUUID();
  const startedAt = Date.now();
  const maxAttempts = Math.max(1, config.maxAttempts ?? 4);
  const maxWaitS = config.maxRetryWaitS ?? 30;
  const today = (opts.now?.() ?? new Date()).toISOString().slice(0, 10);
  const webSearch = input.mode === "research" && config.webResearch;
  const system = systemInstruction({ today, webResearch: webSearch });
  const tools = toolDeclarations();
  const sources = new Map<string, SourceRef>();
  const webSources = new Map<string, WebRef>();
  const toolData: unknown[] = [];
  const activities: ToolActivity[] = [];
  let toolCalls = 0;
  let model = conv.model ?? config.model;
  let usedFallback = false;
  // A model that stalled or was overloaded in the last two minutes is skipped for new conversations.
  if (!conv.model && config.fallbackModel && model !== config.fallbackModel && isStrained(model)) {
    emit({ type: "status", text: `${model} is busy right now, so this answer comes from ${config.fallbackModel}.` });
    model = config.fallbackModel;
    usedFallback = true;
  }

  const browserRecap = input.recap?.length && !conv.interactionId ? recapBlock(input.recap, "This server does not have the earlier part of this conversation (it restarted, or it was a voice conversation), so here is a short recap of the last messages as the person's browser kept them.") : "";
  const userText = browserRecap + (input.context ? contextBlock(JSON.stringify({ type: input.context.type, title: input.context.title, page: input.context.page ?? null, data: input.context.data })) + "\n\n" : "") + input.text;
  let next: TurnRequest["input"] = { kind: "text", text: userText };
  let previous = conv.interactionId;
  let recapped = false;

  msg.status = "streaming";
  msg.mode = input.mode;
  msg.promptVersion = PROMPT_VERSION;
  msg.tools = activities;

  try {
    for (let round = 0; round < config.maxRounds; round++) {
      const calls: ToolCall[] = [];
      let done: Extract<ProviderEvent, { type: "done" }> | null = null;
      let roundText = "";

      for (let attempt = 0; ; attempt++) {
        roundText = "";
        calls.length = 0;
        const callStart = Date.now();
        try {
          const stream = provider.stream({
            model,
            system,
            input: next,
            previousInteractionId: previous,
            tools,
            webSearch,
            maxOutputTokens: config.maxOutputTokens,
            thinkingLevel: config.thinkingLevel,
            signal,
            timeoutMs: config.callTimeoutMs,
            idleTimeoutMs: config.idleTimeoutMs,
          });
          for await (const ev of stream) {
            if (ev.type === "text") {
              roundText += ev.text;
              msg.text += ev.text;
              emit({ type: "text", delta: ev.text });
            } else if (ev.type === "tool_call") calls.push(ev.call);
            else if (ev.type === "web_sources") {
              for (const s of ev.sources) webSources.set(s.url, s);
              emit({ type: "web", sources: [...webSources.values()] });
            } else if (ev.type === "web_suggestions") {
              msg.webSuggestionsHtml = ev.html;
              emit({ type: "web", sources: [...webSources.values()], suggestionsHtml: ev.html });
            } else if (ev.type === "done") done = ev;
          }
          break;
        } catch (err) {
          const e = isAIError(err) ? err : new AIError("unknown", "Your request could not be completed. Please try again.", true);
          if (e.code === "cancelled") throw e;
          recordError(e.code === "rate_limited" || e.code === "quota_exhausted");
          aiLog({ requestId, event: "call_failed", model, code: e.code, status: e.httpStatus, attempt: attempt + 1, round, ms: Date.now() - callStart });
          // Never retry once text from this round has reached the person: they would see it twice.
          if (roundText) throw e;
          if (e.code === "state_expired" && previous && !recapped && round === 0) {
            recapped = true;
            previous = null;
            next = { kind: "text", text: recap(conv) + userText };
            emit({ type: "status", text: "The earlier part of this conversation expired at Gemini. Continuing with a short recap." });
            continue;
          }
          // One more try on the main model, then the fallback: a stalled model rarely recovers within seconds.
          const switchAfter = Math.min(2, maxAttempts);
          const strain = e.code === "rate_limited" || e.code === "unavailable" || e.code === "timeout";
          if ((e.code === "invalid_request" || e.code === "quota_exhausted" || (strain && attempt + 1 >= switchAfter)) && config.fallbackModel && !usedFallback && model !== config.fallbackModel && round === 0) {
            usedFallback = true;
            if (strain) markStrained(model);
            model = config.fallbackModel;
            previous = null;
            if (conv.interactionId) next = { kind: "text", text: recap(conv) + userText };
            emit({ type: "status", text: `The main model is busy or not answering; continuing with ${model}.` });
            continue;
          }
          if (e.retryable && RETRYABLE.has(e.code) && attempt + 1 < maxAttempts) {
            // A provider that asks for a long wait gets an honest answer now instead of a silent minute.
            if (e.retryAfterS !== undefined && e.retryAfterS > maxWaitS) {
              throw longWaitError(e, e.retryAfterS);
            }
            const wait = backoffMs(attempt, e.retryAfterS, Math.random, e.code === "rate_limited");
            // Never wait past the turn's own deadline: fail now with the real reason instead.
            if (Date.now() - startedAt + wait + 5_000 > config.turnTimeoutMs) throw e;
            aiLog({ requestId, event: "call_retry", model, code: e.code, attempt: attempt + 1, round, waitMs: wait });
            emit({ type: "status", text: e.code === "rate_limited" ? `Sachet is busy (Gemini's rate limit). Trying again in ${Math.ceil(wait / 1000)} s.` : `Gemini did not answer. Trying again in ${Math.ceil(wait / 1000)} s.` });
            await sleep(wait, signal);
            continue;
          }
          throw e;
        }
      }

      recordCall(done?.usage ?? null);
      if (done?.usage) {
        msg.usage = {
          inputTokens: (msg.usage?.inputTokens ?? 0) + (done.usage.inputTokens ?? 0),
          outputTokens: (msg.usage?.outputTokens ?? 0) + (done.usage.outputTokens ?? 0),
        };
      }
      const status = done?.status ?? "failed";
      if (done?.interactionId) previous = done.interactionId;

      if (calls.length && (status === "requires_action" || status === "completed")) {
        const results: ToolResultInput[] = [];
        for (const call of calls) {
          if (toolCalls >= config.maxToolCalls) {
            results.push({ callId: call.id, name: call.name, isError: true, result: JSON.stringify({ status: "error", error: { code: "limit", message: "Tool call limit for this question reached. Answer with what you have." } }) });
            continue;
          }
          toolCalls++;
          const act: ToolActivity = { id: call.id || randomUUID(), name: call.name, activity: TOOLS[call.name]?.activity ?? "Checking a request", status: "running" };
          activities.push(act);
          emit({ type: "tool", tool: { ...act } });
          const exec = await executeTool(call.name, call.arguments);
          if (signal.aborted) throw new AIError("cancelled", "Stopped.");
          act.status = exec.ok ? "done" : "error";
          act.ms = exec.ms;
          act.summary = exec.ok ? exec.output!.summary : exec.error!.message;
          emit({ type: "tool", tool: { ...act } });
          if (exec.ok) {
            toolData.push(exec.output!.data);
            for (const s of exec.output!.sources) sources.set(`${s.sourceId}|${s.dataset ?? ""}|${s.url}`, s);
          }
          const r = resultForModel(exec, config.maxToolResultChars);
          results.push({ callId: call.id, name: call.name, result: r.text, isError: r.isError });
        }
        emit({ type: "sources", sources: [...sources.values()] });
        next = { kind: "tool_results", results };
        if (msg.text && !msg.text.endsWith("\n")) {
          msg.text += "\n\n";
          emit({ type: "text", delta: "\n\n" });
        }
        continue;
      }

      if (status === "completed" && !msg.text.trim()) {
        // Blocked or empty output: nothing to show and nothing to build the next turn on.
        msg.status = "error";
        msg.error = { code: "empty", message: "Gemini returned an empty answer. Please try again or rephrase the question.", retryable: true };
        break;
      }
      conv.interactionId = previous;
      conv.model = model;
      msg.status = status === "completed" ? "complete" : "incomplete";
      if (status !== "completed") {
        msg.error = { code: "incomplete", message: status === "incomplete" ? "The answer reached the length limit and may be cut short." : `Gemini ended with status ${status}.`, retryable: true };
      }
      break;
    }
    if (msg.status === "streaming") {
      // Ran out of rounds while the model still wanted tools
      conv.interactionId = null;
      msg.status = "incomplete";
      msg.error = { code: "round_limit", message: "The question needed more data look-ups than allowed for one message. Try a narrower question.", retryable: false };
    }
  } catch (err) {
    let e = isAIError(err) ? err : new AIError("unknown", "Your request could not be completed. Please try again.", true);
    if (e.code === "cancelled" && signal.reason === TURN_TIMEOUT) {
      e = new AIError("timeout", "This question took longer than Sachet allows for one answer. Please try again, or ask a narrower question.", true);
    }
    msg.status = e.code === "cancelled" ? "stopped" : "error";
    if (e.code !== "cancelled") msg.error = { code: e.code, message: e.message, retryable: e.retryable };
    // The interrupted interaction is not used as the base for the next turn.
  }

  aiLog({ requestId, event: "turn_done", model, outcome: msg.status === "complete" ? "complete" : msg.status === "stopped" ? "stopped" : msg.status === "incomplete" ? "incomplete" : "error", code: msg.error?.code, ms: Date.now() - startedAt });
  msg.model = model;
  msg.sources = [...sources.values()];
  msg.webSources = [...webSources.values()];
  if (msg.text) msg.evidence = checkAnswer(msg.text, toolData);
  return msg;
}
