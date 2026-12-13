import { z } from "zod";
import type { ProvenanceRecord } from "@/core/provenance";
import type { SourceInfo } from "@/core/sources";
import type { BreakerState } from "./resilience";

/** What a caller asks an adapter for. Validated at the API boundary with IndicatorQuerySchema. */
export const QUERY_MODES = ["current", "forecast", "series"] as const;

export const IndicatorQuerySchema = z
  .object({
    indicator: z.string().min(1).max(64),
    mode: z.enum(QUERY_MODES),
    lat: z.number().min(-90).max(90).optional(),
    lon: z.number().min(-180).max(180).optional(),
    /** ISO 3166-1 alpha-3 or OWID_WRL for world aggregates */
    country: z
      .string()
      .regex(/^([A-Z]{3}|OWID_[A-Z]{3,4})$/)
      .optional(),
    /** YYYY-MM-DD, inclusive */
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    days: z.number().int().min(1).max(16).optional(),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: "from must not be after to" });

export type IndicatorQuery = z.infer<typeof IndicatorQuerySchema>;

export interface SourceHealth {
  sourceId: string;
  integration: SourceInfo["integration"];
  /** Runtime state: unknown until the first request in this server process */
  status: "operational" | "degraded" | "down" | "unknown" | "not_connected";
  breaker: BreakerState | "n/a";
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastError: string | null;
  consecutiveFailures: number;
  requests: number;
  cacheHits: number;
  /** Plain-language reason, for placeholders and failures */
  note?: string;
}

export interface DataAdapter {
  id: string;
  describe(): SourceInfo;
  supports(q: Pick<IndicatorQuery, "indicator" | "mode">): boolean;
  /** Never throws raw provider errors: throws ProviderError or returns records (values may be null) */
  fetch(q: IndicatorQuery): Promise<ProvenanceRecord[]>;
  health(): SourceHealth;
  /** One small real request, used by /api/health?probe=1 before demos */
  probe?(): Promise<void>;
}
