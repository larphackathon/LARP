import type { SourceRef } from "../types";
import { base64PcmToFloat32, level, pcm16ToBase64, toPcm16 } from "./audio";
import { readLiveMessage, type LiveCall } from "./live-messages";
import type { VoiceError, VoiceEvent } from "./machine";

/**
 * One voice conversation with Saathi in the browser (Gemini Live API).
 *
 * Flow, all after the person presses "Start talking": ask for the microphone → get a single-use
 * token from /api/assistant/voice/token (the permanent key never reaches the browser) → open the
 * Live session with the SDK, loaded only now → stream 16 kHz PCM while not muted → play the model's
 * 24 kHz PCM in order → run read-only tool calls through /api/assistant/voice/tool.
 *
 * Nothing is recorded or stored: audio exists only in memory while it is captured and played.
 * stop() releases the microphone, both audio contexts and the connection, and is safe to call twice.
 */

export interface VoiceToken {
  token: string;
  model: string;
  apiVersion: string;
  expiresAt: string;
  connectBy: string;
  idleMs: number;
}

export interface VoiceTranscript {
  role: "user" | "assistant";
  text: string;
  final: boolean;
}

export interface VoiceToolActivity {
  id: string;
  name: string;
  activity: string;
  status: "running" | "done" | "error";
  summary?: string;
  sources?: SourceRef[];
}

/** The parts of the Live SDK session this class uses (narrow, so tests can supply a fake). */
export interface LiveSessionLike {
  sendRealtimeInput(params: { audio?: { data: string; mimeType: string }; audioStreamEnd?: boolean }): void;
  sendToolResponse(params: { functionResponses: { id: string; name: string; response: Record<string, unknown> }[] }): void;
  close(): void;
}

export interface LiveCallbacksLike {
  onopen?: () => void;
  onmessage: (m: unknown) => void;
  onerror?: (e: unknown) => void;
  onclose?: (e: { code?: number; reason?: string }) => void;
}

export type LiveConnect = (opts: { token: VoiceToken; resumeHandle: string | null; callbacks: LiveCallbacksLike }) => Promise<LiveSessionLike>;

export interface VoiceSessionDeps {
  dispatch: (e: VoiceEvent) => void;
  onTranscript: (t: VoiceTranscript) => void;
  onTool: (t: VoiceToolActivity) => void;
  onLevel?: (v: number) => void;
  fetchImpl?: typeof fetch;
  connect?: LiveConnect;
  getUserMedia?: (c: MediaStreamConstraints) => Promise<MediaStream>;
  createAudioContext?: () => AudioContext;
  workletUrl?: string;
}

const RECONNECT_LIMIT = 2;

/** The default connection: the @google/genai browser build, loaded only when voice starts. */
export const sdkConnect: LiveConnect = async ({ token, resumeHandle, callbacks }) => {
  const { GoogleGenAI, Modality } = await import("@google/genai");
  const ai = new GoogleGenAI({ apiKey: token.token, httpOptions: { apiVersion: token.apiVersion } });
  const session = await ai.live.connect({
    model: token.model,
    // The token locks the real configuration on the server; these match it and are ignored if different.
    config: { responseModalities: [Modality.AUDIO], sessionResumption: resumeHandle ? { handle: resumeHandle } : {} },
    callbacks: {
      onopen: callbacks.onopen,
      onmessage: (m) => callbacks.onmessage(m),
      onerror: (e) => callbacks.onerror?.(e),
      onclose: (e) => callbacks.onclose?.({ code: e?.code, reason: e?.reason }),
    },
  });
  return session as unknown as LiveSessionLike;
};

function friendly(status: number, body: { error?: { code?: string; message?: string } } | null): VoiceError {
  const code = body?.error?.code ?? `http_${status}`;
  if (status === 429) return { code, retryable: true, message: body?.error?.message ?? "Sachet is temporarily busy. Please try again in a minute, or type your question." };
  if (status === 503) return { code, retryable: false, message: body?.error?.message ?? "Voice is not available right now. You can type your question." };
  if (status === 403) return { code, retryable: false, message: "Voice could not start from this page. Reload Sachet and try again." };
  return { code, retryable: true, message: body?.error?.message ?? "Voice could not start. Please try again, or type your question." };
}

export class VoiceSession {
  private d: Required<Omit<VoiceSessionDeps, "onLevel">> & Pick<VoiceSessionDeps, "onLevel">;
  private stream: MediaStream | null = null;
  private captureCtx: AudioContext | null = null;
  private playCtx: AudioContext | null = null;
  private worklet: AudioWorkletNode | null = null;
  private live: LiveSessionLike | null = null;
  private token: VoiceToken | null = null;
  private resumeHandle: string | null = null;
  private reconnects = 0;
  private stopped = false;
  private muted = false;
  private ready = false;
  private sources = new Set<AudioBufferSourceNode>();
  private playAt = 0;
  private speaking = false;
  private turnDone = false;
  /** After the person stops Saathi mid-answer, the rest of that answer's audio is dropped. */
  private dropTurn = false;
  private userText = "";
  private modelText = "";
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private endTimer: ReturnType<typeof setTimeout> | null = null;
  private generation = 0;

