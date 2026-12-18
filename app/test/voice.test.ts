import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { base64PcmToFloat32, base64ToBytes, bytesToBase64, level, pcm16ToBase64, toPcm16 } from "@/ai/voice/audio";
import { readLiveMessage } from "@/ai/voice/live-messages";
import { initialVoice, robotMood, sendingAudio, sessionActive, voiceReducer, type VoiceContext, type VoiceEvent } from "@/ai/voice/machine";
import { VoiceSession, type LiveCallbacksLike, type LiveConnect, type VoiceToken } from "@/ai/voice/session";

/**
 * Saathi's voice assistant (Prompt 2). No microphone, no audio device and no live Gemini call:
 * the browser APIs and the Live connection are fakes, and the token minter is replaced, so these
 * tests check our code, not Google's service. The live service itself is not verified here.
 */

// ---------------------------------------------------------------- state machine

const run = (events: VoiceEvent[], from: VoiceContext = initialVoice) => events.reduce(voiceReducer, from);

describe("voice state machine", () => {
  it("goes idle → requesting_mic → connecting → listening → thinking → speaking → listening", () => {
    const states: string[] = [];
    let c = initialVoice;
    for (const e of [{ type: "START" }, { type: "MIC_GRANTED" }, { type: "CONNECTED" }, { type: "MODEL_WORKING" }, { type: "AUDIO_STARTED" }, { type: "PLAYBACK_DONE" }] as VoiceEvent[]) {
      c = voiceReducer(c, e);
      states.push(c.state);
    }
    expect(states).toEqual(["requesting_mic", "connecting", "listening", "thinking", "speaking", "listening"]);
  });

  it("handles barge-in: speaking → interrupted → listening", () => {
    const c = run([{ type: "START" }, { type: "MIC_GRANTED" }, { type: "CONNECTED" }, { type: "AUDIO_STARTED" }, { type: "INTERRUPTED" }]);
    expect(c.state).toBe("interrupted");
    expect(voiceReducer(c, { type: "SETTLED" }).state).toBe("listening");
  });

  it("reports a denied microphone as a retryable error and STOP returns to idle", () => {
    const c = run([{ type: "START" }, { type: "MIC_DENIED" }]);
    expect(c.state).toBe("error");
    expect(c.error).toMatchObject({ code: "mic_denied", retryable: true });
    expect(run([{ type: "STOP" }], c)).toEqual({ ...initialVoice, notice: null });
    // Retry from the error state starts again.
    expect(voiceReducer(c, { type: "START" }).state).toBe("requesting_mic");
  });

  it("ignores events that do not fit the current state", () => {
    expect(voiceReducer(initialVoice, { type: "CONNECTED" })).toBe(initialVoice);
    expect(voiceReducer(initialVoice, { type: "AUDIO_STARTED" })).toBe(initialVoice);
    const speaking = run([{ type: "START" }, { type: "MIC_GRANTED" }, { type: "CONNECTED" }, { type: "AUDIO_STARTED" }]);
    expect(voiceReducer(speaking, { type: "START" })).toBe(speaking);
  });

  it("sends audio only while a session listens and is not muted", () => {
    const listening = run([{ type: "START" }, { type: "MIC_GRANTED" }, { type: "CONNECTED" }]);
    expect(sendingAudio(listening)).toBe(true);
    expect(sendingAudio(voiceReducer(listening, { type: "MUTE", muted: true }))).toBe(false);
    expect(sendingAudio(run([{ type: "START" }]))).toBe(false);
    expect(sessionActive(run([{ type: "START" }]))).toBe(true);
    expect(sessionActive(initialVoice)).toBe(false);
  });

  it("maps states to the robot's mood, so it never looks like it listens when it does not", () => {
    expect(robotMood(initialVoice)).toBe("idle");
    expect(robotMood(initialVoice, true)).toBe("thinking");
    expect(robotMood(run([{ type: "START" }, { type: "MIC_GRANTED" }, { type: "CONNECTED" }]))).toBe("listening");
    expect(robotMood(run([{ type: "START" }, { type: "MIC_GRANTED" }, { type: "CONNECTED" }, { type: "AUDIO_STARTED" }]))).toBe("speaking");
    expect(robotMood(run([{ type: "START" }, { type: "MIC_DENIED" }]))).toBe("error");
  });
});

