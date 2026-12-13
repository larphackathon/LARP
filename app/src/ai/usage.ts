import "server-only";
import type { Usage } from "./types";

/**
 * Process-wide usage counters for the status endpoint and the assistant page. They count calls this
 * server made; the authoritative numbers are in Google AI Studio for the key's project.
 */
const counters = { since: new Date().toISOString(), requests: 0, inputTokens: 0, outputTokens: 0, errors: 0, rateLimited: 0 };

export function recordCall(usage: Usage | null) {
  counters.requests++;
  counters.inputTokens += usage?.inputTokens ?? 0;
  counters.outputTokens += (usage?.outputTokens ?? 0) + (usage?.thoughtTokens ?? 0);
}

export function recordError(rateLimited: boolean) {
  counters.errors++;
  if (rateLimited) counters.rateLimited++;
}

export function usageSnapshot() {
  return { ...counters };
}
