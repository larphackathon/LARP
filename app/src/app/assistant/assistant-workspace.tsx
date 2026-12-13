"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, CheckCircle2, Copy, ExternalLink, Globe2, Loader2, MessageSquarePlus, RotateCcw, Send, Square, Trash2, X, XCircle } from "lucide-react";
import { takeHandoff, type AssistantContext } from "@/ai/context";
import type { AssistantEvent, AssistantStatus, ChatMessage, ConversationDetail, ConversationSummary, ToolActivity } from "@/ai/messages";
import type { SourceRef } from "@/ai/types";
import { Button } from "@/components/ui/button";
import { KindBadge } from "@/components/ui/kind-badge";
import { cn } from "@/lib/cn";
import { Markdown } from "./markdown";

/**
 * The Climate Intelligence Assistant: conversation list, streamed answers with tool activity and
 * sources, and a composer. Everything goes through /api/assistant; the browser never sees the key
 * or calls Gemini. Nothing here produces an answer by itself: with no key, it says so.
 */

const SUGGESTIONS: { q: string; why: string }[] = [
  { q: "What are the most important climate indicators available right now?", why: "Reads the indicator catalogue" },
  { q: "Explain the historical global temperature trend since 1995.", why: "NASA GISTEMP, tested trend" },
  { q: "Compare CO₂ emissions per person in Nepal, Bangladesh and India.", why: "Our World in Data ranking" },
  { q: "What environmental hotspots are currently identified?", why: "Screens the global sample grid" },
  { q: "Investigate Kathmandu: what does the data say about this region?", why: "Place search, region summary" },
  { q: "Is there a relationship between renewable electricity share and the carbon intensity of electricity across countries?", why: "Cross-country correlation" },
  { q: "Which datasets support your conclusions, and how often are they updated?", why: "Source registry" },
  { q: "What are the limitations of this analysis?", why: "Methods and caveats" },
];

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
const dateFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function uid() {
  return Math.random().toString(36).slice(2);
}

async function readEvents(res: Response, onEvent: (e: AssistantEvent) => void) {
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let cut: number;
    while ((cut = buf.indexOf("\n\n")) !== -1) {
      const block = buf.slice(0, cut);
      buf = buf.slice(cut + 2);
      if (block.startsWith("data: ")) {
        try {
          onEvent(JSON.parse(block.slice(6)) as AssistantEvent);
        } catch {
          /* ignore a malformed event */
        }
      }
    }
  }
}