// ---------------------------------------------------------------- audio helpers

describe("audio helpers", () => {
  it("downsamples 48 kHz float audio to 16 kHz 16-bit PCM", () => {
    const input = new Float32Array(4800).fill(0.5);
    const out = toPcm16(input, 48_000);
    expect(out.length).toBe(1600);
    expect(out[0]).toBeCloseTo(0.5 * 32767, -1);
  });

  it("clips values outside -1..1", () => {
    const out = toPcm16(new Float32Array([2, -2]), 16_000);
    expect(Array.from(out)).toEqual([32767, -32768]);
  });

  it("round-trips PCM through base64", () => {
    const pcm = new Int16Array([0, 1000, -1000, 32767, -32768]);
    const floats = base64PcmToFloat32(pcm16ToBase64(pcm));
    expect(floats.length).toBe(5);
    expect(floats[1]).toBeCloseTo(1000 / 32768, 4);
    expect(floats[4]).toBe(-1);
    const bytes = new Uint8Array([0, 255, 7, 128]);
    expect(Array.from(base64ToBytes(bytesToBase64(bytes)))).toEqual([0, 255, 7, 128]);
  });

  it("measures a level of 0 for silence", () => {
    expect(level(new Float32Array(100))).toBe(0);
    expect(level(new Float32Array(100).fill(0.5))).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------- Live messages

describe("Live API message reader", () => {
  it("reads every part of a message", () => {
    const a = readLiveMessage({
      serverContent: {
        modelTurn: { parts: [{ inlineData: { data: "AAA=", mimeType: "audio/pcm;rate=24000" } }, { text: "ignored" }, { inlineData: { data: "BBB=", mimeType: "audio/pcm" } }] },
        outputTranscription: { text: "Namaste" },
        inputTranscription: { text: "hello" },
        turnComplete: true,
      },
      sessionResumptionUpdate: { newHandle: "h1", resumable: true },
    });
    expect(a.audio).toEqual([{ data: "AAA=", rate: 24000 }, { data: "BBB=", rate: 24000 }]);
    expect(a.outputText).toBe("Namaste");
    expect(a.inputText).toBe("hello");
    expect(a.turnComplete).toBe(true);
    expect(a.resumeHandle).toBe("h1");
  });

  it("reads interruptions, tool calls, goAway and setup", () => {
    expect(readLiveMessage({ serverContent: { interrupted: true } }).interrupted).toBe(true);
    expect(readLiveMessage({ toolCall: { functionCalls: [{ id: "c1", name: "sachet_feed_health", args: {} }] } }).toolCalls).toEqual([{ id: "c1", name: "sachet_feed_health", args: {} }]);
    expect(readLiveMessage({ goAway: { timeLeft: "12s" } }).goAwayS).toBe(12);
    expect(readLiveMessage({ setupComplete: {} }).setupComplete).toBe(true);
    expect(readLiveMessage({ sessionResumptionUpdate: { newHandle: "x", resumable: false } }).resumeHandle).toBeNull();
  });

  it("never throws on junk", () => {
    for (const junk of [null, undefined, 42, "x", [], { serverContent: "x" }, { toolCall: { functionCalls: [null, { name: 3 }] } }]) {
      expect(() => readLiveMessage(junk)).not.toThrow();
    }
  });
});

// ---------------------------------------------------------------- voice session with fakes

class FakeWorkletNode {
  port: { onmessage: ((e: MessageEvent<Float32Array>) => void) | null } = { onmessage: null };
  static last: FakeWorkletNode | null = null;
  constructor() {
    FakeWorkletNode.last = this;
  }
  connect<T>(n: T) {
    return n;
  }
  disconnect() {}
}

interface FakeSource {
  buffer: unknown;
  onended: (() => void) | null;
  started: boolean;
  stopped: boolean;
  connect(): void;
  start(): void;
  stop(): void;
}

function fakeContext() {
  const sources: FakeSource[] = [];
  const ctx = {
    sampleRate: 48_000,
    currentTime: 0,
    destination: {},
    closed: false,
    sources,
    resume: async () => {},
    close: async () => {
      ctx.closed = true;
    },
    audioWorklet: { addModule: async () => {} },
    createMediaStreamSource: () => ({ connect: <T,>(n: T) => n }),
    createGain: () => ({ gain: { value: 1 }, connect: <T,>(n: T) => n }),
    createBuffer: (_c: number, len: number, rate: number) => ({ duration: len / rate, getChannelData: () => new Float32Array(len) }),
    createBufferSource: () => {
      const s: FakeSource = {
        buffer: null,
        onended: null,
        started: false,
        stopped: false,
        connect() {},
        start() {
          s.started = true;
        },
        stop() {
          s.stopped = true;
        },
      };
      sources.push(s);
      return s;
    },
  };
  return ctx;
}

const TOKEN: VoiceToken = { token: "auth_tokens/test-not-real", model: "gemini-test-live", apiVersion: "v1beta", expiresAt: new Date(Date.now() + 14 * 60_000).toISOString(), connectBy: new Date(Date.now() + 60_000).toISOString(), idleMs: 180_000 };

function harness(opts: { tokenStatus?: number; micError?: string; toolBody?: unknown } = {}) {
  const events: VoiceEvent[] = [];
  const transcripts: { role: string; text: string; final: boolean }[] = [];
  const tools: { name: string; status: string }[] = [];
  const contexts: ReturnType<typeof fakeContext>[] = [];
  const track = { stop: vi.fn() };
  const sent: unknown[] = [];
  const toolResponses: unknown[] = [];
  const fetches: { url: string; body: unknown }[] = [];
  let callbacks: LiveCallbacksLike | null = null;
  const live = { sendRealtimeInput: (p: unknown) => sent.push(p), sendToolResponse: (p: unknown) => toolResponses.push(p), close: vi.fn() };
  const connect = vi.fn<LiveConnect>(async ({ callbacks: cb }) => {
    callbacks = cb;
    queueMicrotask(() => cb.onmessage({ setupComplete: {} }));
    return live;
  });
  const getUserMedia = vi.fn(async () => {
    if (opts.micError) throw Object.assign(new Error("denied"), { name: opts.micError });
    return { getTracks: () => [track] } as unknown as MediaStream;
  });
  const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    fetches.push({ url: u, body: init?.body ? JSON.parse(String(init.body)) : null });
    if (u.endsWith("/voice/token")) {
      if (opts.tokenStatus && opts.tokenStatus !== 200) return Response.json({ error: { code: "voice_unavailable", message: "Voice is not available on this server." } }, { status: opts.tokenStatus });
      return Response.json(TOKEN);
    }
    return Response.json(opts.toolBody ?? { ok: true, name: "sachet_feed_health", activity: "Checking feeds", summary: "3 feeds", result: JSON.stringify({ feeds: 3 }), sources: [] });
  }) as unknown as typeof fetch;
  const session = new VoiceSession({
    dispatch: (e) => events.push(e),
    onTranscript: (t) => transcripts.push(t),
    onTool: (t) => tools.push({ name: t.name, status: t.status }),
    fetchImpl,
    connect,
    getUserMedia,
    createAudioContext: () => {
      const c = fakeContext();
      contexts.push(c);
      return c as unknown as AudioContext;
    },
  });
  return { session, events, transcripts, tools, contexts, track, sent, toolResponses, fetches, connect, getUserMedia, live, server: () => callbacks! };
}

const types = (h: { events: VoiceEvent[] }) => h.events.map((e) => e.type);

describe("voice session (mocked microphone and mocked Live API)", () => {
  beforeEach(() => {
    vi.stubGlobal("AudioWorkletNode", FakeWorkletNode);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("does nothing with the microphone until start() is called", () => {
    const h = harness();
    expect(h.getUserMedia).not.toHaveBeenCalled();
    expect(h.fetches).toHaveLength(0);
    expect(h.session.holdsMicrophone).toBe(false);
  });

  it("starts: microphone, then a token, then the Live connection, then listens", async () => {
    const h = harness();
    await h.session.start({ language: "ne", history: [{ role: "user", text: "Rain in Chitwan?" }] });
    expect(types(h)).toEqual(["START", "MIC_GRANTED", "CONNECTED"]);
    expect(h.getUserMedia).toHaveBeenCalledTimes(1);
    expect(h.fetches[0]).toEqual({ url: "/api/assistant/voice/token", body: { language: "ne", history: [{ role: "user", text: "Rain in Chitwan?" }] } });
    expect(h.connect.mock.calls[0][0].token.token).toBe(TOKEN.token);
    expect(h.session.holdsMicrophone).toBe(true);
    h.session.stop();
  });

  it("streams 16 kHz PCM in ~100 ms chunks, and nothing while muted", async () => {
    const h = harness();
    await h.session.start({ language: "auto", history: [] });
    const port = FakeWorkletNode.last!.port;
    port.onmessage!({ data: new Float32Array(4800).fill(0.1) } as MessageEvent<Float32Array>);
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]).toMatchObject({ audio: { mimeType: "audio/pcm;rate=16000" } });
    expect(base64ToBytes((h.sent[0] as { audio: { data: string } }).audio.data).length).toBe(3200);
    h.session.setMuted(true);
    expect(h.sent.at(-1)).toEqual({ audioStreamEnd: true });
    const before = h.sent.length;
    port.onmessage!({ data: new Float32Array(4800).fill(0.1) } as MessageEvent<Float32Array>);
    expect(h.sent.length).toBe(before);
    h.session.stop();
  });

  it("plays Gemini's audio, captions both sides, and returns to listening when playback ends", async () => {
    const h = harness();
    await h.session.start({ language: "auto", history: [] });
    const s = h.server();
    s.onmessage({ serverContent: { inputTranscription: { text: "Is it raining?" } } });
    s.onmessage({ serverContent: { modelTurn: { parts: [{ inlineData: { data: pcm16ToBase64(new Int16Array(2400)), mimeType: "audio/pcm;rate=24000" } }] }, outputTranscription: { text: "Light rain." } } });
    expect(types(h)).toContain("AUDIO_STARTED");
    expect(h.transcripts).toContainEqual({ role: "user", text: "Is it raining?", final: true });
    s.onmessage({ serverContent: { turnComplete: true } });
    expect(h.transcripts).toContainEqual({ role: "assistant", text: "Light rain.", final: true });
    const play = h.contexts[1].sources[0];
    expect(play.started).toBe(true);
    expect(types(h)).not.toContain("PLAYBACK_DONE");
    play.onended!();
    expect(types(h).at(-1)).toBe("PLAYBACK_DONE");
    h.session.stop();
  });

  it("stops playback at once when Gemini reports an interruption (barge-in)", async () => {
    vi.useFakeTimers();
    const h = harness();
    const started = h.session.start({ language: "auto", history: [] });
    await vi.runAllTicks();
    await started;
    const s = h.server();
    s.onmessage({ serverContent: { modelTurn: { parts: [{ inlineData: { data: pcm16ToBase64(new Int16Array(2400)), mimeType: "audio/pcm;rate=24000" } }] } } });
    s.onmessage({ serverContent: { interrupted: true } });
    expect(h.contexts[1].sources[0].stopped).toBe(true);
    expect(types(h)).toContain("INTERRUPTED");
    vi.advanceTimersByTime(300);
    expect(types(h).at(-1)).toBe("SETTLED");
    h.session.stop();
  });

  it("'Stop speaking' silences Saathi and drops the rest of that answer", async () => {
    const h = harness();
    await h.session.start({ language: "auto", history: [] });
    const s = h.server();
    const chunk = { serverContent: { modelTurn: { parts: [{ inlineData: { data: pcm16ToBase64(new Int16Array(2400)), mimeType: "audio/pcm;rate=24000" } }] } } };
    s.onmessage(chunk);
    h.session.stopSpeaking();
    expect(h.contexts[1].sources[0].stopped).toBe(true);
    s.onmessage(chunk);
    expect(h.contexts[1].sources).toHaveLength(1);
    h.session.stop();
  });

  it("runs a tool call through the server's read-only route and answers Gemini with the same id", async () => {
    const h = harness();
    await h.session.start({ language: "auto", history: [] });
    h.server().onmessage({ toolCall: { functionCalls: [{ id: "call-7", name: "sachet_feed_health", args: {} }] } });
    await vi.waitFor(() => expect(h.toolResponses).toHaveLength(1));
    expect(h.fetches.at(-1)).toEqual({ url: "/api/assistant/voice/tool", body: { name: "sachet_feed_health", arguments: {} } });
    expect(h.toolResponses[0]).toEqual({ functionResponses: [{ id: "call-7", name: "sachet_feed_health", response: { output: { feeds: 3 } } }] });
    expect(h.tools.map((t) => t.status)).toEqual(["running", "done"]);
    h.session.stop();
  });

  it("returns a tool failure to Gemini as an error, not as data", async () => {
    const h = harness({ toolBody: { error: { code: "tool_not_allowed", message: "That tool is not available in voice conversations." } } });
    await h.session.start({ language: "auto", history: [] });
    h.server().onmessage({ toolCall: { functionCalls: [{ id: "c", name: "send_alert", args: {} }] } });
    await vi.waitFor(() => expect(h.toolResponses).toHaveLength(1));
    expect(JSON.stringify(h.toolResponses[0])).toContain('"error"');
    expect(h.tools.at(-1)?.status).toBe("error");
    h.session.stop();
  });

  it("stop() releases the microphone, both audio contexts and the connection, and is safe twice", async () => {
    const h = harness();
    await h.session.start({ language: "auto", history: [] });
    h.session.stop("bye");
    h.session.stop();
    expect(h.track.stop).toHaveBeenCalledTimes(1);
    expect(h.live.close).toHaveBeenCalledTimes(1);
    expect(h.contexts.every((c) => c.closed)).toBe(true);
    expect(h.session.holdsMicrophone).toBe(false);
    expect(h.events.filter((e) => e.type === "STOP")).toEqual([{ type: "STOP", notice: "bye" }]);
  });

  it("a denied microphone asks for no token and opens no connection", async () => {
    const h = harness({ micError: "NotAllowedError" });
    await h.session.start({ language: "auto", history: [] });
    expect(types(h)).toEqual(["START", "MIC_DENIED"]);
    expect(h.fetches).toHaveLength(0);
    expect(h.connect).not.toHaveBeenCalled();
    expect(h.contexts.every((c) => c.closed)).toBe(true);
  });

  it("a token failure releases the microphone and reports the server's message", async () => {
    const h = harness({ tokenStatus: 503 });
    await h.session.start({ language: "auto", history: [] });
    expect(h.events.at(-1)).toMatchObject({ type: "ERROR", error: { code: "voice_unavailable", retryable: false } });
    expect(h.track.stop).toHaveBeenCalled();
    expect(h.connect).not.toHaveBeenCalled();
  });

  it("resumes with the saved handle when the server closes the connection", async () => {
    const h = harness();
    await h.session.start({ language: "auto", history: [] });
    h.server().onmessage({ sessionResumptionUpdate: { newHandle: "resume-1", resumable: true } });
    h.server().onclose!({ code: 1000, reason: "goAway" });
    await vi.waitFor(() => expect(h.connect).toHaveBeenCalledTimes(2));
    expect(h.connect.mock.calls[1][0].resumeHandle).toBe("resume-1");
    await vi.waitFor(() => expect(types(h).filter((t) => t === "CONNECTED")).toHaveLength(2));
    h.session.stop();
  });

  it("reports a lost connection it cannot resume", async () => {
    const h = harness();
    await h.session.start({ language: "auto", history: [] });
    h.server().onclose!({ code: 1006, reason: "" });
    await vi.waitFor(() => expect(h.events.at(-1)).toMatchObject({ type: "ERROR", error: { code: "disconnected" } }));
    expect(h.track.stop).toHaveBeenCalled();
  });

  it("reports a quota close as quota, not as a network fault", async () => {
    const h = harness();
    await h.session.start({ language: "auto", history: [] });
    h.server().onclose!({ code: 1011, reason: "RESOURCE_EXHAUSTED: quota exceeded" });
    await vi.waitFor(() => expect(h.events.at(-1)).toMatchObject({ type: "ERROR", error: { code: "quota" } }));
  });
});

// ---------------------------------------------------------------- server routes

let ip = 0;
function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost", host: "localhost", "x-forwarded-for": `10.7.${++ip % 250}.1`, ...headers },
    body: JSON.stringify(body),
  });
}

