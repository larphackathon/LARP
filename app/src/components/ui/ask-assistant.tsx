"use client";

import { useRouter } from "next/navigation";
import { MessageSquareText } from "lucide-react";
import { MAX_CONTEXT_CHARS, storeHandoff, type AssistantContext } from "@/ai/context";
import { Button } from "./button";

/**
 * "Ask the assistant about this": hands the selected item (only that item) and a starter question
 * to /assistant, which sends them once it is ready. The context is trimmed to the size the server
 * accepts, so a large chart never blocks the question.
 */
export function AskAssistantButton({
  label = "Ask the assistant",
  question,
  context,
  variant = "secondary",
  className,
}: {
  label?: string;
  question: string;
  context: () => AssistantContext;
  variant?: "primary" | "secondary" | "ghost";
  className?: string;
}) {
  const router = useRouter();
  return (
    <Button
      size="sm"
      variant={variant}
      className={className}
      onClick={() => {
        const c = context();
        storeHandoff({ question, context: fitContext(c) });
        router.push("/assistant");
      }}
    >
      <MessageSquareText className="size-3.5" aria-hidden="true" /> {label}
    </Button>
  );
}

/** Drops the largest array entries until the context fits the server's limit. */
export function fitContext(c: AssistantContext): AssistantContext {
  const data: Record<string, unknown> = { ...c.data };
  let guard = 0;
  while (JSON.stringify(data).length > MAX_CONTEXT_CHARS && guard++ < 40) {
    const [key, arr] = Object.entries(data)
      .filter(([, v]) => Array.isArray(v) && (v as unknown[]).length > 2)
      .sort((a, b) => JSON.stringify(b[1]).length - JSON.stringify(a[1]).length)[0] ?? [];
    if (!key) break;
    const a = arr as unknown[];
    data[key] = a.filter((_, i) => i % 2 === 0 || i === a.length - 1);
    data.note = "Some lists were thinned to keep the context small.";
  }
  if (JSON.stringify(data).length > MAX_CONTEXT_CHARS) return { ...c, data: { note: "The selected item was too large to attach." } };
  return { ...c, data };
}
