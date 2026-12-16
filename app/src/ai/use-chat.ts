"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { historyFor, INTERRUPTED, OFFLINE, readEvents, requestErrorMessage, SingleFlight } from "./client";
import type { AssistantContext } from "./context";
import { guideAnswer } from "./guide";
import { GUIDE_MODEL, type ChatMessage } from "./messages";
import type { VoiceToolActivity } from "./voice/session";

/**
 * Text chat for Saathi's panel, over the same POST /api/assistant stream and failure handling as
 * the assistant page (Prompt 1): one request at a time, a final event or an "interrupted" error,
 * Retry, and a browser recap so the server can continue a conversation it no longer has. Voice
 * turns are added to the same list, so text and voice are one conversation.
 */
export interface ChatMessageWithVoice extends ChatMessage {
  /** Spoken in a voice session (captions), not typed */
  voice?: boolean;
}

/** Marks open spoken captions as finished (a turn that was cut off keeps the words heard so far). */
function closeVoice(ms: ChatMessageWithVoice[]): ChatMessageWithVoice[] {
  if (!ms.some((m) => m.voice && m.status === "streaming")) return ms;
  return ms
    .map((m) => (m.voice && m.status === "streaming" ? { ...m, status: m.text.trim() ? ("complete" as const) : ("stopped" as const) } : m))
    .filter((m) => !(m.voice && m.status === "stopped" && !m.text.trim() && !(m.tools?.length)));
}

function uid() {
  return Math.random().toString(36).slice(2);
}

