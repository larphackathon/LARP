import { z } from "zod";

/**
 * The unified observation schema. Every climate value travels as one of these records
 * (spec: docs/architecture.md, "Provenance record"; extended in Prompt 03 with processing
 * status, temporal resolution and the split between source-reported quality, our own
 * validation, scientific uncertainty and freshness). Components must not render a climate
 * value without one.
 *
 * The Zod schema is the single source of truth: the TypeScript type is inferred from it, and
 * every adapter's output is parsed with it before it leaves the data layer.
 */

export const DATA_KIND_VALUES = ["observed", "historical", "modelled", "forecast", "ai_interpretation"] as const;
export const DataKindSchema = z.enum(DATA_KIND_VALUES);

/** ISO 8601 duration such as PT1H, P1D, P1M or P1Y. */
const IsoDuration = z.string().regex(/^P(?!$)(\d+Y)?(\d+M)?(\d+W)?(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+S)?)?$/, "ISO 8601 duration");
/** ISO 8601 timestamp in UTC (Z suffix). Dates without a time are expanded by adapters. */
const UtcTimestamp = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/, "UTC ISO 8601 timestamp");

export const TEMPORAL_RESOLUTIONS = ["instant", "PT15M", "PT1H", "P1D", "P1M", "P3M", "P1Y", "climatology"] as const;
export const TemporalResolutionSchema = z.enum(TEMPORAL_RESOLUTIONS);

export const PROCESSING_STATUSES = [
  /** value exactly as the provider gave it, unit already UCUM-compatible */
  "as_reported",
  /** unit converted by us; originalValue/originalUnit keep the provider's form */
  "unit_converted",
  /** several provider values combined (for example daily to monthly mean) */
  "aggregated",
  /** computed from other records; derivedFrom lists them */
  "derived",
] as const;

export const ValidationResultSchema = z.object({
  check: z.enum([
    "missing",
    "range",
    "unit",
    "duplicate",
    "timestamp",
    "geography",
    "outlier",
    "staleness",
  ]),
  status: z.enum(["pass", "warn", "fail"]),
  detail: z.string(),
});
export type ValidationResult = z.infer<typeof ValidationResultSchema>;

export const ProvenanceRecordSchema = z.object({
  /** Stable hash of provider + dataset + indicator + location + valid time */
  id: z.string().min(8),
  kind: DataKindSchema,

  source: z.object({
    providerId: z.string(),
    datasetId: z.string(),
    datasetVersion: z.string().optional(),
    /** Exact request or landing page, with keys and tokens removed */
    url: z.string().url(),
    licence: z.string(),
    /** Text the UI must display next to the value */
    attribution: z.string(),
    attributionUrl: z.string().url().optional(),
    upstream: z.array(z.object({ name: z.string(), licence: z.string().optional() })).optional(),
    /** The provider's own name for the variable, e.g. "PRECTOTCORR" */
    originalVariable: z.string().optional(),
    /** Set when this value replaces a preferred source that was unavailable */
    substituteFor: z.string().optional(),
  }),

  indicator: z.object({ code: z.string(), name: z.string(), description: z.string().optional() }),
  /** null = no data, never a guess */
  value: z.number().finite().nullable(),
  /** UCUM code, e.g. "ug/m3", "mm", "Cel" */
  unit: z.string(),
  /** Provider's value and unit before any conversion */
  original: z.object({ value: z.number().nullable(), unit: z.string() }).optional(),

  location: z.object({
    /** The point the value describes. For grids, the grid cell the provider resolved to */
    lat: z.number().min(-90).max(90).nullable(),
    lon: z.number().min(-180).max(180).nullable(),
    /** The point we asked for, when it differs from the provider's grid cell */
    requested: z.object({ lat: z.number(), lon: z.number() }).optional(),
    name: z.string().optional(),
    adminArea: z.string().optional(),
    /** ISO 3166-1 alpha-3, or a provider code such as OWID_WRL for aggregates */
    country: z.string().optional(),
    scope: z.enum(["point", "grid_cell", "station", "country", "region", "global"]),
    /** Human description, e.g. "0.5° × 0.625° grid (MERRA-2)" */
    spatialResolution: z.string().optional(),
    elevationM: z.number().optional(),
  }),

  time: z.object({
    /** Start of the period the value describes (UTC) */
    validFrom: UtcTimestamp,
    /** End of the period (exclusive), omitted for instants */
    validTo: UtcTimestamp.optional(),
    /** Forecast or model run time, when the provider gives it */
    issuedAt: UtcTimestamp.optional(),
    /** When our server fetched it: always separate from the valid time */
    retrievedAt: UtcTimestamp,
    /** IANA zone for display only */
    timezone: z.string().optional(),
  }),
  temporalResolution: TemporalResolutionSchema,
  /** How often the provider updates the dataset (ISO 8601 duration) */
  updateFrequency: IsoDuration,
  /** Typical delay between the valid time and availability */
  expectedLatency: IsoDuration.optional(),

  quality: z.object({
    /** 1. Source-reported quality: provider QC flags, verbatim or lightly normalised */
    flags: z.array(z.string()),
    /** Known limitations of this kind of value (always shown on request) */
    limitations: z.array(z.string()),
    /** 2. Validation performed by this application (see src/core/validation.ts) */
    validation: z.array(ValidationResultSchema),
    /** 4. Freshness: computed from validTo, updateFrequency and expectedLatency */
    stale: z.boolean(),
  }),

  processing: z.object({
    status: z.enum(PROCESSING_STATUSES),
    steps: z.array(z.string()),
  }),

  /** 3. Known scientific uncertainty, only from a provider field or a documented method */
  uncertainty: z
    .object({
      type: z.enum(["interval", "ensemble_spread", "probability", "provider_flag"]),
      lower: z.number().optional(),
      upper: z.number().optional(),
      level: z.number().optional(),
      statement: z.string(),
    })
    .optional(),

  derivedFrom: z.array(z.string()).optional(),
  generatedBy: z.object({ provider: z.string(), model: z.string(), promptVersion: z.string() }).optional(),
});

export type ProvenanceRecord = z.infer<typeof ProvenanceRecordSchema>;
/** Alias used in the data-engine docs: an observation is a provenance record. */
export type Observation = ProvenanceRecord;