export function AssistantWorkspace() {
  const [status, setStatus] = useState<AssistantStatus | null>(null);
  const [statusError, setStatusError] = useState(false);
  const [list, setList] = useState<ConversationSummary[]>([]);
  const [convId, setConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [context, setContext] = useState<AssistantContext | null>(null);
  const [research, setResearch] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const followRef = useRef(true);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [pending, setPending] = useState<ReturnType<typeof takeHandoff>>(null);
  const handoffChecked = useRef(false);

  const refreshList = useCallback(async () => {
    try {
      const r = await fetch("/api/assistant/conversations", { cache: "no-store" });
      if (r.ok) setList(((await r.json()) as { conversations: ConversationSummary[] }).conversations);
    } catch {
      /* the list is a convenience */
    }
  }, []);

  useEffect(() => {
    fetch("/api/assistant/status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((s: AssistantStatus) => setStatus(s))
      .catch(() => setStatusError(true));
    // Deferred so the first render matches the server render (sessionStorage exists only here)
    void Promise.resolve().then(() => {
      void refreshList();
      if (handoffChecked.current) return;
      handoffChecked.current = true;
      const h = takeHandoff();
      if (h) {
        setContext(h.context);
        setDraft(h.question);
        setPending(h);
      }
    });
  }, [refreshList]);

  useEffect(() => {
    if (messages.length && followRef.current) endRef.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  const updateLast = (fn: (m: ChatMessage) => ChatMessage) =>
    setMessages((ms) => {
      if (!ms.length || ms[ms.length - 1].role !== "assistant") return ms;
      const copy = ms.slice();
      copy[copy.length - 1] = fn(copy[copy.length - 1]);
      return copy;
    });

  const send = useCallback(
    async (opts: { text?: string; regenerate?: boolean }) => {
      if (busy) return;
      const text = (opts.text ?? "").trim();
      if (!opts.regenerate && !text) return;
      setRequestError(null);
      setNotice(null);
      setBusy(true);
      followRef.current = true;
      const ctl = new AbortController();
      abortRef.current = ctl;
      const sentContext = opts.regenerate ? undefined : context ?? undefined;
      const tempUser: ChatMessage | null = opts.regenerate ? null : { id: `local-${uid()}`, role: "user", text, createdAt: new Date().toISOString(), context: sentContext ? { type: sentContext.type, title: sentContext.title } : undefined };
      const tempAssistant: ChatMessage = { id: `local-${uid()}`, role: "assistant", text: "", createdAt: new Date().toISOString(), status: "streaming", tools: [] };
      setMessages((ms) => {
        let base = ms;
        if (opts.regenerate && base.at(-1)?.role === "assistant") base = base.slice(0, -1);
        return [...base, ...(tempUser ? [tempUser] : []), tempAssistant];
      });
      if (!opts.regenerate) {
        setDraft("");
        setContext(null);
      }
      try {
        const res = await fetch("/api/assistant", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ conversationId: convId ?? undefined, message: opts.regenerate ? undefined : text, context: sentContext, mode: research ? "research" : "data", regenerate: opts.regenerate || undefined }),
          signal: ctl.signal,
        });
        if (!res.ok || !res.body) {
          const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
          throw new Error(body?.error?.message ?? `The assistant answered with HTTP ${res.status}.`);
        }
        await readEvents(res, (e) => {
          switch (e.type) {
            case "conversation":
              setConvId(e.conversation.id);
              if (tempUser) setMessages((ms) => ms.map((m) => (m.id === tempUser.id ? e.userMessage : m)));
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
            case "web":
              updateLast((m) => ({ ...m, webSources: e.sources, webSuggestionsHtml: e.suggestionsHtml ?? m.webSuggestionsHtml }));
              break;
            case "done":
              updateLast(() => e.message);
              break;
            case "error":
              updateLast((m) => e.message_ ?? { ...m, status: "error", error: { code: e.code, message: e.message, retryable: e.retryable } });
              break;
          }
        });
        setNotice(null);
      } catch (err) {
        if (ctl.signal.aborted) {
          updateLast((m) => ({ ...m, status: "stopped" }));
        } else {
          const msg = err instanceof Error ? err.message : "The request failed.";
          setRequestError(msg);
          updateLast((m) => ({ ...m, status: "error", error: { code: "request", message: msg, retryable: true } }));
          if (tempUser && !convId) setDraft(text);
        }
      } finally {
        setBusy(false);
        abortRef.current = null;
        void refreshList();
      }
    },
    [busy, context, convId, refreshList, research],
  );

  // A question handed over from another page ("Ask about this chart") is sent once the assistant is ready.
  useEffect(() => {
    if (!pending || !status?.configured || busy) return;
    const q = pending.question;
    void Promise.resolve().then(() => {
      setPending(null);
      void send({ text: q });
    });
  }, [pending, status, busy, send]);

  const stop = () => abortRef.current?.abort();

  const open = async (id: string) => {
    if (busy) return;
    const r = await fetch(`/api/assistant/conversations/${id}`, { cache: "no-store" });
    if (!r.ok) {
      setRequestError("That conversation has expired.");
      void refreshList();
      return;
    }
    const d = (await r.json()) as ConversationDetail;
    setConvId(d.id);
    setMessages(d.messages);
    setRequestError(null);
  };

  const newConversation = () => {
    if (busy) return;
    setConvId(null);
    setMessages([]);
    setRequestError(null);
    setNotice(null);
  };

  const remove = async (id: string) => {
    if (busy) return;
    await fetch(`/api/assistant/conversations/${id}`, { method: "DELETE" });
    if (id === convId) newConversation();
    void refreshList();
  };

  const configured = status?.configured ?? false;
  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <aside className="order-2 flex flex-col gap-4 lg:order-1 lg:col-span-3" aria-label="Conversations and assistant details">
        <section className="rounded-panel border border-line bg-surface p-3" aria-labelledby="conv-title">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 id="conv-title" className="text-h3 font-semibold">Conversations</h2>
            <Button size="sm" variant="secondary" onClick={newConversation} disabled={busy}>
              <MessageSquarePlus className="h-4 w-4" aria-hidden /> New
            </Button>
          </div>
          {list.length === 0 ? (
            <p className="text-small text-ink-3">None yet. Conversations stay on this server for {status?.limits.conversationHours ?? 20} hours without activity, visible only in this browser.</p>
          ) : (
            <ul className="space-y-1">
              {list.map((c) => (
                <li key={c.id} className={cn("group flex items-center gap-1 rounded-control", c.id === convId && "bg-accent-soft")}>
                  <button type="button" onClick={() => open(c.id)} className="min-w-0 flex-1 px-2 py-1.5 text-left" aria-current={c.id === convId ? "true" : undefined}>
                    <span className="block truncate text-small font-medium text-ink">{c.title}</span>
                    <span className="block text-micro text-ink-3">
                      {c.turns} question{c.turns === 1 ? "" : "s"} · {dateFmt.format(new Date(c.updatedAt))}
                    </span>
                  </button>
                  <button type="button" onClick={() => remove(c.id)} className="rounded p-1.5 text-ink-3 hover:bg-surface-2 hover:text-danger" aria-label={`Delete conversation ${c.title}`}>
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <AssistantFacts status={status} />
      </aside>

      <section aria-labelledby="chat-title" className="order-1 flex min-h-[32rem] flex-col rounded-panel border border-line bg-surface lg:order-2 lg:col-span-9">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
          <div className="flex items-center gap-2.5">
            <AssistantMark />
            <div>
              <h2 id="chat-title" className="text-h3 font-semibold">Climate Intelligence Assistant</h2>
              <p className="text-micro text-ink-3">
                {status ? `Gemini · ${status.model} · answers from this platform's data tools` : statusError ? "Status unavailable" : "Checking connection…"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <KindBadge kind="ai_interpretation" />
            {messages.length > 0 && convId && (
              <Button size="sm" variant="ghost" onClick={() => remove(convId)} disabled={busy}>
                <Trash2 className="h-4 w-4" aria-hidden /> Clear
              </Button>
            )}
          </div>
        </header>

        <div ref={scrollRef} className="max-h-[70vh] min-h-[22rem] flex-1 overflow-y-auto p-4" onScroll={(e) => {
          const el = e.currentTarget;
          followRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }} aria-live="polite" aria-busy={busy}>
          {status && !configured && <SetupNotice />}
          {statusError && <p className="rounded-control border border-danger/40 bg-danger-soft p-3 text-small text-danger">The assistant status could not be loaded. Reload the page to try again.</p>}
          {messages.length === 0 && (status?.configured || !status) && <Suggestions disabled={!configured || busy} onPick={(q) => send({ text: q })} />}
          <ol className="space-y-5">
            {messages.map((m) => (
              <li key={m.id}>
                {m.role === "user" ? (
                  <UserBubble m={m} />
                ) : (
                  <AnswerPanel m={m} canRegenerate={!busy && m === lastAssistant && !!convId && m.status !== "streaming"} onRegenerate={() => send({ regenerate: true })} onRetry={() => send({ regenerate: true })} />
                )}
              </li>
            ))}
          </ol>
          {notice && (
            <p className="mt-3 flex items-center gap-2 text-small text-ink-3" role="status">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {notice}
            </p>
          )}
          <div ref={endRef} />
        </div>

        <form
          className="border-t border-line p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void send({ text: draft });
          }}
        >
          {requestError && (
            <p className="mb-2 rounded-control border border-danger/40 bg-danger-soft px-2.5 py-1.5 text-small text-danger" role="alert">
              {requestError}
            </p>
          )}
          {context && (
            <div className="mb-2 flex items-center gap-2 rounded-control border border-line bg-surface-2 px-2.5 py-1.5 text-small">
              <span className="font-medium text-ink-2">Asking about:</span>
              <span className="min-w-0 flex-1 truncate text-ink">{context.title}</span>
              <button type="button" onClick={() => setContext(null)} className="rounded p-0.5 text-ink-3 hover:text-ink" aria-label="Remove the attached context">
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
          )}
          <label htmlFor="composer" className="sr-only">Your question</label>
          <div className="flex items-end gap-2">
            <textarea
              id="composer"
              rows={2}
              value={draft}
              maxLength={status?.limits.maxMessageChars ?? 2000}
              disabled={!configured}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void send({ text: draft });
                }
              }}
              placeholder={configured ? "Ask about climate data, a place, a chart or a method" : "The assistant is not connected yet"}
              className="min-h-[2.75rem] min-w-0 flex-1 resize-y rounded-control border border-line-strong bg-surface-2 px-2.5 py-2 text-body placeholder:text-ink-3 disabled:cursor-not-allowed"
              aria-describedby="composer-note"
            />
            {busy ? (
              <Button variant="secondary" onClick={stop} aria-label="Stop generating">
                <Square className="h-4 w-4" aria-hidden /> Stop
              </Button>
            ) : (
              <Button type="submit" variant="primary" disabled={!configured || !draft.trim()}>
                <Send className="h-4 w-4" aria-hidden /> Ask
              </Button>
            )}
          </div>
          <div id="composer-note" className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-micro text-ink-3">
            <span>Enter to send, Shift+Enter for a new line. Don&apos;t include personal or confidential information.</span>
            {status?.webResearch && (
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={research} onChange={(e) => setResearch(e.target.checked)} />
                <Globe2 className="h-3.5 w-3.5" aria-hidden /> Web research (Google Search, billed)
              </label>
            )}
          </div>
        </form>
      </section>
    </div>
  );
}

function AssistantMark() {
  return (
    <span className="grid h-9 w-9 place-items-center rounded-full bg-kind-ai/15 text-kind-ai" aria-hidden>
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6">
        <circle cx="12" cy="12" r="8.5" />
        <path d="M3.8 9.5c3 1.6 5.4 1.6 8.2 0s5.2-1.6 8.2 0M3.8 14.5c3 1.6 5.4 1.6 8.2 0s5.2-1.6 8.2 0" />
        <path d="M12 3.5v17" strokeDasharray="1.5 2" />
      </svg>
    </span>
  );
}

function SetupNotice() {
  return (
    <div className="mb-4 rounded-panel border border-warning/50 bg-warning-soft p-4 text-small text-ink-2" role="status">
      <p className="flex items-center gap-2 font-semibold text-ink">
        <AlertTriangle className="h-4 w-4" aria-hidden /> Gemini is not connected on this server
      </p>
      <p className="mt-1.5">The assistant gives no answers without a real model: nothing here is simulated. To connect it:</p>
      <ol className="mt-1.5 list-decimal space-y-1 pl-5">
        <li>Create a key at Google AI Studio (aistudio.google.com/apikey).</li>
        <li>Put <code className="font-mono">GEMINI_API_KEY=your-key</code> in <code className="font-mono">app/.env.local</code>, or in the hosting platform&apos;s environment settings.</li>
        <li>Restart the server. The data tools and map work without it.</li>
      </ol>
    </div>
  );
}

function Suggestions({ disabled, onPick }: { disabled: boolean; onPick: (q: string) => void }) {
  return (
    <div className="mb-4">
      <h3 className="text-body font-semibold text-ink">Try a question</h3>
      <p className="mb-2 text-small text-ink-3">Each one makes Gemini call this platform&apos;s data tools. You can watch every tool run below the answer.</p>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {SUGGESTIONS.map((s) => (
          <li key={s.q}>
            <button type="button" disabled={disabled} onClick={() => onPick(s.q)} className="h-full w-full rounded-control border border-line bg-surface-2 px-3 py-2 text-left hover:border-accent disabled:cursor-not-allowed disabled:opacity-60">
              <span className="block text-small text-ink">{s.q}</span>
              <span className="block text-micro text-ink-3">{s.why}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function UserBubble({ m }: { m: ChatMessage }) {
  return (
    <div className="ml-auto max-w-[85%] rounded-panel bg-accent-soft px-3.5 py-2.5">
      {m.context && <p className="mb-1 text-micro font-medium text-ink-3">About: {m.context.title}</p>}
      <p className="whitespace-pre-wrap text-body text-ink">{m.text}</p>
      <p className="mt-1 text-right text-micro text-ink-3">
        <time dateTime={m.createdAt}>{timeFmt.format(new Date(m.createdAt))}</time>
      </p>
    </div>
  );
}

function ToolLine({ t }: { t: ToolActivity }) {
  return (
    <li className="flex items-start gap-2 text-small">
      {t.status === "running" ? (
        <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-ink-3" aria-hidden />
      ) : t.status === "done" ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-positive" aria-hidden />
      ) : (
        <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden />
      )}
      <span className="min-w-0">
        <span className="text-ink">{t.activity}</span>
        <span className="sr-only">{t.status === "running" ? " (running)" : t.status === "done" ? " (done)" : " (failed)"}</span>
        <span className="ml-1.5 font-mono text-micro text-ink-3">{t.name}</span>
        {t.summary && <span className="block text-micro text-ink-3">{t.status === "error" ? "Failed: " : ""}{t.summary}{t.ms !== undefined ? ` · ${(t.ms / 1000).toFixed(1)} s` : ""}</span>}
      </span>
    </li>
  );
}

function SourceList({ sources }: { sources: SourceRef[] }) {
  if (!sources.length) return null;
  return (
    <div className="mt-3 border-t border-line pt-2.5">
      <h4 className="mb-1.5 text-micro font-semibold uppercase tracking-wide text-ink-3">Data used ({sources.length})</h4>
      <ol className="space-y-1.5">
        {sources.map((s, i) => (
          <li key={`${s.sourceId}-${s.dataset}-${i}`} className="text-small">
            <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-accent hover:text-accent-strong">
              {s.name}
              <ExternalLink className="h-3 w-3" aria-hidden />
            </a>
            {s.dataset && <span className="ml-1.5 font-mono text-micro text-ink-3">{s.dataset}</span>}
            <span className="block text-micro text-ink-3">
              {[s.kind && `Kind: ${s.kind}`, s.period?.from && `Period: ${s.period.from.slice(0, 10)}${s.period.to && s.period.to !== s.period.from ? ` to ${s.period.to.slice(0, 10)}` : ""}`, s.coverage && `Coverage: ${s.coverage}`, s.retrievedAt && `Retrieved ${dateFmt.format(new Date(s.retrievedAt))}`, s.licence]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function AnswerPanel({ m, canRegenerate, onRegenerate, onRetry }: { m: ChatMessage; canRegenerate: boolean; onRegenerate: () => void; onRetry: () => void }) {
  const [copied, setCopied] = useState(false);
  const streaming = m.status === "streaming";
  const copy = async () => {
    const src = (m.sources ?? []).map((s) => `- ${s.name}${s.dataset ? ` (${s.dataset})` : ""}: ${s.url}`).join("\n");
    await navigator.clipboard.writeText(m.text + (src ? `\n\nData used:\n${src}` : ""));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <article className="max-w-full rounded-panel border border-line bg-surface p-3.5" aria-label="Assistant answer">
      <div className="mb-2 flex items-center gap-2">
        <AssistantMark />
        <span className="text-small font-semibold text-ink">Assistant</span>
        <span className="text-micro text-ink-3">
          AI interpretation{m.model ? ` · ${m.model}` : ""} · <time dateTime={m.createdAt}>{timeFmt.format(new Date(m.createdAt))}</time>
        </span>
      </div>
      {(m.tools?.length ?? 0) > 0 && (
        <div className="mb-3 rounded-control border border-line bg-surface-2 px-3 py-2">
          <h4 className="mb-1 text-micro font-semibold uppercase tracking-wide text-ink-3">Data tools</h4>
          <ul className="space-y-1">{m.tools!.map((t) => <ToolLine key={t.id} t={t} />)}</ul>
        </div>
      )}
      {m.text ? (
        <div className={cn(streaming && "after:ml-0.5 after:inline-block after:h-4 after:w-1.5 after:animate-pulse after:bg-kind-ai after:align-middle")}>
          <Markdown text={m.text} />
        </div>
      ) : streaming ? (
        <p className="flex items-center gap-2 text-small text-ink-3">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {m.tools?.some((t) => t.status === "running") ? "Working with the data…" : "Thinking…"}
        </p>
      ) : null}
      {m.status === "stopped" && <p className="mt-2 text-small text-ink-3">Stopped. This partial answer is not used for follow-up questions.</p>}
      {m.error && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-control border border-danger/40 bg-danger-soft px-2.5 py-1.5 text-small text-danger" role="alert">
          <AlertTriangle className="h-4 w-4" aria-hidden /> {m.error.message}
          {m.error.retryable && canRegenerate && (
            <Button size="sm" variant="secondary" onClick={onRetry}>
              <RotateCcw className="h-4 w-4" aria-hidden /> Retry
            </Button>
          )}
        </div>
      )}
      {m.evidence && m.evidence.unmatched.length > 0 && !streaming && (
        <p className="mt-2 text-micro text-ink-3">
          Check before reuse: {m.evidence.unmatched.join(", ")} {m.evidence.unmatched.length === 1 ? "does" : "do"} not match a value returned by the data tools in this answer (derived, background or wrong).
        </p>
      )}
      <SourceList sources={m.sources ?? []} />
      {(m.webSources?.length ?? 0) > 0 && (
        <div className="mt-3 border-t border-line pt-2.5">
          <h4 className="mb-1.5 text-micro font-semibold uppercase tracking-wide text-ink-3">From the web (Google Search, not platform data)</h4>
          <ul className="space-y-1">
            {m.webSources!.map((w) => (
              <li key={w.url} className="text-small">
                <a href={w.url} target="_blank" rel="noopener noreferrer nofollow" className="text-accent hover:text-accent-strong">{w.title}</a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {m.webSuggestionsHtml && <iframe title="Google Search suggestions" sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={m.webSuggestionsHtml} className="mt-2 h-20 w-full rounded-control border border-line" />}
      {!streaming && m.text && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="ghost" onClick={copy}>
            {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />} {copied ? "Copied" : "Copy"}
          </Button>
          {canRegenerate && (
            <Button size="sm" variant="ghost" onClick={onRegenerate}>
              <RotateCcw className="h-4 w-4" aria-hidden /> Regenerate
            </Button>
          )}
          {m.usage && <span className="ml-auto text-micro text-ink-3">{(m.usage.inputTokens ?? 0) + (m.usage.outputTokens ?? 0)} tokens</span>}
        </div>
      )}
    </article>
  );
}

function AssistantFacts({ status }: { status: AssistantStatus | null }) {
  if (!status) return null;
  return (
    <section className="rounded-panel border border-line bg-surface p-3 text-small" aria-labelledby="facts-title">
      <h2 id="facts-title" className="mb-2 text-h3 font-semibold">How it works</h2>
      <dl className="space-y-1.5 text-ink-2">
        <div><dt className="inline font-medium text-ink">Model: </dt><dd className="inline font-mono text-micro">{status.model}</dd>{status.fallbackModel && <dd className="text-micro text-ink-3">Fallback: {status.fallbackModel}</dd>}</div>
        <div><dt className="inline font-medium text-ink">API key on the server: </dt><dd className="inline">{status.configured ? "set" : "not set"}</dd></div>
        <div><dt className="inline font-medium text-ink">Tier: </dt><dd className="inline">{status.tier}</dd></div>
        <div><dt className="inline font-medium text-ink">Web research: </dt><dd className="inline">{status.webResearch ? "available" : "off (paid tier only)"}</dd></div>
      </dl>
      <p className="mt-2 text-micro text-ink-3">{status.privacy}</p>
      <details className="mt-2">
        <summary className="cursor-pointer text-small font-medium text-ink">{status.tools.length} read-only data tools</summary>
        <ul className="mt-1.5 space-y-1">
          {status.tools.map((t) => (
            <li key={t.name}>
              <span className="font-mono text-micro text-ink">{t.name}</span>
              <span className="block text-micro text-ink-3">{t.activity}</span>
            </li>
          ))}
        </ul>
      </details>
      <p className="mt-2 text-micro text-ink-3">
        This server: {status.usage.requests} model calls, {status.usage.inputTokens + status.usage.outputTokens} tokens, {status.usage.rateLimited} rate-limited since {dateFmt.format(new Date(status.usage.since))}. Prompt {status.promptVersion}.
      </p>
    </section>
  );
}
