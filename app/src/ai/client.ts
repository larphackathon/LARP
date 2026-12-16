import { GUIDE_MODEL, type AssistantEvent, type ChatMessage } from "./messages";

/**
 * Browser-side helpers for the assistant's answer stream (POST /api/assistant). Kept apart from the
 * React component so the failure handling can be tested without a browser. Nothing here talks to
 * Gemini or sees the key.
 */

export interface StreamResult {
  /** True when the server sent its final `done` or `error` event */
  terminal: boolean;
}

/**
 * Reads the server-sent event stream and calls `onEvent` for each JSON event. Keep-alive comments
 * and malformed events are skipped. Returns whether the stream reached a final event, so the caller
 * can tell an interrupted answer from a finished one.
 */
export async function readEvents(res: Response, onEvent: (e: AssistantEvent) => void): Promise<StreamResult> {
  if (!res.body) return { terminal: false };
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let terminal = false;
  const handle = (block: string) => {
    const data = block
      .split("\n")
      .filter((l) => l.startsWith("data: "))
      .map((l) => l.slice(6))
      .join("\n");
    if (!data) return;
    let ev: AssistantEvent;
    try {
      ev = JSON.parse(data) as AssistantEvent;
    } catch {
      return;
    }
    if (ev.type === "done" || ev.type === "error") terminal = true;
    onEvent(ev);
  };
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true }).replace(/\r\n/g, "\n");
      let cut: number;
      while ((cut = buf.indexOf("\n\n")) !== -1) {
        handle(buf.slice(0, cut));
        buf = buf.slice(cut + 2);
      }
    }
    buf += dec.decode();
    if (buf.trim()) handle(buf);
  } finally {
    reader.releaseLock();
  }
  return { terminal };
}

/** A message for a request the server refused before streaming, from its status and error body. */
export function requestErrorMessage(status: number, body: { error?: { code?: string; message?: string } } | null): { message: string; retryable: boolean; code: string } {
  const code = body?.error?.code ?? `http_${status}`;
  const serverText = body?.error?.message;
  if (status === 429) return { code, retryable: true, message: serverText ?? "Sachet is temporarily busy. Please try again in a minute." };
  if (status === 503 && code === "not_configured") return { code, retryable: false, message: serverText ?? "The AI service is currently unavailable." };
  if (status === 503 || status === 502 || status === 504) return { code, retryable: true, message: serverText ?? "The AI service is currently unavailable. Please try again." };
  if (status === 409) return { code, retryable: true, message: serverText ?? "This conversation is still answering. Wait a moment, then try again." };
  if (status === 404) return { code, retryable: false, message: serverText ?? "This conversation has expired. Start a new one." };
  if (status === 413) return { code, retryable: false, message: "Your question or attached context is too large. Shorten it and try again." };
  if (status >= 400 && status < 500) return { code, retryable: false, message: serverText ?? "Your request could not be completed. Please check it and try again." };
  return { code, retryable: true, message: "Your request could not be completed. Please try again." };
}

/** Message shown when the answer stream stops without a final event (network drop, server limit). */
export const INTERRUPTED = "The connection closed before the answer finished. Please try again.";
/** Message for a fetch that failed outright (offline, DNS, blocked). */
export const OFFLINE = "Sachet could not reach its server. Check your connection and try again.";

/**
 * The browser's copy of the conversation, sent with each question so the server can continue it if
 * it no longer has the conversation in memory. Only finished messages, newest last, trimmed.
 */
export function historyFor(messages: ChatMessage[], max = 6): { role: "user" | "assistant"; text: string }[] {
  return messages
    .filter((m) => m.model !== GUIDE_MODEL && m.text.trim() && (m.role === "user" || m.status === "complete" || m.status === "incomplete"))
    .slice(-max)
    .map((m) => ({ role: m.role, text: m.text.slice(0, 1500) }));
}

/** Allows one request at a time, synchronously, so a double click or a held Enter key sends once. */
export class SingleFlight {
  private active = false;
  begin(): boolean {
    if (this.active) return false;
    this.active = true;
    return true;
  }
  end() {
    this.active = false;
  }
  get busy() {
    return this.active;
  }
}
