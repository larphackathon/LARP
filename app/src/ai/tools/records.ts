import "server-only";
import type { ProvenanceRecord } from "@/core/provenance";
import { getSource } from "@/core/sources";
import type { SourceRef } from "../types";

/**
 * Helpers that turn provenance records into the compact shapes tools return to the model, and
 * into the source list shown under an answer. Sources are built only from records and the source
 * registry, so a citation always points at data the app actually retrieved.
 */

export interface CompactRecord {
  recordId: string;
  indicator: string;
  value: number | null;
  unit: string;
  kind: string;
  validFrom: string;
  validTo: string | null;
  place: string | null;
  country: string | null;
  lat: number | null;
  lon: number | null;
  stale: boolean;
  source: string;
}

const round = (v: number | null) => (v === null ? null : Math.round(v * 1000) / 1000);

export function compact(r: ProvenanceRecord): CompactRecord {
  return {
    recordId: r.id,
    indicator: r.indicator.code,
    value: round(r.value),
    unit: r.unit,
    kind: r.kind,
    validFrom: r.time.validFrom,
    validTo: r.time.validTo ?? null,
    place: r.location.name ?? null,
    country: r.location.country ?? null,
    lat: r.location.lat,
    lon: r.location.lon,
    stale: r.quality.stale,
    source: `${r.source.providerId}/${r.source.datasetId}`,
  };
}

/** One SourceRef per provider + dataset, with the period the records cover and the latest retrieval time. */
export function sourcesFromRecords(records: ProvenanceRecord[]): SourceRef[] {
  const by = new Map<string, SourceRef & { _from: string; _to: string; _ret: string }>();
  for (const r of records) {
    const key = `${r.source.providerId}|${r.source.datasetId}`;
    const to = r.time.validTo ?? r.time.validFrom;
    const cur = by.get(key);
    if (!cur) {
      const reg = getSource(r.source.providerId);
      by.set(key, {
        sourceId: r.source.providerId,
        name: reg?.name ?? r.source.providerId,
        dataset: r.source.datasetId,
        url: r.source.attributionUrl ?? reg?.attributionUrl ?? r.source.url,
        licence: r.source.licence,
        attribution: r.source.attribution,
        kind: r.kind,
        coverage: r.location.spatialResolution ?? reg?.coverage,
        _from: r.time.validFrom,
        _to: to,
        _ret: r.time.retrievedAt,
      });
    } else {
      if (r.time.validFrom < cur._from) cur._from = r.time.validFrom;
      if (to > cur._to) cur._to = to;
      if (r.time.retrievedAt > cur._ret) cur._ret = r.time.retrievedAt;
      if (cur.kind !== r.kind) cur.kind = "mixed";
    }
  }
  return [...by.values()].map(({ _from, _to, _ret, ...s }) => ({ ...s, period: { from: _from, to: _to }, retrievedAt: _ret }));
}

/** A registry source as a citation (for catalogue answers that carry no records). */
export function registrySource(id: string): SourceRef | null {
  const s = getSource(id);
  if (!s) return null;
  return { sourceId: s.id, name: s.name, url: s.attributionUrl, licence: s.licence, attribution: s.attribution, coverage: s.coverage };
}
