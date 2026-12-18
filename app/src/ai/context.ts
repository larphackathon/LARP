import { z } from "zod";

/**
 * Context a page attaches to a question ("Ask about this chart", "Investigate this region").
 * Only the selected item is sent, never the whole dashboard. The server validates it and passes it
 * to the model inside a data block. Shared by client and server.
 */
export const ASSISTANT_CONTEXT_KEY = "cip.assistant.context.v1";
export const MAX_CONTEXT_CHARS = 6000;

export const ContextTypeSchema = z.enum(["chart", "metric", "region", "hotspot", "comparison", "insight", "filters", "page"]);

export const AssistantContextSchema = z
  .object({
    type: ContextTypeSchema,
    /** Shown on the context chip, e.g. "Global temperature anomaly, 1995–2025" */
    title: z.string().trim().min(1).max(140),
    /** The page it came from, e.g. /analytics */
    page: z.string().regex(/^\/[a-z0-9\-/]*$/).max(60).optional(),
    /** Structured, bounded data: what is displayed, with units, period, sources and record ids */
    data: z.record(z.string(), z.unknown()),
  })
  .refine((c) => JSON.stringify(c.data).length <= MAX_CONTEXT_CHARS, { message: `context data must be at most ${MAX_CONTEXT_CHARS} characters` });

export type AssistantContext = z.infer<typeof AssistantContextSchema>;

/** A question plus context, handed from another page to /assistant through sessionStorage. */
export interface AssistantHandoff {
  question: string;
  context: AssistantContext;
}

/** Thin a series so the context stays small: keeps first, last and evenly spaced points. */
export function thin<T>(xs: T[], max = 60): T[] {
  if (xs.length <= max) return xs;
  const step = (xs.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => xs[Math.round(i * step)]);
}

export function storeHandoff(h: AssistantHandoff) {
  try {
    sessionStorage.setItem(ASSISTANT_CONTEXT_KEY, JSON.stringify(h));
  } catch {
    /* storage full or blocked: the assistant opens without context */
  }
}

export function takeHandoff(): AssistantHandoff | null {
  try {
    const raw = sessionStorage.getItem(ASSISTANT_CONTEXT_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(ASSISTANT_CONTEXT_KEY);
    const v = JSON.parse(raw) as AssistantHandoff;
    const c = AssistantContextSchema.safeParse(v.context);
    return c.success && typeof v.question === "string" ? { question: v.question.slice(0, 2000), context: c.data } : null;
  } catch {
    return null;
  }
}
