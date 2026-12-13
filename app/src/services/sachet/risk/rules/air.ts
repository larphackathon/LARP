import { usableAsCurrent } from "../../freshness";
import { combine } from "../confidence";
import type { EvidenceInput, RuleDefinition, RuleOutput } from "../types";

/**
 * Air-quality concern from PM2.5 concentration (µg/m³), compared with the WHO 2021 global air quality
 * guideline levels for 24-hour PM2.5: guideline 15, interim targets IT-4 25, IT-3 37.5, IT-2 50, IT-1 75.
 * A concentration is not an AQI; no AQI scale is used for the level.
 */
export const AIR_RULE: RuleDefinition = {
  hazard: "air_quality",
  ruleSet: "air-who-2021-pm25",
  version: "1.0.0",
  basis: ["WHO global air quality guidelines (2021), Table 0.1: PM2.5 24-hour AQG level 15 µg/m³; interim targets 75, 50, 37.5, 25 µg/m³ (https://www.who.int/publications/i/item/9789240034228)"],
};

export function assessAir(pm25: EvidenceInput[]): RuleOutput {
  const usable = pm25.filter((e) => e.record.indicator.code === "pm25" && e.record.value !== null && usableAsCurrent(e.freshness));
  const limitations = [
    "The value is one hour; the WHO levels are 24-hour means, so this is an indication, not a guideline exceedance.",
    "CAMS is a model on a ~45 km grid, not a station measurement. Valley inversions and local burning can make the air much worse than the grid value.",
  ];
  const base = { validForMs: 6 * 3600_000, limitations };
  if (!usable.length)
    return { ...base, level: "insufficient_data", reason: "No air-quality level: no current PM2.5 value is available.", factors: [], missing: ["PM2.5 (Open-Meteo Air Quality, CAMS)", "Station PM2.5 (OpenAQ, needs a key)"], confidence: "low", confidenceReason: "Low: no usable input.", usesDemo: false };
  const e = usable[0];
  const v = e.record.value!;
  const level = v > 50 ? "high" : v > 15 ? "moderate" : "low";
  const band = v > 75 ? "above WHO interim target 1 (75)" : v > 50 ? "above interim target 2 (50)" : v > 37.5 ? "above interim target 3 (37.5)" : v > 25 ? "above interim target 4 (25)" : v > 15 ? "above the WHO guideline level (15)" : "at or below the WHO guideline level (15)";
  const c = combine(usable, { cap: "medium", reasons: e.record.kind === "modelled" ? ["one-hour model value compared with 24-hour guideline levels"] : [] });
  return {
    ...base,
    level,
    reason: `PM2.5 is ${v} µg/m³ (${e.record.kind}, ${e.record.time.validFrom.replace("T", " ").slice(0, 16)} UTC), ${band} for 24-hour PM2.5.`,
    factors: [{ label: "PM2.5 concentration (not an AQI)", value: v, unit: "ug/m3", ref: e.record.id, kind: e.record.kind, source: e.record.source.attribution, time: e.record.time.validFrom, freshness: e.freshness }],
    missing: ["Station measurements (OpenAQ needs OPENAQ_API_KEY)"],
    confidence: c.confidence,
    confidenceReason: c.reason,
    usesDemo: e.isDemo,
  };
}