  constructor(deps: VoiceSessionDeps) {
    this.d = {
      fetchImpl: (...a) => fetch(...a),
      connect: sdkConnect,
      getUserMedia: (c) => navigator.mediaDevices.getUserMedia(c),
      createAudioContext: () => new AudioContext(),
      workletUrl: "/assistant/pcm-capture.worklet.js",
      ...deps,
    } as VoiceSession["d"];
  }

  /** Must be called from a click or key press (browsers only allow audio after a gesture). */
  async start(opts: { language: "auto" | "en" | "ne"; history: { role: "user" | "assistant"; text: string }[] }) {
    const gen = ++this.generation;
    this.stopped = false;
    this.d.dispatch({ type: "START" });
    // Create both contexts inside the gesture so mobile browsers let them play.
    try {
      this.captureCtx = this.d.createAudioContext();
      this.playCtx = this.d.createAudioContext();
      void this.playCtx.resume?.();
    } catch {
      return this.fail({ code: "audio_unavailable", message: "This browser cannot play or record audio here. You can type your question.", retryable: false });
    }

    try {
      this.stream = await this.d.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      const name = (e as { name?: string })?.name ?? "";
      this.release();
      if (gen !== this.generation) return;
      if (name === "NotFoundError" || name === "OverconstrainedError") return this.fail({ code: "mic_missing", message: "No microphone was found. You can type your question.", retryable: true });
      this.d.dispatch({ type: "MIC_DENIED" });
      return;
    }
    if (this.stopped || gen !== this.generation) return this.release();
    this.d.dispatch({ type: "MIC_GRANTED" });

    try {
      const res = await this.d.fetchImpl("/api/assistant/voice/token", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ language: opts.language, history: opts.history.length ? opts.history : undefined }) });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
        return this.fail(friendly(res.status, body));
      }
      this.token = (await res.json()) as VoiceToken;
    } catch {
      return this.fail({ code: "offline", message: "Sachet could not reach its server. Check your connection and try again.", retryable: true });
    }
    if (this.stopped || gen !== this.generation) return this.release();

    try {
      await this.open(gen);
    } catch {
      return this.fail({ code: "connect_failed", message: "Could not connect to Gemini's voice service. Please try again, or type your question.", retryable: true });
    }
    if (this.stopped || gen !== this.generation) return this.release();
    const token = this.token;
    try {
      await this.startCapture();
    } catch {
      if (gen === this.generation && !this.stopped) this.fail({ code: "audio_unavailable", message: "The microphone could not be read in this browser. You can type your question.", retryable: false });
      return;
    }
    // Stopped or restarted while the capture module loaded: release() has already cleaned up.
    if (this.stopped || gen !== this.generation || !token) return;
    this.d.dispatch({ type: "CONNECTED" });
    const end = Date.parse(token.expiresAt) - Date.now() - 20_000;
    this.endTimer = setTimeout(() => this.stop("Voice sessions last up to 14 minutes. Press Start talking to continue."), Math.max(10_000, end));
    this.bumpIdle();
  }

  private async open(gen: number) {
    this.ready = false;
    let resolveReady!: () => void;
    let rejectReady!: (e: unknown) => void;
    const setup = new Promise<void>((res, rej) => {
      resolveReady = res;
      rejectReady = rej;
    });
    const timer = setTimeout(() => rejectReady(new Error("setup_timeout")), 15_000);
    this.live = await this.d.connect({
      token: this.token!,
      resumeHandle: this.resumeHandle,
      callbacks: {
        onmessage: (m) => {
          if (gen !== this.generation) return;
          const a = readLiveMessage(m);
          if (a.setupComplete && !this.ready) {
            this.ready = true;
            clearTimeout(timer);
            resolveReady();
          }
          this.handle(a);
        },
        onerror: () => {
          if (!this.ready) rejectReady(new Error("connect_error"));
        },
        onclose: (e) => {
          clearTimeout(timer);
          if (!this.ready) rejectReady(new Error(`closed_${e?.code ?? ""}`));
          else if (gen === this.generation) void this.closed(gen, e);
        },
      },
    });
    await setup;
    // On a resume the microphone is already streaming; on a first connect start() reports CONNECTED
    // once capture runs, so the robot never shows "Listening" before audio can be sent.
    if (this.worklet) this.d.dispatch({ type: "CONNECTED" });
  }

  /** The server closed the connection: resume once or twice with the saved handle, otherwise report it. */
  private async closed(gen: number, e: { code?: number; reason?: string }) {
    if (this.stopped) return;
    this.live = null;
    this.flushPlayback();
    const reason = (e?.reason ?? "").toLowerCase();
    const expired = Date.parse(this.token?.expiresAt ?? "") <= Date.now() + 5_000;
    if (reason.includes("quota") || reason.includes("resource_exhausted")) {
      return this.fail({ code: "quota", message: "Gemini's voice limit for this key was reached. Please try again later, or type your question.", retryable: true });
    }
    if (this.resumeHandle && !expired && this.reconnects < RECONNECT_LIMIT) {
      this.reconnects++;
      this.d.dispatch({ type: "RECONNECTING" });
      try {
        await this.open(gen);
        return;
      } catch {
        /* fall through to the error */
      }
    }
    this.fail({ code: "disconnected", message: expired ? "The voice session reached its time limit. Press Start talking to begin a new one." : "The voice connection was lost. Press Retry, or type your question.", retryable: true });
  }

  private async startCapture() {
    const ctx = this.captureCtx!;
    await ctx.audioWorklet.addModule(this.d.workletUrl);
    if (this.stopped || !this.stream) return;
    const src = ctx.createMediaStreamSource(this.stream!);
    const node = new AudioWorkletNode(ctx, "pcm-capture");
    const sink = ctx.createGain();
    sink.gain.value = 0;
    src.connect(node).connect(sink).connect(ctx.destination);
    this.worklet = node;
    let pending: Int16Array[] = [];
    let pendingLen = 0;
    node.port.onmessage = (ev: MessageEvent<Float32Array>) => {
      if (this.stopped) return;
      const frame = ev.data;
      this.d.onLevel?.(this.muted ? 0 : level(frame));
      if (this.muted || !this.live || !this.ready) return;
      const pcm = toPcm16(frame, ctx.sampleRate);
      pending.push(pcm);
      pendingLen += pcm.length;
      // About 100 ms per message keeps latency low without flooding the socket.
      if (pendingLen >= 1600) {
        const all = new Int16Array(pendingLen);
        let o = 0;
        for (const p of pending) {
          all.set(p, o);
          o += p.length;
        }
        pending = [];
        pendingLen = 0;
        try {
          this.live.sendRealtimeInput({ audio: { data: pcm16ToBase64(all), mimeType: "audio/pcm;rate=16000" } });
        } catch {
          /* the close handler reports a dead connection */
        }
      }
    };
  }

  private handle(a: ReturnType<typeof readLiveMessage>) {
    if (a.inputText) {
      // The person is speaking: a new turn. Barge-in over Saathi's speech arrives as `interrupted`.
      this.dropTurn = false;
      this.userText += a.inputText;
      this.d.onTranscript({ role: "user", text: this.userText, final: false });
      this.bumpIdle();
    }
    if (a.interrupted) {
      this.flushPlayback();
      this.finishModelText();
      this.d.dispatch({ type: "INTERRUPTED" });
      setTimeout(() => this.d.dispatch({ type: "SETTLED" }), 250);
    }
    if (a.toolCalls.length) {
      this.finishUserText();
      this.d.dispatch({ type: "MODEL_WORKING", notice: "Checking Sachet's data…" });
      void this.runTools(a.toolCalls);
    }
    if (a.outputText && !this.dropTurn) {
      this.finishUserText();
      this.modelText += a.outputText;
      this.d.onTranscript({ role: "assistant", text: this.modelText, final: false });
    }
    if (a.audio.length && !this.dropTurn) {
      this.finishUserText();
      for (const chunk of a.audio) this.play(chunk.data, chunk.rate);
    }
    if (a.resumeHandle) this.resumeHandle = a.resumeHandle;
    if (a.turnComplete) {
      this.turnDone = true;
      this.dropTurn = false;
      this.finishUserText();
      this.finishModelText();
      if (!this.sources.size) this.done();
      this.bumpIdle();
    }
    // goAway: the server will close soon; the close handler resumes with the saved handle.
  }

  private finishUserText() {
    if (!this.userText) return;
    this.d.onTranscript({ role: "user", text: this.userText, final: true });
    this.userText = "";
    this.turnDone = false;
    this.d.dispatch({ type: "MODEL_WORKING" });
  }

  private finishModelText() {
    if (!this.modelText) return;
    this.d.onTranscript({ role: "assistant", text: this.modelText, final: true });
    this.modelText = "";
  }

  private play(b64: string, rate: number) {
    const ctx = this.playCtx;
    if (!ctx || this.stopped) return;
    const samples = base64PcmToFloat32(b64);
    if (!samples.length) return;
    const buf = ctx.createBuffer(1, samples.length, rate);
    buf.getChannelData(0).set(samples);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    const at = Math.max(ctx.currentTime + 0.02, this.playAt);
    this.playAt = at + buf.duration;
    this.sources.add(src);
    src.onended = () => {
      this.sources.delete(src);
      if (!this.sources.size && this.turnDone) this.done();
    };
    src.start(at);
    if (!this.speaking) {
      this.speaking = true;
      this.d.dispatch({ type: "AUDIO_STARTED" });
    }
  }

  private done() {
    this.speaking = false;
    this.turnDone = false;
    this.playAt = 0;
    this.d.dispatch({ type: "PLAYBACK_DONE" });
  }

  private flushPlayback() {
    for (const s of this.sources) {
      try {
        s.onended = null;
        s.stop();
      } catch {
        /* already stopped */
      }
    }
    this.sources.clear();
    this.playAt = 0;
    this.speaking = false;
  }

  /** The person pressed "Stop speaking": silence Saathi now and drop the rest of this answer. */
  stopSpeaking() {
    if (!this.speaking && !this.sources.size) return;
    this.flushPlayback();
    this.dropTurn = true;
    this.finishModelText();
    this.d.dispatch({ type: "INTERRUPTED" });
    setTimeout(() => this.d.dispatch({ type: "SETTLED" }), 250);
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    this.d.dispatch({ type: "MUTE", muted });
    if (muted && this.live && this.ready) {
      try {
        this.live.sendRealtimeInput({ audioStreamEnd: true });
      } catch {
        /* ignore */
      }
    }
  }

  private async runTools(calls: LiveCall[]) {
    const live = this.live;
    const responses: { id: string; name: string; response: Record<string, unknown> }[] = [];
    for (const c of calls) {
      const act: VoiceToolActivity = { id: c.id || `${c.name}-${Date.now()}`, name: c.name, activity: "Checking Sachet's data", status: "running" };
      this.d.onTool({ ...act });
      try {
        const res = await this.d.fetchImpl("/api/assistant/voice/tool", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: c.name, arguments: c.args }) });
        const body = (await res.json().catch(() => null)) as { ok?: boolean; activity?: string; summary?: string; result?: string; sources?: SourceRef[]; error?: { message?: string } } | null;
        if (!res.ok || !body?.result) {
          const msg = body?.error?.message ?? "The data look-up failed.";
          responses.push({ id: c.id, name: c.name, response: { error: { status: "error", message: msg } } });
          this.d.onTool({ ...act, status: "error", summary: msg });
          continue;
        }
        let parsed: unknown = body.result;
        try {
          parsed = JSON.parse(body.result);
        } catch {
          /* keep text */
        }
        responses.push({ id: c.id, name: c.name, response: body.ok ? { output: parsed } : { error: parsed } });
        this.d.onTool({ ...act, activity: body.activity ?? act.activity, status: body.ok ? "done" : "error", summary: body.summary, sources: body.sources });
      } catch {
        responses.push({ id: c.id, name: c.name, response: { error: { status: "error", message: "Sachet's server could not be reached." } } });
        this.d.onTool({ ...act, status: "error", summary: "Sachet's server could not be reached." });
      }
    }
    if (this.stopped || live !== this.live || !this.live) return;
    try {
      this.live.sendToolResponse({ functionResponses: responses });
    } catch {
      /* the close handler reports a dead connection */
    }
  }

  private bumpIdle() {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    const ms = this.token?.idleMs ?? 180_000;
    this.idleTimer = setTimeout(() => this.stop("Voice ended after a few quiet minutes. Press Start talking to continue."), ms);
  }

  private fail(error: VoiceError) {
    this.release();
    this.d.dispatch({ type: "ERROR", error });
  }

  /** Ends the conversation and releases the microphone, audio and connection. */
  stop(notice?: string) {
    if (this.stopped) return;
    this.generation++;
    this.release();
    this.d.dispatch({ type: "STOP", notice });
  }

  private release() {
    this.stopped = true;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    if (this.endTimer) clearTimeout(this.endTimer);
    this.idleTimer = this.endTimer = null;
    this.finishUserText();
    this.finishModelText();
    this.flushPlayback();
    try {
      this.live?.close();
    } catch {
      /* already closed */
    }
    this.live = null;
    this.ready = false;
    if (this.worklet) {
      this.worklet.port.onmessage = null;
      try {
        this.worklet.disconnect();
      } catch {
        /* ignore */
      }
    }
    this.worklet = null;
    for (const t of this.stream?.getTracks() ?? []) t.stop();
    this.stream = null;
    void this.captureCtx?.close?.().catch(() => {});
    void this.playCtx?.close?.().catch(() => {});
    this.captureCtx = this.playCtx = null;
    this.token = null;
    this.resumeHandle = null;
    this.reconnects = 0;
    this.d.onLevel?.(0);
  }

  /** For tests and the panel: whether the microphone is still held. */
  get holdsMicrophone() {
    return Boolean(this.stream);
  }
}
