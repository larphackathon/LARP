import { getIndicator } from "@/core/indicators";
import type { ProvenanceRecord } from "@/core/provenance";
import { round } from "@/core/units";
import { stableId } from "@/adapters/shared/record";

/**
 * Temporal aggregation of daily or monthly records. Sums for totals (precipitation), means for
 * everything else. A period is computed only when at least MIN_COMPLETENESS of its expected
 * values are present; otherwise the aggregate is null with a flag. The method and completeness
 * are written into each aggregate record, and derivedFrom lists the inputs.
 */
export type Aggregation = "none" | "monthly" | "seasonal" | "annual";
export const MIN_COMPLETENESS = 0.8;

const SUM_INDICATORS = new Set(["precipitation_sum"]);

function periodKey(iso: string, agg: Exclude<Aggregation, "none">): { key: string; from: string; to: string } {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const pad = (n: number) => String(n).padStart(2, "0");
  if (agg === "monthly") {
    const next = m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`;
    return { key: `${y}-${pad(m)}`, from: `${y}-${pad(m)}-01T00:00:00Z`, to: `${next}-01T00:00:00Z` };
  }
  if (agg === "annual") return { key: `${y}`, from: `${y}-01-01T00:00:00Z`, to: `${y + 1}-01-01T00:00:00Z` };
  // Meteorological seasons: DJF (December counted with the following year), MAM, JJA, SON.
  const seasonStart = m === 12 ? 12 : m <= 2 ? 12 : m <= 5 ? 3 : m <= 8 ? 6 : 9;
  const sy = m <= 2 ? y - 1 : y;
  const name = { 12: "DJF", 3: "MAM", 6: "JJA", 9: "SON" }[seasonStart]!;
  const endM = seasonStart + 3 > 12 ? seasonStart + 3 - 12 : seasonStart + 3;
  const ey = seasonStart === 12 ? sy + 1 : sy;
  return { key: `${seasonStart === 12 ? sy + 1 : sy}-${name}`, from: `${sy}-${pad(seasonStart)}-01T00:00:00Z`, to: `${ey}-${pad(endM)}-01T00:00:00Z` };
}

function expectedCount(fromIso: string, toIso: string, res: ProvenanceRecord["temporalResolution"]): number {
  const days = Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 864e5);
  if (res === "P1D") return days;
  if (res === "P1M") return Math.round(days / 30.44);
  return 1;
}

export function aggregate(records: ProvenanceRecord[], agg: Aggregation, indicator: string): ProvenanceRecord[] {
  if (agg === "none" || !records.length) return records;
  const def = getIndicator(indicator);
  const res = records[0].temporalResolution;
  if (res !== "P1D" && res !== "P1M") return records; // already coarse (annual) or instantaneous
  if (records.some((r) => r.source.providerId !== records[0].source.providerId || r.kind !== records[0].kind)) {
    throw new Error("Refusing to aggregate records from different sources or kinds together");
  }
  const isSum = SUM_INDICATORS.has(indicator);
  const groups = new Map<string, { from: string; to: string; recs: ProvenanceRecord[] }>();
  for (const r of records) {
    const p = periodKey(r.time.validFrom, agg);
    const g = groups.get(p.key) ?? { from: p.from, to: p.to, recs: [] };
    g.recs.push(r);
    groups.set(p.key, g);
  }
  // Staleness describes whether the dataset is current, so it follows the newest input record.
  // Old periods are not "stale" just because they are old (every past month fails a per-record age test).
  const newest = records.reduce((a, b) => (b.time.validFrom > a.time.validFrom ? b : a));
  const seriesStale = newest.quality.stale;
  const out: ProvenanceRecord[] = [];
  for (const [key, g] of groups) {
    const first = g.recs[0];
    const present = g.recs.map((r) => r.value).filter((v): v is number => typeof v === "number");
    const expected = expectedCount(g.from, g.to, res);
    const completeness = expected ? present.length / expected : 0;
    // Monthly inputs must be complete: a year or season missing two months of a seasonal variable
    // (say November and December for CO₂) would be biased, not just noisier.
    const minimum = res === "P1M" ? 1 : MIN_COMPLETENESS;
    const ok = completeness >= minimum;
    const value = ok ? round(isSum ? present.reduce((a, b) => a + b, 0) : present.reduce((a, b) => a + b, 0) / present.length, 3) : null;
    const resolution = agg === "monthly" ? "P1M" : agg === "annual" ? "P1Y" : "P3M";
    const method = `${isSum ? "sum" : "mean"} of ${present.length} of ${expected} expected ${res === "P1D" ? "daily" : "monthly"} values (${Math.round(completeness * 100)}% complete; minimum ${minimum * 100}%)`;
    out.push({
      ...first,
      id: stableId([first.source.providerId, first.indicator.code, agg, key, first.location.lat, first.location.lon, first.location.country]),
      value,
      original: undefined,
      time: { validFrom: g.from, validTo: g.to, retrievedAt: first.time.retrievedAt, timezone: first.time.timezone },
      temporalResolution: resolution,
      processing: { status: "aggregated", steps: [...first.processing.steps.filter((s) => s.startsWith("converted")), method] },
      quality: {
        ...first.quality,
        flags: [...new Set(g.recs.flatMap((r) => r.quality.flags))].concat(ok ? [] : [`incomplete period: ${method}`]),
        validation: [],
        stale: seriesStale,
      },
      uncertainty: undefined,
      derivedFrom: g.recs.map((r) => r.id),
      indicator: { ...first.indicator, description: def ? `${agg} ${isSum ? "total" : "mean"}` : undefined },
    });
  }
  return out.sort((a, b) => a.time.validFrom.localeCompare(b.time.validFrom));
}
