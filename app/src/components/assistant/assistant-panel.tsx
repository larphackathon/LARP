"use client";

import { useCallback, useEffect, useReducer, useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlertTriangle, BookOpen, EyeOff, Loader2, Mic, MicOff, MessageSquarePlus, RotateCcw, Send, Square, Volume2, VolumeX, X } from "lucide-react";
import { explainFailure, GUIDE_LABEL, pageContext, pageHelp } from "@/ai/guide";
import { GUIDE_MODEL, type AssistantStatus } from "@/ai/messages";
import { useAssistantChat, type ChatMessageWithVoice } from "@/ai/use-chat";
import { initialVoice, robotMood, sendingAudio, sessionActive, STATE_LABEL, voiceReducer } from "@/ai/voice/machine";
import { VoiceSession } from "@/ai/voice/session";
import { Markdown } from "@/app/assistant/markdown";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { SourceList, ToolLine } from "./answer-parts";
import { SaathiRobot } from "./saathi-robot";

/**
 * Saathi's panel: one conversation by text or by voice. A floating panel from 640 px, a bottom
 * sheet on phones. The microphone is opened only by "Start talking"; closing the panel, leaving the
 * page or ending the session releases it. Typed questions use POST /api/assistant (Prompt 1);
 * voice uses a single-use Gemini Live token from /api/assistant/voice/token.
 */

type Language = "auto" | "en" | "ne";

const LANGUAGES: { value: Language; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "en", label: "English" },
  { value: "ne", label: "नेपाली (experimental)" },
];

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });

