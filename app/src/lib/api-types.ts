import type { ProvenanceRecord } from "@/core/provenance";
import type { SourceInfo } from "@/core/sources";

/** Response shapes of our own API routes, for client components. */
export interface Attribution {
  sourceId: string;
  name: string;
  attribution: string;
  url: string;
  licence: string;
}

export interface IndicatorResult {
  indicator: string;
  status: "ok" | "unavailable";
  records: ProvenanceRecord[];
  sourceId: string | null;
  attribution: Attribution[];
  substitution?: { preferred: string; used: string; reason: string; note: string };
  unavailableReason?: string;
  attempts: { sourceId: string; outcome: "ok" | "empty" | "error"; error?: string }[];
  aggregation?: string;
}

export interface ConditionsResponse {
  query: { lat: number; lon: number };
  results: IndicatorResult[];
}

export type ObservationsResponse = IndicatorResult & { query: Record<string, unknown> };

export interface SourceRuntime {
  status: "operational" | "degraded" | "down" | "unknown" | "not_connected";
  breaker: string;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastError: string | null;
  note?: string;
}

export interface SourcesResponse {
  sources: (SourceInfo & { indicators: string[]; runtime: SourceRuntime | null })[];
}

export interface Place {
  id: number;
  name: string;
  lat: number;
  lon: number;
  country?: string;
  countryCode?: string;
  admin1?: string;
  timezone?: string;
}

// Analytical routes added in Prompt 04. Types come from the server services (type-only imports).
export type { AnalysisResponse as AnalysisPayload, CompareResponse, CrossSectionResponse, InsightsResponse, OverviewItem, OverviewResponse } from "@/services/intelligence";
export type { SeriesAnalysis, Comparison } from "@/services/analysis";
export type { AnalysisSummary } from "@/services/summary";
export type { Insight, RuleRun } from "@/services/insights";

import type { AnalysisResponse as _A } from "@/services/intelligence";
/** GET /api/analysis body (records included). */
export type AnalysisApi = _A & { query: Record<string, unknown> };