describe("POST /api/assistant/voice/token", () => {
  let logged: string[] = [];
  beforeEach(() => {
    logged = [];
    const capture = (...a: unknown[]) => void logged.push(a.map(String).join(" "));
    vi.spyOn(console, "info").mockImplementation(capture);
    vi.spyOn(console, "warn").mockImplementation(capture);
    vi.spyOn(console, "error").mockImplementation(capture);
    vi.spyOn(console, "log").mockImplementation(capture);
  });
  afterEach(async () => {
    const { setLiveTokenMinterForTests } = await import("@/ai");
    setLiveTokenMinterForTests(null);
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("says voice is unavailable when no key is configured", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const { POST } = await import("@/app/api/assistant/voice/token/route");
    const res = await POST(post("/api/assistant/voice/token", {}));
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe("voice_unavailable");
  });

  it("says voice is unavailable when AI_VOICE=off", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key-not-real");
    vi.stubEnv("AI_VOICE", "off");
    const { POST } = await import("@/app/api/assistant/voice/token/route");
    expect((await POST(post("/api/assistant/voice/token", {}))).status).toBe(503);
  });

  it("refuses requests without an Origin, from another site, or marked cross-site", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key-not-real");
    const { POST } = await import("@/app/api/assistant/voice/token/route");
    const noOrigin = new Request("http://localhost/api/assistant/voice/token", { method: "POST", headers: { "content-type": "application/json", host: "localhost" }, body: "{}" });
    expect((await POST(noOrigin)).status).toBe(403);
    expect((await POST(post("/api/assistant/voice/token", {}, { origin: "https://evil.example" }))).status).toBe(403);
    expect((await POST(post("/api/assistant/voice/token", {}, { "sec-fetch-site": "cross-site" }))).status).toBe(403);
  });

  it("mints a single-use token locked to the server's model, instructions and read-only tools, and never logs it", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key-not-real");
    const calls: { key: string; apiVersion: string; config: Record<string, unknown> }[] = [];
    const { setLiveTokenMinterForTests } = await import("@/ai");
    setLiveTokenMinterForTests(async (key, apiVersion, config) => {
      calls.push({ key, apiVersion, config });
      return { name: "auth_tokens/secret-token-value" };
    });
    const { POST } = await import("@/app/api/assistant/voice/token/route");
    const { VOICE_TOOL_NAMES } = await import("@/ai/voice/server");
    const res = await POST(post("/api/assistant/voice/token", { language: "ne", history: [{ role: "user", text: "Leopard sightings near Pokhara?" }] }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body.token).toBe("auth_tokens/secret-token-value");
    expect(JSON.stringify(body)).not.toContain("test-key-not-real");
    expect(body.audio).toEqual({ input: { sampleRate: 16000, mimeType: "audio/pcm;rate=16000" }, output: { sampleRate: 24000 } });

    const c = calls[0].config as { uses: number; expireTime: string; newSessionExpireTime: string; liveConnectConstraints: { model: string; config: Record<string, unknown> } };
    expect(c.uses).toBe(1);
    const life = Date.parse(c.expireTime) - Date.now();
    expect(life).toBeGreaterThan(0);
    expect(life).toBeLessThanOrEqual(15 * 60_000);
    expect(Date.parse(c.newSessionExpireTime) - Date.now()).toBeLessThanOrEqual(61_000);
    expect(c.liveConnectConstraints.model).toBe(body.model);
    const cfg = c.liveConnectConstraints.config as { responseModalities: string[]; systemInstruction: string; tools: { functionDeclarations: { name: string }[] }[] };
    expect(cfg.responseModalities).toEqual(["AUDIO"]);
    const names = cfg.tools.flatMap((t) => t.functionDeclarations.map((f) => f.name)).sort();
    expect(names).toEqual([...VOICE_TOOL_NAMES].sort());
    expect(cfg.systemInstruction).toContain("Leopard sightings near Pokhara?");
    expect(cfg.systemInstruction.toLowerCase()).toContain("safe");
    expect(cfg.systemInstruction).toMatch(/Nepali|नेपाली/);

    const logs = logged.join("\n");
    expect(logs).not.toContain("secret-token-value");
    expect(logs).not.toContain("test-key-not-real");
    expect(logs).not.toContain("Leopard");
  });

  it("rejects invalid settings and non-JSON bodies", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key-not-real");
    const { POST } = await import("@/app/api/assistant/voice/token/route");
    expect((await POST(post("/api/assistant/voice/token", { language: "fr" }))).status).toBe(400);
    const text = new Request("http://localhost/api/assistant/voice/token", { method: "POST", headers: { "content-type": "text/plain", origin: "http://localhost", host: "localhost" }, body: "{}" });
    expect((await POST(text)).status).toBe(415);
  });

  it("rate-limits token requests from one address", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key-not-real");
    const { setLiveTokenMinterForTests } = await import("@/ai");
    setLiveTokenMinterForTests(async () => ({ name: "auth_tokens/t" }));
    const { POST } = await import("@/app/api/assistant/voice/token/route");
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) statuses.push((await POST(post("/api/assistant/voice/token", {}, { "x-forwarded-for": "10.8.8.8" }))).status);
    expect(statuses.slice(0, 4)).toEqual([200, 200, 200, 200]);
    expect(statuses.at(-1)).toBe(429);
  });

  it("maps a Gemini quota error to 429 without leaking details", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key-not-real");
    const { setLiveTokenMinterForTests } = await import("@/ai");
    setLiveTokenMinterForTests(async () => {
      throw Object.assign(new Error("Quota exceeded for metric: requests per day, limit: 0"), { status: 429 });
    });
    const { POST } = await import("@/app/api/assistant/voice/token/route");
    const res = await POST(post("/api/assistant/voice/token", {}));
    expect(res.status).toBe(429);
    expect((await res.json()).error.code).toBe("quota_exhausted");
  });
});

