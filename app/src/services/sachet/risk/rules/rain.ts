import { usableAsCurrent } from "../../freshness";
import { combine } from "../confidence";
import type { EvidenceInput, RuleDefinition, RuleOutput } from "../types";

/**
 * Rainfall concern from the forecast daily total, using the Department of Hydrology and Meteorology (DHM)
 * Nepal rainfall-intensity terms for 24-hour totals: light < 10 mm, moderate 10–50, heavy 50–100,
 * very heavy 100–200, extremely heavy ≥ 200 (dhm.gov.np/mfd/api/image/forecast-terminology, read 13 Dec 2026).
 * The mapping from DHM's terms to Sachet's concern levels is Sachet's own and is not validated.
 */
export const RAIN_RULE: RuleDefinition = {
  hazard: "rain",
  ruleSet: "rain-dhm-intensity",
  version: "1.0.0",
  basis: ["DHM Nepal forecast terminology: rainfall intensity over 24 hours (https://dhm.gov.np/mfd/api/image/forecast-terminology/), read 13 Dec 2026"],
};

export function dhmCategory(mm: number): "light" | "moderate" | "heavy" | "very heavy" | "extremely heavy" {
  if (mm >= 200) return "extremely heavy";
  if (mm >= 100) return "very heavy";
  if (mm >= 50) return "heavy";
  if (mm >= 10) return "moderate";
  return "light";
}

const LEVEL = { light: "low", moderate: "low", heavy: "moderate", "very heavy": "high", "extremely heavy": "critical" } as const;

/** Forecast window considered: today and the next two days. */
export const RAIN_DAYS = 3;

export function assessRain(forecasts: EvidenceInput[]): RuleOutput {
  const usable = forecasts
    .filter((e) => e.record.kind === "forecast" && e.record.indicator.code === "precipitation_sum" && e.record.value !== null && usableAsCurrent(e.freshness))
    .sort((a, b) => a.record.time.validFrom.localeCompare(b.record.time.validFrom))
    .slice(0, RAIN_DAYS);
  const base = { validForMs: 6 * 3600_000, limitations: ["A forecast for one model grid cell, not a measurement. Rain can be much heavier locally, especially on slopes."] };
  if (!usable.length) {
    const why = forecasts.length ? "the rain forecast we hold is stale or has expired" : "no rain forecast could be retrieved";
    return { ...base, level: "insufficient_data", reason: `No rainfall level: ${why}.`, factors: [], missing: ["Daily rain forecast (Open-Meteo)"], confidence: "low", confidenceReason: "Low: no usable input.", usesDemo: false };
  }
  const peak = usable.reduce((a, b) => (b.record.value! > a.record.value! ? b : a));
  const mm = peak.record.value!;
  const cat = dhmCategory(mm);
  const c = combine(usable);
  return {
    ...base,
    level: LEVEL[cat],
    reason: `The highest forecast daily total in the next ${usable.length} day${usable.length > 1 ? "s" : ""} is ${mm} mm on ${peak.record.time.validFrom.slice(0, 10)} (UTC day), which DHM terms "${cat}" rain.`,
    factors: usable.map((e) => ({ label: `Forecast rain, ${e.record.time.validFrom.slice(0, 10)}`, value: e.record.value, unit: "mm", ref: e.record.id, kind: e.record.kind, source: e.record.source.attribution, time: e.record.time.validFrom, freshness: e.freshness })),
    missing: ["Rain-gauge observations (DHM stations not connected)", "Official DHM warnings (not connected)"],
    confidence: c.confidence,
    confidenceReason: c.reason,
    usesDemo: usable.some((e) => e.isDemo),
  };
}
