import type { ProvenanceRecord } from "@/core/provenance";
import { durationMs } from "@/core/validation";

/**
 * Sachet freshness model (docs/sachet/HAZARD_INTELLIGENCE.md §4). Each record is judged against its own
 * source's update frequency and its kind, never one fixed duration for everything.
 *
 * - forecast: age from the issue time (or retrieval when the provider gives none). Fresh within one update
 *   cycle, aging within two, stale after. Expired once the period it forecasts has ended.
 * - observed / modelled: age from the end of the valid period. Fresh within one cycle plus the expected
 *   latency, aging within two cycles plus latency, stale after.
 * - historical: a documented past event. It does not go stale as context, so it is "fresh" as a record, and
 *   the wildlife rule weighs it by its event date instead.
 * - unavailable: no value. unknown: the record has no usable update frequency or time.
 */
export const FRESHNESS = ["fresh", "aging", "stale", "expired", "unavailable", "unknown"] as const;
export type Freshness = (typeof FRESHNESS)[number];

export function freshnessOf(r: Pick<ProvenanceRecord, "kind" | "time" | "updateFrequency" | "expectedLatency" | "value">, now = Date.now()): Freshness {
  if (r.value === null) return "unavailable";
  if (r.kind === "historical") return "fresh";
  let cycle: number;
  try {
    cycle = durationMs(r.updateFrequency);
  } catch {
    return "unknown";
  }
  const latency = r.expectedLatency ? durationMs(r.expectedLatency) : 0;
  if (r.kind === "forecast") {
    const end = Date.parse(r.time.validTo ?? r.time.validFrom) + (r.time.validTo ? 0 : 86_400_000);
    if (Number.isFinite(end) && end <= now) return "expired";
    const ref = Date.parse(r.time.issuedAt ?? r.time.retrievedAt);
    if (!Number.isFinite(ref)) return "unknown";
    const age = now - ref;
    return age <= cycle ? "fresh" : age <= 2 * cycle ? "aging" : "stale";
  }
  const ref = Date.parse(r.time.validTo ?? r.time.validFrom);
  if (!Number.isFinite(ref)) return "unknown";
  const age = now - ref;
  return age <= cycle + latency ? "fresh" : age <= 2 * cycle + latency ? "aging" : "stale";
}

/** True when a value can describe conditions now. Stale values stay visible as history, never as current. */
export const usableAsCurrent = (f: Freshness) => f === "fresh" || f === "aging";
