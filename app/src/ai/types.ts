/**
 * Provider-neutral types for the AI layer (docs/ai-providers.md). The orchestrator talks only to
 * AIProvider; Gemini is the first implementation, and Claude can follow without changing callers.
 */

/** A source that supports a tool result. Built from the records and registry, never by the model. */
export interface SourceRef {
  sourceId: string;
  name: string;
  dataset?: string;
  url: string;
  licence?: string;
  attribution?: string;
  /** Data kind of the values used */
  kind?: string;
  period?: { from: string | null; to: string | null };
  coverage?: string;
  retrievedAt?: string | null;
}

/** Web pages cited by Google Search grounding (research mode only). Kept apart from data sources. */
export interface WebRef {
  title: string;
  url: string;
}

export interface ToolDeclaration {
  name: string;
  description: string;
  /** JSON Schema for the arguments */
  parameters: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface ToolResultInput {
  callId: string;
  name: string;
  /** JSON text sent back to the model */
  result: string;
  isError: boolean;
}

export interface Usage {
  inputTokens: number | null;
  outputTokens: number | null;
  thoughtTokens: number | null;
  cachedTokens: number | null;
}

export type ProviderEvent =
  | { type: "interaction"; id: string }
  | { type: "text"; text: string }
  | { type: "tool_call"; call: ToolCall }
  | { type: "web_sources"; sources: WebRef[] }
  /** Google's Search Suggestions snippet, which must be shown with grounded answers */
  | { type: "web_suggestions"; html: string }
  | {
      type: "done";
      interactionId: string | null;
      status: "completed" | "requires_action" | "incomplete" | "failed" | "cancelled" | string;
      usage: Usage | null;
    };

export type AIErrorCode =
  | "not_configured"
  | "rate_limited"
  | "unavailable"
  | "timeout"
  | "invalid_request"
  | "auth"
  | "state_expired"
  | "cancelled"
  | "bad_response"
  | "unknown";

/** Errors leave the provider only as this type: no stack, no provider body, no key. */
export class AIError extends Error {
  constructor(
    public code: AIErrorCode,
    message: string,
    public retryable = false,
    public retryAfterS?: number,
  ) {
    super(message);
    this.name = "AIError";
  }
}

export interface TurnRequest {
  model: string;
  system: string;
  /** Text for a new user turn, or tool results that answer the previous call */
  input: { kind: "text"; text: string } | { kind: "tool_results"; results: ToolResultInput[] };
  previousInteractionId: string | null;
  tools: ToolDeclaration[];
  webSearch: boolean;
  maxOutputTokens: number;
  thinkingLevel: string;
  signal: AbortSignal;
  timeoutMs: number;
}

export interface AIProvider {
  id: string;
  capabilities: { tools: boolean; streaming: boolean; statefulConversations: boolean; webSearch: boolean };
  /** One model call. Streams text and tool calls, then one `done`. Throws AIError. */
  stream(req: TurnRequest): AsyncIterable<ProviderEvent>;
}

/** True for AIError, also across module copies (instanceof can fail after bundling or test resets). */
export function isAIError(e: unknown): e is AIError {
  return e instanceof AIError || (e instanceof Error && e.name === "AIError" && typeof (e as AIError).code === "string");
}
