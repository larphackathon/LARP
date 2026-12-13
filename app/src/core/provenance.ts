import type { DataKind } from "./data-kinds";

/**
 * Every climate value travels as this record (spec: docs/architecture.md, "Provenance record").
 * Phase 2 adds the matching Zod schema and the adapters that produce these records.
 * Components must not render a climate value without one.
 */
export interface ProvenanceRecord {
  id: string;
  kind: DataKind;
  source: {
    providerId: string;
    datasetId: string;
    datasetVersion?: string;
    url: string;
    licence: string;
    attribution: string;
    upstream?: { name: string; licence?: string }[];
  };
  indicator: { code: string; name: string; description?: string };
  /** null means no data, never a guess */
  value: number | string | null;
  /** UCUM code, e.g. "ug/m3", "mm", "Cel" */
  unit: string;
  location: {
    lat: number;
    lon: number;
    name?: string;
    adminArea?: string;
    country?: string;
    spatialResolution?: string;
  };
  time: {
    validFrom: string;
    validTo?: string;
    issuedAt?: string;
    retrievedAt: string;
    timezone?: string;
  };
  updateFrequency: string;
  expectedLatency?: string;
  quality: { flags: string[]; limitations: string[]; stale: boolean };
  uncertainty?: {
    type: "interval" | "ensemble_spread" | "probability" | "provider_flag";
    lower?: number;
    upper?: number;
    level?: number;
    statement: string;
  };
  derivedFrom?: string[];
  generatedBy?: { provider: string; model: string; promptVersion: string };
}
