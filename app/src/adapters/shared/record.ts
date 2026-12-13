import { getIndicator } from "@/core/indicators";
import { ProvenanceRecordSchema, type ProvenanceRecord } from "@/core/provenance";
import { getSource } from "@/core/sources";
import { redactUrl } from "./resilience";

/** Stable, short, non-cryptographic id (FNV-1a, 64-bit as two 32-bit halves). */
export function stableId(parts: (string | number | null | undefined)[]): string {
  const s = parts.map((p) => String(p ?? "")).join("|");
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x811c9dc5) >>> 0;
  }
  return `rec_${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}

/** "2026-12-13T06:45" (provider time already in UTC) → "2026-12-13T06:45:00Z" */
export function utcFromLocalIso(t: string): string {
  if (/Z$/.test(t)) return t;
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return `${t}T00:00:00Z`;
  return `${t.length === 16 ? `${t}:00` : t}Z`;
}

/** Adds whole days/months/years to a UTC timestamp, returning a UTC ISO string. */
export function addPeriod(isoUtc: string, unit: "day" | "month" | "year", n = 1): string {
  const d = new Date(isoUtc);
  if (unit === "day") d.setUTCDate(d.getUTCDate() + n);
  if (unit === "month") d.setUTCMonth(d.getUTCMonth() + n);
  if (unit === "year") d.setUTCFullYear(d.getUTCFullYear() + n);
  return d.toISOString().replace(".000Z", "Z");
}

export function nowUtc(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
}

type Draft = Omit<ProvenanceRecord, "id" | "source" | "indicator" | "quality" | "updateFrequency" | "expectedLatency"> & {
  sourceId: string;
  datasetId: string;
  url: string;
  indicatorCode: string;
  originalVariable?: string;
  datasetVersion?: string;
  upstream?: { name: string; licence?: string }[];
  flags?: string[];
  limitations?: string[];
  updateFrequency: string;
  expectedLatency?: string;
};

/**
 * Builds a record from an adapter's parsed values, filling source facts from the registry
 * and indicator facts from the catalogue, then parses it with the schema. A record that fails
 * the schema throws: an adapter bug must not reach the UI.
 */
export function makeRecord(d: Draft): ProvenanceRecord {
  const src = getSource(d.sourceId);
  const ind = getIndicator(d.indicatorCode);
  if (!src) throw new Error(`Unknown source ${d.sourceId}`);
  if (!ind) throw new Error(`Unknown indicator ${d.indicatorCode}`);
  const rec: ProvenanceRecord = {
    id: stableId([d.sourceId, d.datasetId, d.indicatorCode, d.kind, d.location.lat, d.location.lon, d.location.country, d.time.validFrom, d.time.issuedAt]),
    kind: d.kind,
    source: {
      providerId: src.id,
      datasetId: d.datasetId,
      datasetVersion: d.datasetVersion,
      url: redactUrl(d.url),
      licence: src.licence,
      attribution: src.attribution,
      attributionUrl: src.attributionUrl,
      upstream: d.upstream,
      originalVariable: d.originalVariable,
    },
    indicator: { code: ind.code, name: ind.name },
    value: d.value,
    unit: d.unit,
    original: d.original,
    location: d.location,
    time: d.time,
    temporalResolution: d.temporalResolution,
    updateFrequency: d.updateFrequency,
    expectedLatency: d.expectedLatency,
    quality: { flags: d.flags ?? [], limitations: [...(d.limitations ?? []), ...src.limitations], validation: [], stale: false },
    processing: d.processing,
    uncertainty: d.uncertainty,
    derivedFrom: d.derivedFrom,
  };
  return ProvenanceRecordSchema.parse(rec);
}