export default function AssistantPanel({ open, onClose, onHide }: { open: boolean; onClose: () => void; onHide?: () => void }) {
  const pathname = usePathname() ?? "/";
  const help = pageHelp(pathname);
  const chat = useAssistantChat();
  const [voice, dispatch] = useReducer(voiceReducer, initialVoice);
  const [status, setStatus] = useState<AssistantStatus | null>(null);
  const [statusFailed, setStatusFailed] = useState(false);
  const [language, setLanguage] = useState<Language>("auto");
  const [level, setLevel] = useState(0);
  const [draft, setDraft] = useState("");
  const [announce, setAnnounce] = useState("");
  const session = useRef<VoiceSession | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const { voiceTurn, voiceTool, endVoice } = chat;
  const configured = status?.configured ?? false;
  const voiceAvailable = Boolean(status?.voice?.available);
  const active = sessionActive(voice);

  // Status (is Gemini configured, is voice available). Loaded when the panel first opens.
  useEffect(() => {
    let live = true;
    fetch("/api/assistant/status", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<AssistantStatus>) : Promise.reject(new Error(String(r.status)))))
      .then((s) => live && setStatus(s))
      .catch(() => live && setStatusFailed(true));
    return () => {
      live = false;
    };
  }, []);

  const getSession = useCallback(() => {
    if (!session.current) {
      session.current = new VoiceSession({
        dispatch,
        onTranscript: (t) => voiceTurn(t.role, t.text, t.final),
        onTool: (t) => voiceTool(t),
        onLevel: (v) => setLevel(v),
      });
    }
    return session.current;
  }, [voiceTurn, voiceTool]);

  const stopVoice = useCallback(
    (notice?: string) => {
      session.current?.stop(notice);
      endVoice();
    },
    [endVoice],
  );

  // Closing the panel ends voice. Leaving the page or unmounting releases the microphone.
  useEffect(() => {
    if (!open) stopVoice();
  }, [open, stopVoice]);
  useEffect(() => {
    const onHide = () => session.current?.stop();
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      session.current?.stop();
    };
  }, []);
  useEffect(() => {
    if (voice.state === "idle" || voice.state === "error") endVoice();
  }, [voice.state, endVoice]);

  // Escape closes the panel even when focus was lost (a voice button that was pressed is replaced
  // by the next control), but not while another dialog is open on top.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const t = e.target as Node | null;
      const panel = document.getElementById("saathi-panel");
      if (t === document.body || (panel && t && panel.contains(t))) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // The voice buttons swap when a session starts or ends; keep keyboard focus inside the panel.
  const controls = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const a = document.activeElement;
    if (open && (!a || a === document.body)) controls.current?.querySelector<HTMLButtonElement>("button:not([disabled])")?.focus();
  }, [active, open]);

  // Focus the composer when the panel opens.
  useEffect(() => {
    if (open) requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  // Keep the newest message in view.
  const last = chat.messages[chat.messages.length - 1];
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat.messages.length, last?.text, last?.tools?.length]);

  // Tell screen readers when a typed answer finishes (the streaming text itself is not read out).
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !chat.busy) setAnnounce(last?.status === "error" ? "Saathi could not answer." : "Saathi answered.");
    wasBusy.current = chat.busy;
  }, [chat.busy, last?.status]);

  const startVoice = () => {
    // Called from the click itself: the browser asks for the microphone only now.
    void getSession().start({ language, history: chat.history() });
  };

  /** Without Gemini there is nothing to send to: the built-in guide answers instead, labelled as such. */
  const ask = (text: string) => {
    if (status && !configured) chat.askGuide(text, pathname);
    else void chat.send(text, pageContext(pathname));
  };
  const submit = () => {
    const text = draft.trim();
    if (!text || chat.busy) return;
    setDraft("");
    ask(text);
  };
  const guideInstead = () => {
    const q = chat.lastQuestion();
    if (q) chat.askGuide(q, pathname);
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  const live = sendingAudio(voice);
  const mood = robotMood(voice, chat.busy);
  const stateLine = voice.state === "idle" ? (chat.busy ? "Sachet is thinking…" : voice.notice ?? "Ask by typing, or press Start talking.") : voice.notice ?? STATE_LABEL[voice.state];

  return (
    <>
      {/* Phones: a dimmed page behind the sheet; tapping it closes the panel. */}
      <div className={cn("fixed inset-0 z-40 bg-black/40 sm:hidden", !open && "hidden")} aria-hidden="true" onClick={onClose} />
      <div
        id="saathi-panel"
        role="dialog"
        aria-modal="false"
        aria-labelledby="saathi-title"
        aria-describedby="saathi-privacy"
        hidden={!open}
        className={cn(
          "glass-strong fixed z-50 flex flex-col border text-ink shadow-overlay",
          "inset-x-0 bottom-0 max-h-[88dvh] rounded-t-panel",
          "sm:inset-x-auto sm:right-4 sm:bottom-24 sm:h-[min(44rem,calc(100dvh-10rem))] sm:w-[25rem] sm:rounded-panel",
        )}
      >
        <div className="flex justify-center pt-2 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-line-strong" />
        </div>
        <header className="flex items-center gap-3 border-b border-line px-4 py-3">
          <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-kind-ai/15" aria-hidden="true">
            <SaathiRobot variant="head" mood={mood} className="size-8" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="saathi-title" className="text-body font-semibold leading-tight">
              Saathi <span className="font-normal text-ink-3">· Sachet&apos;s assistant</span>
            </h2>
            <p className="text-micro text-ink-3">AI interpretation of Sachet&apos;s data. Check the sources.</p>
          </div>
          <Button size="icon" variant="ghost" onClick={() => { stopVoice(); chat.reset(); }} aria-label="New conversation" title="New conversation" disabled={chat.busy}>
            <MessageSquarePlus className="size-4" aria-hidden="true" />
          </Button>
          {onHide && (
            <Button size="icon" variant="ghost" onClick={onHide} aria-label="Hide Saathi" title="Hide Saathi (bring it back from the small tab)">
              <EyeOff className="size-4" aria-hidden="true" />
            </Button>
          )}
          <Button size="icon" variant="ghost" onClick={onClose} aria-label="Minimise Saathi" title="Minimise">
            <X className="size-4" aria-hidden="true" />
          </Button>
        </header>

        {/* Robot and voice controls */}
        <section aria-label="Voice" className="border-b border-line bg-surface-2 px-3 py-2.5">
          <div className="flex items-center gap-3">
            <SaathiRobot mood={mood} className="h-20 w-16 shrink-0 text-ink" />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-small font-medium" role="status" aria-live="polite">
                {(voice.state === "connecting" || voice.state === "requesting_mic" || voice.state === "thinking") && <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                {stateLine}
              </p>
              {active && (
                <p className="mt-0.5 flex items-center gap-1.5 text-micro text-ink-2">
                  {live ? (
                    <>
                      <span className="inline-block size-2 rounded-full bg-danger" aria-hidden="true" />
                      Microphone on: audio is going to Google Gemini
                    </>
                  ) : voice.muted ? (
                    <>
                      <MicOff className="size-3" aria-hidden="true" /> Microphone muted: nothing is sent
                    </>
                  ) : (
                    <>Microphone open, not yet sending</>
                  )}
                </p>
              )}
              {live && (
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-line" aria-hidden="true">
                  <div className="h-full bg-accent transition-[width] duration-100 motion-reduce:transition-none" style={{ width: `${Math.round(Math.min(1, level * 4) * 100)}%` }} />
                </div>
              )}
            </div>
          </div>

          {voice.state === "error" && voice.error && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-control border border-danger/40 bg-danger-soft px-2.5 py-1.5 text-small text-danger" role="alert">
              <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1">{voice.error.message}</span>
              {voice.error.retryable && voiceAvailable && (
                <Button size="sm" variant="secondary" onClick={startVoice}>
                  <RotateCcw className="size-4" aria-hidden="true" /> Retry
                </Button>
              )}
            </div>
          )}

          <div ref={controls} className="mt-2 flex flex-wrap items-center gap-1.5">
            {!active ? (
              <>
                <Button variant="primary" size="sm" onClick={startVoice} disabled={!voiceAvailable} aria-describedby="saathi-privacy">
                  <Mic className="size-4" aria-hidden="true" /> Start talking
                </Button>
                <label className="ml-auto flex items-center gap-1.5 text-micro text-ink-2">
                  Voice language
                  <select value={language} onChange={(e) => setLanguage(e.target.value as Language)} className="h-8 rounded-control border border-line-strong bg-surface px-1.5 text-small text-ink">
                    {LANGUAGES.map((l) => (
                      <option key={l.value} value={l.value}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            ) : (
              <>
                <Button size="sm" variant="secondary" onClick={() => session.current?.setMuted(!voice.muted)} aria-pressed={voice.muted} disabled={voice.state === "connecting" || voice.state === "requesting_mic"}>
                  {voice.muted ? <MicOff className="size-4" aria-hidden="true" /> : <Mic className="size-4" aria-hidden="true" />} {voice.muted ? "Unmute" : "Mute"}
                </Button>
                <Button size="sm" variant="secondary" onClick={() => session.current?.stopSpeaking()} disabled={voice.state !== "speaking"}>
                  {voice.state === "speaking" ? <VolumeX className="size-4" aria-hidden="true" /> : <Volume2 className="size-4" aria-hidden="true" />} Stop speaking
                </Button>
                <Button size="sm" variant="danger" onClick={() => stopVoice("Voice ended. The microphone is off.")} className="ml-auto">
                  <Square className="size-4" aria-hidden="true" /> End voice
                </Button>
              </>
            )}
          </div>
          {language === "ne" && !active && <p className="mt-1 text-micro text-ink-3">Nepali speech has not been tested with Nepali speakers yet. Gemini chooses the spoken language itself; check answers carefully.</p>}
          <p id="saathi-privacy" className="mt-1.5 text-micro text-ink-3">
            {status && !voiceAvailable
              ? "Voice is not available on this server right now. Typing works."
              : "Voice sends your microphone audio to Google Gemini only while a voice session is on. Sachet does not record or store audio; captions stay in this page until you close it."}
          </p>
        </section>

        {/* Conversation */}
        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4" role="log" aria-live="off" aria-label="Conversation with Saathi">
          {statusFailed && <p className="mb-2 text-small text-ink-3">Could not check whether the assistant is configured. You can still try a question.</p>}
          {status && !configured && (
            <p className="mb-2 rounded-control border border-warning/50 bg-warning-soft px-2.5 py-2 text-small text-ink-2" role="status">
              Gemini is not connected on this server, so Saathi cannot look up data. The built-in guide below still explains how Sachet works. Nothing here is simulated.
            </p>
          )}
          {chat.messages.length === 0 ? (
            <div>
              <p className="text-body">
                <span lang="ne">नमस्ते!</span> I&apos;m Saathi, Sachet&apos;s assistant. I answer from Sachet&apos;s data and say what I don&apos;t know. I can&apos;t send alerts, and I can&apos;t promise that a place or route is safe.
              </p>
              <section aria-labelledby="saathi-here" className="mt-3 rounded-control border border-line bg-surface-2 px-3 py-2.5">
                <h3 id="saathi-here" className="text-small font-semibold">
                  You are on: {help.label}
                </h3>
                <p className="mt-0.5 text-small text-ink-2">{help.what}</p>
                {help.how.length > 0 && (
                  <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-small text-ink-2">
                    {help.how.map((h) => (
                      <li key={h}>{h}</li>
                    ))}
                  </ul>
                )}
              </section>
              <p className="mt-3 text-micro text-ink-3">{status && !configured ? "Ask the built-in guide:" : "Try asking:"}</p>
              <ul className="mt-1 space-y-1.5">
                {help.chips.map((q) => (
                  <li key={q}>
                    <button type="button" disabled={chat.busy} onClick={() => ask(q)} className="w-full rounded-control border border-line bg-surface px-3 py-2 text-left text-small hover:border-accent disabled:cursor-not-allowed disabled:opacity-60">
                      {q}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <ol className="space-y-4">
              {chat.messages.map((m, i) => (
                <li key={m.id}>{m.role === "user" ? <UserLine m={m} /> : <AnswerLine m={m} canRetry={i === chat.messages.length - 1 && !m.voice} onRetry={chat.retry} onGuide={guideInstead} />}</li>
              ))}
            </ol>
          )}
          {chat.notice && <p className="mt-2 text-micro text-ink-3">{chat.notice}</p>}
        </div>
        <p className="sr-only" role="status" aria-live="polite">
          {announce}
        </p>

        {/* Composer */}
        <form
          className="flex items-end gap-2 border-t border-line p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <label htmlFor="saathi-input" className="sr-only">
            Ask Saathi
          </label>
          <textarea
            id="saathi-input"
            ref={inputRef}
            rows={1}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKey}
            maxLength={2000}
            placeholder={status && !configured ? "Ask the built-in guide…" : "Ask Saathi…"}
            className="max-h-32 min-h-10 flex-1 resize-none rounded-control border border-line-strong bg-surface px-3 py-2 text-body text-ink placeholder:text-ink-3 focus-visible:border-accent"
          />
          {chat.busy ? (
            <Button type="button" variant="secondary" size="icon" onClick={chat.stop} aria-label="Stop the answer">
              <Square className="size-4" aria-hidden="true" />
            </Button>
          ) : (
            <Button type="submit" variant="primary" size="icon" aria-label="Send" disabled={!draft.trim()}>
              <Send className="size-4" aria-hidden="true" />
            </Button>
          )}
        </form>
      </div>
    </>
  );
}

function UserLine({ m }: { m: ChatMessageWithVoice }) {
  return (
    <div className="message-enter ml-auto max-w-[85%] rounded-panel rounded-br-[4px] bg-accent px-4 py-2.5 text-on-accent shadow-card">
      <p className="whitespace-pre-wrap text-small">{m.text}</p>
      <p className="mt-1 text-right text-micro">
        {m.voice ? "Spoken (caption) · " : ""}
        <time dateTime={m.createdAt}>{timeFmt.format(new Date(m.createdAt))}</time>
      </p>
    </div>
  );
}

function TypingDots() {
  return (
    <span className="inline-flex items-center gap-1" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <span key={i} className="size-1.5 rounded-full bg-ink-3 motion-safe:animate-bounce" style={{ animationDelay: `${i * 120}ms` }} />
      ))}
    </span>
  );
}

function AnswerLine({ m, canRetry, onRetry, onGuide }: { m: ChatMessageWithVoice; canRetry: boolean; onRetry: () => void; onGuide: () => void }) {
  const streaming = m.status === "streaming";
  const guide = m.model === GUIDE_MODEL;
  return (
    <article className="message-enter mr-6 rounded-panel rounded-bl-[4px] border border-line bg-surface-2 px-4 py-3" aria-label={m.voice ? "Saathi's spoken answer" : "Saathi's answer"}>
      <p className="mb-1 text-micro text-ink-3">
        {guide ? `Saathi · ${GUIDE_LABEL}` : `Saathi · AI interpretation${m.voice ? " · spoken (caption)" : m.model ? ` · ${m.model}` : ""}`} · <time dateTime={m.createdAt}>{timeFmt.format(new Date(m.createdAt))}</time>
      </p>
      {(m.tools?.length ?? 0) > 0 && <ul className="mb-2 space-y-1">{m.tools!.map((t) => <ToolLine key={t.id} t={t} />)}</ul>}
      {m.text ? (
        m.voice ? <p className="whitespace-pre-wrap text-small">{m.text}</p> : <Markdown text={m.text} />
      ) : streaming ? (
        <p className="flex items-center gap-2 text-small text-ink-3" role="status">
          <TypingDots /> Saathi is thinking…
        </p>
      ) : null}
      {m.status === "stopped" && !m.voice && <p className="mt-1 text-micro text-ink-3">Stopped.</p>}
      {guide && (m.links?.length ?? 0) > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {m.links!.map((l) => (
            <li key={l.href}>
              <Link href={l.href} className="inline-flex items-center rounded-control border border-line-strong px-2 py-1 text-small font-medium text-accent hover:bg-surface-2">
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {m.error && <FailureNote error={m.error} canRetry={canRetry} onRetry={onRetry} onGuide={onGuide} />}
      <SourceList sources={m.sources ?? []} />
    </article>
  );
}

/** Says what went wrong in plain words, what to do, and offers the built-in guide when the AI cannot answer. */
function FailureNote({ error, canRetry, onRetry, onGuide }: { error: { code: string; message: string; retryable: boolean }; canRetry: boolean; onRetry: () => void; onGuide: () => void }) {
  const why = explainFailure(error.code);
  return (
    <div className="mt-2 rounded-control border border-danger/40 bg-danger-soft px-2.5 py-2 text-small text-danger" role="alert">
      <p className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1">{error.message}</span>
      </p>
      <p className="mt-1 pl-6 text-ink-2">
        {why.why} {why.next}
      </p>
      {canRetry && (
        <div className="mt-2 flex flex-wrap gap-1.5 pl-6">
          {error.retryable && (
            <Button size="sm" variant="secondary" onClick={onRetry}>
              <RotateCcw className="size-4" aria-hidden="true" /> Retry
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={onGuide}>
            <BookOpen className="size-4" aria-hidden="true" /> Ask the built-in guide
          </Button>
        </div>
      )}
    </div>
  );
}