export function useAssistantChat() {
  const [messages, setMessages] = useState<ChatMessageWithVoice[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [convId, setConvId] = useState<string | null>(null);
  const flight = useRef(new SingleFlight());
  const abortRef = useRef<AbortController | null>(null);
  const messagesRef = useRef<ChatMessageWithVoice[]>([]);
  /** Voice turns happened since the last text answer: the next text question starts a server conversation with a recap. */
  const voiceSinceText = useRef(false);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const updateLast = (fn: (m: ChatMessageWithVoice) => ChatMessageWithVoice) =>
    setMessages((ms) => {
      if (!ms.length || ms[ms.length - 1].role !== "assistant") return ms;
      const copy = ms.slice();
      copy[copy.length - 1] = fn(copy[copy.length - 1]);
      return copy;
    });

  const send = useCallback(
    async (raw: string, context?: AssistantContext) => {
      const text = raw.trim();
      if (!text || !flight.current.begin()) return false;
      const history = historyFor(messagesRef.current);
      const freshWithRecap = voiceSinceText.current;
      const useConv = freshWithRecap ? null : convId;
      setBusy(true);
      setNotice(null);
      const ctl = new AbortController();
      abortRef.current = ctl;
      const tempUser: ChatMessageWithVoice = { id: `local-${uid()}`, role: "user", text, createdAt: new Date().toISOString() };
      setMessages((ms) => [...ms, tempUser, { id: `local-${uid()}`, role: "assistant", text: "", createdAt: new Date().toISOString(), status: "streaming", tools: [] }]);
      try {
        const res = await fetch("/api/assistant", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ conversationId: useConv ?? undefined, message: text, mode: "data", context, history: history.length && (useConv || freshWithRecap) ? history : undefined }),
          signal: ctl.signal,
        }).catch((e: unknown) => {
          if (ctl.signal.aborted) throw e;
          throw Object.assign(new Error(OFFLINE), { retryable: true });
        });
        if (!res.ok || !res.body) {
          const body = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
          const r = requestErrorMessage(res.status, body);
          if (res.status === 404) setConvId(null);
          throw Object.assign(new Error(r.message), { retryable: r.retryable, code: r.code });
        }
        const result = await readEvents(res, (e) => {
          switch (e.type) {
            case "conversation":
              setConvId(e.conversation.id);
              voiceSinceText.current = false;
              setMessages((ms) => ms.map((m) => (m.id === tempUser.id ? e.userMessage : m)));
              break;
            case "status":
              setNotice(e.text);
              break;
            case "text":
              updateLast((m) => ({ ...m, text: m.text + e.delta }));
              break;
            case "tool":
              updateLast((m) => {
                const tools = (m.tools ?? []).slice();
                const i = tools.findIndex((t) => t.id === e.tool.id);
                if (i === -1) tools.push(e.tool);
                else tools[i] = e.tool;
                return { ...m, tools };
              });
              break;
            case "sources":
              updateLast((m) => ({ ...m, sources: e.sources }));
              break;
            case "done":
              updateLast(() => e.message);
              break;
            case "error":
              updateLast((m) => e.message_ ?? { ...m, status: "error", error: { code: e.code, message: e.message, retryable: e.retryable } });
              break;
            default:
              break;
          }
        });
        if (!result.terminal) throw Object.assign(new Error(INTERRUPTED), { retryable: true });
      } catch (err) {
        if (ctl.signal.aborted) updateLast((m) => ({ ...m, status: "stopped" }));
        else {
          const e = err as Error & { retryable?: boolean; code?: string };
          updateLast((m) => ({ ...m, status: "error", error: { code: e.code ?? "request", message: e.message || INTERRUPTED, retryable: e.retryable ?? true } }));
        }
      } finally {
        setNotice(null);
        flight.current.end();
        setBusy(false);
        abortRef.current = null;
      }
      return true;
    },
    [convId],
  );

  /** Re-asks the last typed question after a failure. */
  const retry = useCallback(() => {
    const ms = messagesRef.current;
    const lastUser = [...ms].reverse().find((m) => m.role === "user" && !m.voice && m.model !== GUIDE_MODEL);
    if (!lastUser) return;
    setMessages((cur) => {
      const i = cur.lastIndexOf(lastUser);
      return i === -1 ? cur : cur.slice(0, i);
    });
    void send(lastUser.text);
  }, [send]);

  const stop = useCallback(() => abortRef.current?.abort(), []);

  /**
   * Answers from the built-in guide (src/ai/guide.ts): no network, no model. The two messages are
   * marked so they are labelled as the guide and never sent to Gemini as conversation history.
   */
  const askGuide = useCallback((raw: string, pathname: string) => {
    const text = raw.trim();
    if (!text) return;
    const a = guideAnswer(text, pathname);
    const now = new Date().toISOString();
    setMessages((ms) => [
      ...closeVoice(ms),
      { id: `local-${uid()}`, role: "user", text, createdAt: now, model: GUIDE_MODEL, status: "complete" },
      { id: `local-${uid()}`, role: "assistant", text: `**${a.title}**\n\n${a.body}`, createdAt: now, model: GUIDE_MODEL, status: "complete", links: a.links },
    ]);
  }, []);

  /** The question behind the last failed answer, so the guide can take it over. */
  const lastQuestion = useCallback(() => [...messagesRef.current].reverse().find((m) => m.role === "user" && !m.voice && m.model !== GUIDE_MODEL)?.text ?? null, []);

  /** Adds or updates a spoken turn (captions). `final` closes it. */
  const voiceTurn = useCallback((role: "user" | "assistant", text: string, final: boolean) => {
    voiceSinceText.current = true;
    setMessages((ms) => {
      const last = ms[ms.length - 1];
      if (last && last.voice && last.role === role && last.status === "streaming") {
        const copy = ms.slice();
        copy[copy.length - 1] = { ...last, text, status: final ? "complete" : "streaming" };
        return copy;
      }
      return [...closeVoice(ms), { id: `voice-${uid()}`, role, text, voice: true, createdAt: new Date().toISOString(), status: final ? "complete" : "streaming" }];
    });
  }, []);

  /** A read-only data look-up that Saathi ran while speaking: shown on the spoken answer it belongs to. */
  const voiceTool = useCallback((t: VoiceToolActivity) => {
    voiceSinceText.current = true;
    setMessages((ms) => {
      let list = ms;
      let last = list[list.length - 1];
      if (!last || !last.voice || last.role !== "assistant" || last.status !== "streaming") {
        last = { id: `voice-${uid()}`, role: "assistant", text: "", voice: true, createdAt: new Date().toISOString(), status: "streaming", tools: [] };
        list = [...closeVoice(list), last];
      }
      const tools = (last.tools ?? []).slice();
      const i = tools.findIndex((x) => x.id === t.id);
      const tool = { id: t.id, name: t.name, activity: t.activity, status: t.status, summary: t.summary };
      if (i === -1) tools.push(tool);
      else tools[i] = tool;
      const sources = [...(last.sources ?? [])];
      for (const s of t.sources ?? []) if (!sources.some((x) => x.sourceId === s.sourceId && x.dataset === s.dataset)) sources.push(s);
      const copy = list.slice();
      copy[copy.length - 1] = { ...last, tools, sources };
      return copy;
    });
  }, []);

  /** The voice session ended: close any caption still open. */
  const endVoice = useCallback(() => setMessages((ms) => closeVoice(ms)), []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setMessages([]);
    setConvId(null);
    setNotice(null);
    voiceSinceText.current = false;
  }, []);

  return { messages, busy, notice, send, retry, stop, askGuide, lastQuestion, reset, voiceTurn, voiceTool, endVoice, history: () => historyFor(messagesRef.current) };
}
