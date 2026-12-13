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
import { recordCall, recordError } from "./usage";

/**
 * One user turn: send the question, stream text, run any tool calls the model asks for through
 * the allowlist, send the results back (chained with previous_interaction_id), and repeat up to
 * a fixed number of rounds. Sources shown under the answer come only from executed tool results.
 */

export interface TurnInput {
  text: string;
  context?: AssistantContext;
  mode: "data" | "research";
}

type Emit = (e: AssistantEvent) => void;

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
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

function recap(c: Conversation): string {
  const last = c.messages.filter((m) => m.status !== "error").slice(-6);
  if (!last.length) return "";
  const lines = last.map((m) => `${m.role === "user" ? "Person" : "Assistant"}: ${m.text.replace(/\s+/g, " ").slice(0, 600)}`);
  return `<earlier_conversation_recap>\nThe stored conversation state expired, so here is a short recap of the last messages. Numbers in it must be re-checked with tools before reuse.\n${lines.join("\n")}\n</earlier_conversation_recap>\n\n`;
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
}): Promise<ChatMessage> {
  const { provider, config, conversation: conv, input, assistant: msg, emit, signal } = opts;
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

  const userText = (input.context ? contextBlock(JSON.stringify({ type: input.context.type, title: input.context.title, page: input.context.page ?? null, data: input.context.data })) + "\n\n" : "") + input.text;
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
          const e = isAIError(err) ? err : new AIError("unknown", "Unexpected error.", true);
          recordError(e.code === "rate_limited");
          console.warn(`[assistant] Gemini call failed: ${e.code} (attempt ${attempt + 1}, model ${model})`);
          // Never retry once text from this round has reached the person: they would see it twice.
          if (roundText) throw e;
          if (e.code === "state_expired" && previous && !recapped && round === 0) {
            recapped = true;
            previous = null;
            next = { kind: "text", text: recap(conv) + userText };
            emit({ type: "status", text: "The earlier part of this conversation expired at Gemini. Continuing with a short recap." });
            continue;
          }
          if ((e.code === "invalid_request" || ((e.code === "rate_limited" || e.code === "unavailable") && attempt >= 2)) && config.fallbackModel && !usedFallback && model !== config.fallbackModel && round === 0) {
            usedFallback = true;
            model = config.fallbackModel;
            previous = null;
            if (conv.interactionId) next = { kind: "text", text: recap(conv) + userText };
            emit({ type: "status", text: `The main model is busy or unavailable; using the fallback you configured: ${model}.` });
            continue;
          }
          if (e.retryable && attempt < 3 && e.code !== "cancelled") {
            const wait = backoffMs(attempt, e.retryAfterS, Math.random, e.code === "rate_limited");
            emit({ type: "status", text: e.code === "rate_limited" ? `Gemini's rate limit was reached. Waiting ${Math.ceil(wait / 1000)} s.` : `Gemini did not answer. Trying again in ${Math.ceil(wait / 1000)} s.` });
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
    const e = isAIError(err) ? err : new AIError("unknown", "Unexpected error.", true);
    msg.status = e.code === "cancelled" ? "stopped" : "error";
    if (e.code !== "cancelled") msg.error = { code: e.code, message: e.message, retryable: e.retryable };
    // The interrupted interaction is not used as the base for the next turn.
  }

  msg.model = model;
  msg.sources = [...sources.values()];
  msg.webSources = [...webSources.values()];
  if (msg.text) msg.evidence = checkAnswer(msg.text, toolData);
  return msg;
}
