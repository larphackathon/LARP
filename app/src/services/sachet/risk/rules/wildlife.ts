import { haversineKm } from "@/services/geo/geometry";
import type { IncidentInput, RuleContext, RuleDefinition, RuleOutput } from "../types";

/**
 * Wildlife conflict CONTEXT: where incidents are documented in our sources, scaled by recency and
 * distance. It never predicts an encounter, never gives a probability and never infers animal movement.
 * The bands below are Sachet's presentation choices, not validated thresholds.
 */
export const WILDLIFE_RULE: RuleDefinition = {
  hazard: "wildlife",
  ruleSet: "wildlife-documented-context",
  version: "1.0.0",
  basis: ["Qualitative context rule (RISK_METHODOLOGY §2.5): counts of verified or documented historical incidents within 15 km, by recency. Not a prediction and not validated"],
};

export const WILDLIFE = { radiusKm: 15, recentMonths: 12, contextYears: 5, recentForHigh: 3 } as const;
const MONTH = 30.44 * 86_400_000;

/** Only documented or verified records count. Unverified, rejected and duplicate reports never do. */
export function countsAsDocumented(i: IncidentInput): boolean {
  if (i.type !== "wildlife") return false;
  if (i.verificationStatus === "verified") return true;
  return (i.origin === "historical_dataset" || i.origin === "curated") && i.verificationStatus !== "rejected" && i.verificationStatus !== "duplicate";
}

export function assessWildlife(incidents: IncidentInput[], ctx: RuleContext): RuleOutput {
  const near = incidents
    .filter(countsAsDocumented)
    .filter((i) => i.lat !== null && i.lon !== null)
    .map((i) => ({ i, km: haversineKm(ctx.point, { lat: i.lat!, lon: i.lon! }), at: Date.parse(i.occurredAt ?? i.reportedAt) }))
    .filter((x) => x.km <= WILDLIFE.radiusKm)
    .sort((a, b) => b.at - a.at);
  const limitations = [
    "Historical records are context. They do not establish that an animal is present now or that an encounter will occur.",
    "Records exist only where a dataset covers the area; no record here does not mean no conflict.",
  ];
  const excludedUnverified = incidents.filter((i) => i.type === "wildlife" && !countsAsDocumented(i)).length;
  const base = { validForMs: 24 * 3600_000, limitations, missing: ["A licensed historical wildlife-conflict dataset for this area (not yet loaded)"] };
  if (!near.length)
    return {
      ...base,
      level: "insufficient_data",
      reason: `No wildlife records in our sources within ${WILDLIFE.radiusKm} km of ${ctx.areaName}. This does not mean there is no wildlife conflict here.`,
      factors: [],
      confidence: "low",
      confidenceReason: "Low: no records to describe.",
      usesDemo: false,
    };
  const recent = near.filter((x) => ctx.now - x.at <= WILDLIFE.recentMonths * MONTH);
  const inContext = near.filter((x) => ctx.now - x.at <= WILDLIFE.contextYears * 12 * MONTH);
  const level = recent.length >= WILDLIFE.recentForHigh ? "high" : inContext.length ? "moderate" : "low";
  const usesDemo = near.some((x) => x.i.isDemo);
  const allDemo = near.every((x) => x.i.isDemo);
  return {
    ...base,
    level,
    reason:
      `${near.length} documented wildlife incident${near.length > 1 ? "s" : ""} within ${WILDLIFE.radiusKm} km in our sources ` +
      `(${recent.length} in the last ${WILDLIFE.recentMonths} months, most recent ${new Date(near[0].at).toISOString().slice(0, 10)}, ${near[0].km.toFixed(1)} km away). ` +
      `This is documented context, not a prediction of an encounter.` +
      (excludedUnverified ? ` ${excludedUnverified} unverified report${excludedUnverified > 1 ? "s were" : " was"} not counted.` : ""),
    factors: near.slice(0, 10).map((x) => ({ label: `${x.i.origin === "demo" ? "Demo record" : "Documented incident"}, ${x.km.toFixed(1)} km`, value: x.i.verificationStatus, ref: x.i.id, kind: "historical", source: x.i.sourceName, time: x.i.occurredAt ?? x.i.reportedAt })),
    confidence: allDemo ? "low" : "medium",
    confidenceReason: allDemo ? "Low: every record used is a fictional demo record." : "Medium: documented records, but coverage of our sources is incomplete.",
    usesDemo,
  };
}
