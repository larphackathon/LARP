import "server-only";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { AssistantContext } from "./context";
import type { ChatMessage, ConversationDetail, ConversationSummary } from "./messages";

/**
 * Server-side conversation store (in-process, like the data cache; moves to KV with it).
 *
 * Ownership: each browser gets a random, httpOnly cookie. Only its SHA-256 hash is stored, and a
 * conversation is returned only to the cookie that created it. The Gemini interaction id is kept
 * here, never sent to the browser, and is not a credential: it only lets this server continue the
 * conversation at Gemini.
 *
 * Retention: conversations expire after a fixed time without activity (shorter than Gemini's 1-day
 * free-tier retention, so the provider state is still there while we offer to continue). No names,
 * emails or IP addresses are stored.
 */

export const OWNER_COOKIE = "cip_assistant";

export interface Conversation {
  id: string;
  ownerHash: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  /** Last completed Gemini interaction, for previous_interaction_id */
  interactionId: string | null;
  model: string | null;
  messages: ChatMessage[];
  busy: boolean;
  /** Interaction id each assistant message was built on, so it can be regenerated. Server-side only. */
  bases: Record<string, string | null>;
  /** Context attached to each user message, kept for regeneration */
  contexts?: Record<string, AssistantContext>;
}

const store = new Map<string, Conversation>();

export function newOwnerToken(): string {
  return randomBytes(24).toString("base64url");
}

export function ownerHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function readOwnerToken(req: Request): string | null {
  const cookie = req.headers.get("cookie") ?? "";
  for (const part of cookie.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === OWNER_COOKIE) {
      const t = v.join("=");
      return /^[A-Za-z0-9_-]{32}$/.test(t) ? t : null;
    }
  }
  return null;
}

export function ownerCookie(token: string, secure: boolean): string {
  return `${OWNER_COOKIE}=${token}; Path=/api/assistant; HttpOnly; SameSite=Strict; Max-Age=${60 * 60 * 24 * 7}${secure ? "; Secure" : ""}`;
}

function sameOwner(c: Conversation, hash: string): boolean {
  const a = Buffer.from(c.ownerHash, "hex");
  const b = Buffer.from(hash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export class ConversationStore {
  constructor(private ttlMs: number, private maxPerOwner: number, private now: () => number = Date.now) {}

  private expired(c: Conversation): boolean {
    return this.now() - Date.parse(c.updatedAt) > this.ttlMs;
  }

  sweep() {
    for (const [id, c] of store) if (this.expired(c) && !c.busy) store.delete(id);
  }

  create(owner: string, firstMessage: string): Conversation {
    this.sweep();
    const mine = [...store.values()].filter((c) => sameOwner(c, owner)).sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
    // Keep at most maxPerOwner: drop the oldest idle one
    while (mine.length >= this.maxPerOwner) {
      const old = mine.shift()!;
      if (!old.busy) store.delete(old.id);
    }
    const ts = new Date(this.now()).toISOString();
    const c: Conversation = { id: randomUUID(), ownerHash: owner, title: titleFrom(firstMessage), createdAt: ts, updatedAt: ts, interactionId: null, model: null, messages: [], busy: false, bases: {} };
    store.set(c.id, c);
    return c;
  }

  /** Returns the conversation only to its owner; anything else looks like "not found". */
  get(id: string, owner: string): Conversation | null {
    const c = store.get(id);
    if (!c || !sameOwner(c, owner)) return null;
    if (this.expired(c) && !c.busy) {
      store.delete(id);
      return null;
    }
    return c;
  }

  list(owner: string): ConversationSummary[] {
    this.sweep();
    return [...store.values()]
      .filter((c) => sameOwner(c, owner))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((c) => this.summary(c));
  }

  delete(id: string, owner: string): boolean {
    const c = this.get(id, owner);
    if (!c) return false;
    store.delete(id);
    return true;
  }

  rename(id: string, owner: string, title: string): Conversation | null {
    const c = this.get(id, owner);
    if (c) c.title = title.trim().slice(0, 80) || c.title;
    return c;
  }

  touch(c: Conversation) {
    c.updatedAt = new Date(this.now()).toISOString();
  }

  summary(c: Conversation): ConversationSummary {
    return {
      id: c.id,
      title: c.title,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
      turns: c.messages.filter((m) => m.role === "user").length,
      expiresAt: new Date(Date.parse(c.updatedAt) + this.ttlMs).toISOString(),
    };
  }

  detail(c: Conversation): ConversationDetail {
    return { ...this.summary(c), messages: c.messages };
  }

  /** Tests only */
  static clearAll() {
    store.clear();
  }
}

export function titleFrom(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > 60 ? `${t.slice(0, 57).trimEnd()}…` : t || "New conversation";
}
