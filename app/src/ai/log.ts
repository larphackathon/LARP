import "server-only";

/**
 * One structured line per assistant event, for the host's runtime logs (Vercel keeps them; no
 * external telemetry). Only operational fields: never the question, the answer, tool data, the
 * API key or a provider error body.
 */
export interface AiLogFields {
  requestId: string;
  event: "call_failed" | "call_retry" | "turn_done" | "turn_rejected" | "voice_token" | "voice_tool";
  route?: string;
  model?: string;
  /** AIError code or HTTP status class */
  code?: string;
  /** Provider HTTP status, when there was one */
  status?: number;
  attempt?: number;
  round?: number;
  ms?: number;
  waitMs?: number;
  outcome?: "complete" | "incomplete" | "error" | "stopped" | "rejected" | "ok";
  /** Tool name (voice tool calls only) */
  tool?: string;
}

export function aiLog(fields: AiLogFields) {
  const line = JSON.stringify({ at: new Date().toISOString(), scope: "assistant", ...fields });
  if (fields.event === "call_failed" || fields.outcome === "error") console.warn(line);
  else console.info(line);
}
