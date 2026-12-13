import { ESTIMATE_NOTICE, HAZARD_LABEL, RISK_LEVEL_META, RISK_ORDER, type RiskLevel } from "@/core/sachet";
import { AIR_RULE, assessAir } from "./rules/air";
import { assessFire, assessLandslide, FIRE_RULE, LANDSLIDE_RULE } from "./rules/context-only";
import { assessFlood, FLOOD_RULE } from "./rules/flood";
import { assessRain, RAIN_RULE } from "./rules/rain";
import { assessWildlife, WILDLIFE_RULE } from "./rules/wildlife";
import type { EvidenceInput, Factor, IncidentInput, RuleContext, RuleDefinition, RuleOutput } from "./types";

/**
 * Sachet risk engine (docs/sachet/RISK_METHODOLOGY.md). Deterministic: the same inputs and time give the
 * same output. One assessment per hazard, never averaged. Every explanation is generated from the factor
 * list, so it can only mention evidence that was actually used.
 */
export const RULES: RuleDefinition[] = [RAIN_RULE, FLOOD_RULE, LANDSLIDE_RULE, AIR_RULE, FIRE_RULE, WILDLIFE_RULE];

export interface EngineInputs {
  rain: EvidenceInput[];
  discharge: EvidenceInput[];
  climatology: number[] | null;
  pm25: EvidenceInput[];
  incidents: IncidentInput[];
}

export interface HazardAssessment extends Omit<RuleOutput, "validForMs" | "usesDemo"> {
  hazard: RuleDefinition["hazard"];
  ruleSet: string;
  ruleVersion: string;
  basis: string[];
  assessedAt: string;
  validUntil: string;
  explanation: string;
  isDemo: boolean;
  notice: string;
}

function sourcesOf(factors: Factor[]): string[] {
  return [...new Set(factors.map((f) => f.source).filter((s): s is string => !!s))];
}

/** Builds the plain-language explanation from the structured output only. */
export function explain(rule: RuleDefinition, out: RuleOutput, ctx: RuleContext, validUntil: string): string {
  const parts = [
    `${HAZARD_LABEL[rule.hazard]} for ${ctx.areaName}: ${RISK_LEVEL_META[out.level].label}.`,
    out.reason,
  ];
  const src = sourcesOf(out.factors);
  parts.push(src.length ? `Sources: ${src.join("; ")}.` : "Sources: none available.");
  if (out.missing.length) parts.push(`Missing: ${out.missing.join("; ")}.`);
  parts.push(`Confidence ${out.confidenceReason}`);
  if (out.level === "low") parts.push(RISK_LEVEL_META.low.meaning);
  parts.push(`Valid until ${validUntil.replace("T", " ").slice(0, 16)} UTC. Rules ${rule.ruleSet} v${rule.version}, indicative and not validated. ${ESTIMATE_NOTICE}`);
  if (out.usesDemo) parts.push("This assessment uses DEMO records and describes no real conditions.");
  return parts.join(" ");
}

function finish(rule: RuleDefinition, out: RuleOutput, ctx: RuleContext): HazardAssessment {
  const assessedAt = new Date(ctx.now).toISOString();
  const validUntil = new Date(ctx.now + out.validForMs).toISOString();
  const { validForMs: _v, usesDemo, ...rest } = out;
  void _v;
  return {
    ...rest,
    hazard: rule.hazard,
    ruleSet: rule.ruleSet,
    ruleVersion: rule.version,
    basis: rule.basis,
    assessedAt,
    validUntil,
    explanation: explain(rule, out, ctx, validUntil),
    isDemo: usesDemo,
    notice: ESTIMATE_NOTICE,
  };
}

export function runEngine(inputs: EngineInputs, ctx: RuleContext): HazardAssessment[] {
  return [
    finish(RAIN_RULE, assessRain(inputs.rain), ctx),
    finish(FLOOD_RULE, assessFlood(inputs.discharge, inputs.climatology), ctx),
    finish(LANDSLIDE_RULE, assessLandslide(inputs.rain), ctx),
    finish(AIR_RULE, assessAir(inputs.pm25), ctx),
    finish(FIRE_RULE, assessFire(), ctx),
    finish(WILDLIFE_RULE, assessWildlife(inputs.incidents, ctx), ctx),
  ];
}

export interface PlaceSummary {
  /** Highest level among the hazards that have one; null when every hazard is insufficient_data */
  highest: RiskLevel | null;
  /** The hazard(s) at the highest level, so the summary never hides its driver */
  drivers: string[];
  assessed: number;
  insufficient: string[];
  text: string;
}

export function summarise(list: HazardAssessment[]): PlaceSummary {
  const leveled = list.filter((a) => a.level !== "insufficient_data");
  const insufficient = list.filter((a) => a.level === "insufficient_data").map((a) => a.hazard);
  if (!leveled.length)
    return { highest: null, drivers: [], assessed: 0, insufficient, text: "No hazard could be assessed with the data available. That is not the same as low concern." };
  const highest = RISK_ORDER.find((l) => leveled.some((a) => a.level === l))!;
  const drivers = leveled.filter((a) => a.level === highest).map((a) => a.hazard);
  return {
    highest,
    drivers,
    assessed: leveled.length,
    insufficient,
    text: `${RISK_LEVEL_META[highest].label}, driven by ${drivers.map((d) => HAZARD_LABEL[d]).join(" and ")}. ${insufficient.length} hazard${insufficient.length === 1 ? "" : "s"} could not be assessed (${insufficient.map((d) => HAZARD_LABEL[d]).join(", ")}). Levels are not averaged.`,
  };
}
