/**
 * Saathi's voice state machine. One place decides what the robot and the controls show, so the
 * robot never looks like it is listening or speaking when it is not. Pure: no browser APIs.
 *
 *   idle ─START→ requesting_mic ─MIC_GRANTED→ connecting ─CONNECTED→ listening
 *   listening ─MODEL_WORKING→ thinking ─AUDIO_STARTED→ speaking ─PLAYBACK_DONE→ listening
 *   speaking/thinking ─INTERRUPTED→ interrupted ─SETTLED→ listening
 *   any active ─RECONNECTING→ connecting;  any ─ERROR→ error;  any ─STOP→ idle
 */

export type VoiceState = "idle" | "requesting_mic" | "connecting" | "listening" | "thinking" | "speaking" | "interrupted" | "error";

export interface VoiceError {
  code: string;
  message: string;
  retryable: boolean;
}

export interface VoiceContext {
  state: VoiceState;
  muted: boolean;
  error: VoiceError | null;
  /** Short line under the robot, e.g. "Connecting to Gemini…" */
  notice: string | null;
}

export type VoiceEvent =
  | { type: "START" }
  | { type: "MIC_GRANTED" }
  | { type: "MIC_DENIED"; message?: string }
  | { type: "CONNECTED" }
  | { type: "RECONNECTING" }
  | { type: "MODEL_WORKING"; notice?: string }
  | { type: "AUDIO_STARTED" }
  | { type: "PLAYBACK_DONE" }
  | { type: "INTERRUPTED" }
  | { type: "SETTLED" }
  | { type: "MUTE"; muted: boolean }
  | { type: "ERROR"; error: VoiceError }
  | { type: "STOP"; notice?: string };

export const initialVoice: VoiceContext = { state: "idle", muted: false, error: null, notice: null };

const ACTIVE: VoiceState[] = ["listening", "thinking", "speaking", "interrupted"];

export function voiceReducer(c: VoiceContext, e: VoiceEvent): VoiceContext {
  switch (e.type) {
    case "START":
      return c.state === "idle" || c.state === "error" ? { state: "requesting_mic", muted: false, error: null, notice: "Waiting for microphone permission…" } : c;
    case "MIC_GRANTED":
      return c.state === "requesting_mic" ? { ...c, state: "connecting", notice: "Connecting to Gemini…" } : c;
    case "MIC_DENIED":
      return { ...c, state: "error", notice: null, error: { code: "mic_denied", message: e.message ?? "Microphone permission was not given. You can type your question instead.", retryable: true } };
    case "CONNECTED":
      return c.state === "connecting" ? { ...c, state: "listening", notice: null } : c;
    case "RECONNECTING":
      return ACTIVE.includes(c.state) ? { ...c, state: "connecting", notice: "Reconnecting…" } : c;
    case "MODEL_WORKING":
      return c.state === "listening" || c.state === "interrupted" ? { ...c, state: "thinking", notice: e.notice ?? null } : c.state === "thinking" ? { ...c, notice: e.notice ?? c.notice } : c;
    case "AUDIO_STARTED":
      return c.state === "listening" || c.state === "thinking" || c.state === "interrupted" ? { ...c, state: "speaking", notice: null } : c;
    case "PLAYBACK_DONE":
      return c.state === "speaking" || c.state === "thinking" ? { ...c, state: "listening", notice: null } : c;
    case "INTERRUPTED":
      return c.state === "speaking" || c.state === "thinking" ? { ...c, state: "interrupted", notice: null } : c;
    case "SETTLED":
      return c.state === "interrupted" ? { ...c, state: "listening" } : c;
    case "MUTE":
      return { ...c, muted: e.muted };
    case "ERROR":
      return { ...c, state: "error", error: e.error, notice: null };
    case "STOP":
      return { ...initialVoice, notice: e.notice ?? null };
  }
}

/** True while the microphone is open and audio is being sent to Gemini. */
export function sendingAudio(c: VoiceContext): boolean {
  return ACTIVE.includes(c.state) && !c.muted;
}

/** True while a voice session holds the microphone (muted or not). */
export function sessionActive(c: VoiceContext): boolean {
  return ACTIVE.includes(c.state) || c.state === "connecting" || c.state === "requesting_mic";
}

export type RobotMood = "idle" | "listening" | "thinking" | "speaking" | "error";

/** What the robot shows for a voice state (and for a text answer in progress). */
export function robotMood(c: VoiceContext, textBusy = false): RobotMood {
  switch (c.state) {
    case "listening":
    case "interrupted":
      return "listening";
    case "speaking":
      return "speaking";
    case "thinking":
    case "connecting":
    case "requesting_mic":
      return "thinking";
    case "error":
      return "error";
    default:
      return textBusy ? "thinking" : "idle";
  }
}

export const STATE_LABEL: Record<VoiceState, string> = {
  idle: "Ready",
  requesting_mic: "Asking for the microphone",
  connecting: "Connecting",
  listening: "Listening",
  thinking: "Sachet is thinking…",
  speaking: "Speaking",
  interrupted: "Stopped speaking",
  error: "Voice stopped",
};
