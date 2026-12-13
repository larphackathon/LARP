import type { ProvenanceRecord } from "@/core/provenance";
import type { RiskLevel } from "@/core/sachet";
import type { Freshness } from "../freshness";

/** Pure inputs and outputs of the risk rules. No I/O here: rules are deterministic and unit-tested. */

export interface EvidenceInput {
  record: ProvenanceRecord;
  freshness: Freshness;
  /** True for fictional seed values: an assessment that uses one is a demo assessment */
  isDemo: boolean;
}

export interface IncidentInput {
  id: string;
  type: string;
  origin: "historical_dataset" | "curated" | "community_report" | "demo";
  verificationStatus: string;
  occurredAt: string | null;
  reportedAt: string;
  lat: number | null;
  lon: number | null;
  sourceName: string;
  isDemo: boolean;
}

export interface Factor {
  /** What this factor is, in plain words */
  label: string;
  value: number | string | null;
  unit?: string;
  /** Provenance record id, or incident id */
  ref?: string;
  kind?: string;
  source?: string;
  time?: string;
  freshness?: Freshness;
}

export interface RuleContext {
  now: number;
  point: { lat: number; lon: number };
  areaName: string;
}

export interface RuleOutput {
  level: RiskLevel;
  /** One sentence on why this level, written from the factors */
  reason: string;
  factors: Factor[];
  missing: string[];
  confidence: "low" | "medium" | "high";
  confidenceReason: string;
  /** How long the assessment stays valid */
  validForMs: number;
  /** Extra limitation sentences specific to this hazard */
  limitations: string[];
  usesDemo: boolean;
}

export interface RuleDefinition {
  hazard: "rain" | "flood" | "landslide" | "air_quality" | "fire" | "wildlife";
  ruleSet: string;
  version: string;
  /** Citation(s) for thresholds, or the statement that the rule is qualitative */
  basis: string[];
}
