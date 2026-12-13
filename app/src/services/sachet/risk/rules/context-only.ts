import { dhmCategory } from "./rain";
import type { EvidenceInput, RuleDefinition, RuleOutput } from "../types";

/** Hazards Sachet describes but does not level, because the data to do so honestly is missing. */

export const LANDSLIDE_RULE: RuleDefinition = {
  hazard: "landslide",
  ruleSet: "landslide-context-only",
  version: "1.0.0",
  basis: ["No level is given: Sachet has no slope, soil or susceptibility data, and rainfall alone does not predict a landslide"],
};

export function assessLandslide(rain: EvidenceInput[]): RuleOutput {
  const vals = rain.filter((e) => e.record.kind === "forecast" && e.record.value !== null).map((e) => e.record.value!);
  const peak = vals.length ? Math.max(...vals) : null;
  return {
    level: "insufficient_data",
    reason:
      peak === null
        ? "No landslide level. Sachet has no slope or susceptibility data, and no rain forecast was available as context."
        : `No landslide level. Rainfall context only: the highest forecast daily total is ${peak} mm (DHM term "${dhmCategory(peak)}"). Rain alone does not predict a landslide, and Sachet has no slope or susceptibility data.`,
    factors: peak === null ? [] : [{ label: "Highest forecast daily rain (context)", value: peak, unit: "mm", kind: "forecast" }],
    missing: ["Landslide susceptibility map", "Slope and soil data", "Official landslide warnings"],
    confidence: "low",
    confidenceReason: "Low: context only.",
    validForMs: 6 * 3600_000,
    limitations: ["Recorded landslides, official warnings and Sachet's rainfall context are different things; only the last is shown here."],
    usesDemo: rain.some((e) => e.isDemo),
  };
}

export const FIRE_RULE: RuleDefinition = {
  hazard: "fire",
  ruleSet: "fire-firms-pending",
  version: "1.0.0",
  basis: ["NASA FIRMS active-fire detections would be the input; the source needs NASA_FIRMS_MAP_KEY and is not connected"],
};

export function assessFire(): RuleOutput {
  return {
    level: "insufficient_data",
    reason: "No fire level: satellite fire detections (NASA FIRMS) are not connected in this build.",
    factors: [],
    missing: ["NASA FIRMS active-fire detections (needs NASA_FIRMS_MAP_KEY)", "Official fire reports (Department of Forests, not connected)"],
    confidence: "low",
    confidenceReason: "Low: no input.",
    validForMs: 6 * 3600_000,
    limitations: ["A satellite detection is a heat anomaly, not a confirmed fire incident. Smoke is covered by the air-quality assessment."],
    usesDemo: false,
  };
}
