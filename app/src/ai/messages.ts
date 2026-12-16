import type { SourceRef, WebRef } from "./types";

/** Conversation and stream types shared by the assistant API and the assistant page. */

export interface ToolActivity {
  id: string;
  name: string;
  /** e.g. "Retrieving historical observations" */
  activity: string;
  status: "running" | "done" | "error";
  /** One line from the tool result, e.g. "31 values, 1995 to 2025" */
  summary?: string;
  ms?: number;
}

export interface EvidenceCheck {
  /** Numbers in the answer that were compared with tool results */
  checked: number;
  /** Numbers that match no value in this turn's tool results (may be derived, background or wrong) */
  unmatched: string[];
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: string;
  mode?: "data" | "research";
  context?: { type: string; title: string };
  status?: "streaming" | "complete" | "stopped" | "error" | "incomplete";
  tools?: ToolActivity[];
  sources?: SourceRef[];
  webSources?: WebRef[];
  /** Google Search Suggestions HTML, shown in a sandboxed frame when grounding was used */
  webSuggestionsHtml?: string;
  model?: string;
  promptVersion?: string;
  usage?: { inputTokens: number | null; outputTokens: number | null };
  evidence?: EvidenceCheck;
  error?: { code: string; message: string; retryable: boolean };
  /** Pages an answer points to (built-in guide answers only) */
  links?: { href: string; label: string }[];
}

/** `model` value of messages written by the built-in guide (src/ai/guide.ts). They are never sent to Gemini. */
export const GUIDE_MODEL = "built-in-guide";

export interface ConversationSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  turns: number;
  expiresAt: string;
}

export interface ConversationDetail extends ConversationSummary {
  messages: ChatMessage[];
}

/** Server-sent events from POST /api/assistant, one JSON object per `data:` line. */
export type AssistantEvent =
  | { type: "conversation"; conversation: ConversationSummary; userMessage: ChatMessage; assistantMessageId: string }
  | { type: "status"; text: string }
  | { type: "text"; delta: string }
  | { type: "tool"; tool: ToolActivity }
  | { type: "sources"; sources: SourceRef[] }
  | { type: "web"; sources: WebRef[]; suggestionsHtml?: string }
  | { type: "done"; message: ChatMessage }
  | { type: "error"; code: string; message: string; retryable: boolean; message_?: ChatMessage };

export interface AssistantStatus {
  configured: boolean;
  provider: string;
  model: string;
  fallbackModel: string | null;
  tier: "free" | "paid";
  webResearch: boolean;
  promptVersion: string;
  tools: { name: string; activity: string; description: string }[];
  limits: { messagesPerMinute: number; maxMessageChars: number; maxTurnsPerConversation: number; conversationHours: number };
  usage: { since: string; requests: number; inputTokens: number; outputTokens: number; errors: number; rateLimited: number };
  privacy: string;
  /** Saathi's voice conversations (Gemini Live) */
  voice: { available: boolean; model: string };
}
