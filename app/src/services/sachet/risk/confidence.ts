import type { Freshness } from "../freshness";
import type { EvidenceInput } from "./types";

/**
 * Confidence policy (RISK_METHODOLOGY §3). Starts from what kind of data the rule used, then drops one
 * step for aging inputs. Confidence describes the evidence, never the probability of an event.
 */
const ORDER = ["low", "medium", "high"] as const;
type C = (typeof ORDER)[number];

export function baseConfidence(e: EvidenceInput): C {
  if (e.isDemo) return "low";
  if (e.record.kind === "observed" && e.record.location.scope === "station") return "high";
  // Model estimates and forecasts at a grid cell describe an area, not the exact place
  return "medium";
}

export function combine(inputs: EvidenceInput[], extra: { cap?: C; reasons?: string[] } = {}): { confidence: C; reason: string } {
  if (!inputs.length) return { confidence: "low", reason: "No input was available." };
  let idx = Math.min(...inputs.map((e) => ORDER.indexOf(baseConfidence(e))));
  const reasons: string[] = [];
  if (inputs.some((e) => e.isDemo)) reasons.push("uses demo values");
  else if (inputs.every((e) => e.record.kind !== "observed")) reasons.push("model estimates or forecasts, not measurements at the place");
  const aging = inputs.some((e) => (e.freshness as Freshness) === "aging");
  if (aging) {
    idx = Math.max(0, idx - 1);
    reasons.push("an input is older than one update cycle");
  }
  if (extra.cap) idx = Math.min(idx, ORDER.indexOf(extra.cap));
  reasons.push(...(extra.reasons ?? []));
  const c = ORDER[idx];
  return { confidence: c, reason: `${c[0].toUpperCase()}${c.slice(1)}: ${reasons.join("; ") || "fresh inputs"}.` };
}
