import { usableAsCurrent } from "../../freshness";
import { combine } from "../confidence";
import type { EvidenceInput, RuleDefinition, RuleOutput } from "../types";

/**
 * River-flow context: the forecast peak of GloFAS simulated discharge at the nearest modelled river cell,
 * compared with that same cell's own 1991–2020 simulated daily record (qualitative "unusual for this river"
 * rule, ARCHITECTURE §7.3). It is not a flood forecast, not an inundation map and not an official warning.
 */
export const FLOOD_RULE: RuleDefinition = {
  hazard: "flood",
  ruleSet: "flood-glofas-percentile",
  version: "1.0.0",
  basis: [
    "GloFAS v4 simulated river discharge via Open-Meteo Flood API (https://open-meteo.com/en/docs/flood-api), read 13 Dec 2026",
    "Qualitative rule: forecast peak against the 90th and 99th percentiles of the same cell's 1991–2020 daily record. No official threshold is used",
  ],
};

export const CLIMATOLOGY = { from: "1991-01-01", to: "2020-12-31", minDays: 3650 } as const;

export function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return NaN;
  const i = (sorted.length - 1) * p;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

export function assessFlood(forecasts: EvidenceInput[], climatology: number[] | null): RuleOutput {
  const usable = forecasts.filter((e) => e.record.kind === "forecast" && e.record.indicator.code === "river_discharge" && e.record.value !== null && usableAsCurrent(e.freshness));
  const limitations = [
    "GloFAS is a global model; the nearest modelled river cell may not be the river at this place, and small streams are not represented.",
    "Discharge is not water level or flood extent. Flash floods and local drainage flooding are not captured.",
  ];
  const base = { validForMs: 12 * 3600_000, limitations };
  const missing = ["DHM river-level observations and flood warnings (not connected)"];
  if (!usable.length)
    return { ...base, level: "insufficient_data", reason: "No river-flow level: no usable discharge forecast for this place.", factors: [], missing: ["River discharge forecast (Open-Meteo Flood)", ...missing], confidence: "low", confidenceReason: "Low: no usable input.", usesDemo: false };
  const clim = (climatology ?? []).filter((v) => Number.isFinite(v));
  if (clim.length < CLIMATOLOGY.minDays)
    return {
      ...base,
      level: "insufficient_data",
      reason: "No river-flow level: the 1991–2020 record for this river cell could not be retrieved, so the forecast cannot be compared with what is usual here.",
      factors: usable.map((e) => ({ label: `Forecast discharge, ${e.record.time.validFrom.slice(0, 10)}`, value: e.record.value, unit: "m3/s", ref: e.record.id, kind: e.record.kind, source: e.record.source.attribution, time: e.record.time.validFrom, freshness: e.freshness })),
      missing: [`Simulated discharge record ${CLIMATOLOGY.from} to ${CLIMATOLOGY.to}`, ...missing],
      confidence: "low",
      confidenceReason: "Low: comparison record missing.",
      usesDemo: false,
    };
  const sorted = [...clim].sort((a, b) => a - b);
  const p90 = percentile(sorted, 0.9);
  const p99 = percentile(sorted, 0.99);
  const max = sorted[sorted.length - 1];
  const peak = usable.reduce((a, b) => (b.record.value! > a.record.value! ? b : a));
  const q = peak.record.value!;
  const level = q > p99 ? "high" : q > p90 ? "moderate" : "low";
  const where = q > max ? "above the highest day in the 1991–2020 record" : q > p99 ? "above the 99th percentile" : q > p90 ? "above the 90th percentile" : "at or below the 90th percentile";
  const c = combine(usable, { cap: sorted[Math.floor(sorted.length / 2)] < 1 ? "low" : undefined, reasons: sorted[Math.floor(sorted.length / 2)] < 1 ? ["the modelled cell carries very little water, so it may not be a real river channel"] : [] });
  return {
    ...base,
    level,
    reason: `Forecast peak discharge ${round(q)} m3/s on ${peak.record.time.validFrom.slice(0, 10)} is ${where} of this river cell's simulated daily flow (90th ${round(p90)}, 99th ${round(p99)}, highest ${round(max)} m3/s, ${CLIMATOLOGY.from.slice(0, 4)}–${CLIMATOLOGY.to.slice(0, 4)}).`,
    factors: [
      ...usable.map((e) => ({ label: `Forecast discharge, ${e.record.time.validFrom.slice(0, 10)}`, value: e.record.value, unit: "m3/s", ref: e.record.id, kind: e.record.kind, source: e.record.source.attribution, time: e.record.time.validFrom, freshness: e.freshness })),
      { label: "90th percentile, 1991–2020 simulated", value: round(p90), unit: "m3/s", kind: "modelled" },
      { label: "99th percentile, 1991–2020 simulated", value: round(p99), unit: "m3/s", kind: "modelled" },
    ],
    missing,
    confidence: c.confidence,
    confidenceReason: c.reason,
    usesDemo: usable.some((e) => e.isDemo),
  };
}

const round = (n: number) => (n >= 100 ? Math.round(n) : Math.round(n * 100) / 100);