describe("POST /api/assistant/voice/tool", () => {
  beforeEach(() => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.stubEnv("GEMINI_API_KEY", "test-key-not-real");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("refuses any tool outside the read-only voice allowlist", async () => {
    const { POST } = await import("@/app/api/assistant/voice/tool/route");
    for (const name of ["send_alert", "approve_alert", "delete_incident", "dispatch_team", "web_search"]) {
      const res = await POST(post("/api/assistant/voice/tool", { name, arguments: {} }));
      expect(res.status).toBe(400);
      expect((await res.json()).error.code).toBe("tool_not_allowed");
    }
  });

  it("returns invalid arguments as a tool error for the model", async () => {
    const { POST } = await import("@/app/api/assistant/voice/tool/route");
    const res = await POST(post("/api/assistant/voice/tool", { name: "find_place", arguments: { query: 42 } }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(body.isError).toBe(true);
  });

  it("refuses another site's requests", async () => {
    const { POST } = await import("@/app/api/assistant/voice/tool/route");
    expect((await POST(post("/api/assistant/voice/tool", { name: "find_place", arguments: {} }, { origin: "https://evil.example" }))).status).toBe(403);
  });

  it("every voice tool exists in the assistant's read-only tool registry", async () => {
    const { VOICE_TOOL_NAMES, voiceToolDeclarations } = await import("@/ai/voice/server");
    const declared = voiceToolDeclarations().map((d) => d.name);
    expect(declared.sort()).toEqual([...VOICE_TOOL_NAMES].sort());
    for (const n of VOICE_TOOL_NAMES) expect(n).not.toMatch(/send|approve|delete|dispatch|update|create|write/);
  });
});
