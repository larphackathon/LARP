import { getIndicator } from "./indicators";
import type { ProvenanceRecord, ValidationResult } from "./provenance";

/**
 * Validation performed by this application. Every check appends a result to
 * record.quality.validation; nothing is removed, clipped or "fixed". A failed check keeps the
 * record and says so, so the UI and the AI can show the problem instead of hiding it.
 *
 * These checks are sanity checks, not scientific validation: they catch broken units, impossible
 * values, bad timestamps and duplicates. They do not tell you a value is accurate.
 */

const DURATION_MS: Record<string, number> = { Y: 365.25 * 864e5, M: 30.44 * 864e5, W: 7 * 864e5, D: 864e5, H: 36e5, S: 1e3 };

/** Converts an ISO 8601 duration to milliseconds (months and years approximated). */
export function durationMs(iso: string): number {
  const m = iso.match(/^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!m) throw new Error(`Invalid ISO 8601 duration: ${iso}`);
  const [, y, mo, w, d, h, mi, s] = m.map((x) => (x ? Number(x) : 0));
  return y * DURATION_MS.Y + mo * DURATION_MS.M + w * DURATION_MS.W + d * DURATION_MS.D + h * DURATION_MS.H + mi * 6e4 + s * DURATION_MS.S;
}

/**
 * Freshness rule (architecture.md): a value is stale once the newest data we hold is older than
 * update frequency + expected latency allow. Forecasts are judged by their issue time.
 */
export function isStale(r: Pick<ProvenanceRecord, "kind" | "time" | "updateFrequency" | "expectedLatency">, now = Date.now()): boolean {
  const reference = r.kind === "forecast" ? (r.time.issuedAt ?? r.time.retrievedAt) : (r.time.validTo ?? r.time.validFrom);
  const allowed = durationMs(r.updateFrequency) * 2 + (r.expectedLatency ? durationMs(r.expectedLatency) : 0);
  return now - Date.parse(reference) > allowed;
}

/** Great-circle distance in km (haversine). */
export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export interface ValidateOptions {
  now?: number;
  /** Distance in km beyond which a grid cell is flagged as far from the requested point */
  maxGridOffsetKm?: number;
}

/** Checks one record on its own: missing, unit, range, timestamp, geography, staleness. */
export function validateRecord(r: ProvenanceRecord, opts: ValidateOptions = {}): ValidationResult[] {
  const now = opts.now ?? Date.now();
  const out: ValidationResult[] = [];
  const def = getIndicator(r.indicator.code);

  // Missing
  out.push(
    r.value === null
      ? { check: "missing", status: "warn", detail: "No value from the provider for this time; stored as null, not estimated." }
      : { check: "missing", status: "pass", detail: "Value present." },
  );

  // Unit
  if (!def) {
    out.push({ check: "unit", status: "fail", detail: `Indicator ${r.indicator.code} is not in the catalogue.` });
  } else if (def.unit !== r.unit) {
    out.push({ check: "unit", status: "fail", detail: `Expected unit ${def.unit}, got ${r.unit}.` });
  } else {
    out.push({ check: "unit", status: "pass", detail: `Unit ${r.unit} matches the catalogue.` });
  }

  // Physical range
  if (def?.plausibleRange && typeof r.value === "number") {
    const [lo, hi] = def.plausibleRange;
    out.push(
      r.value < lo || r.value > hi
        ? { check: "range", status: "fail", detail: `${r.value} is outside the plausible range ${lo} to ${hi} ${def.unit}.` }
        : { check: "range", status: "pass", detail: `Within ${lo} to ${hi} ${def.unit}.` },
    );
  }

  // Timestamps
  const from = Date.parse(r.time.validFrom);
  const to = r.time.validTo ? Date.parse(r.time.validTo) : from;
  const retrieved = Date.parse(r.time.retrievedAt);
  const problems: string[] = [];
  if (Number.isNaN(from) || Number.isNaN(to) || Number.isNaN(retrieved)) problems.push("unparseable timestamp");
  if (to < from) problems.push("validTo is before validFrom");
  if (r.kind !== "forecast" && from > retrieved + 60 * 60 * 1000) problems.push("non-forecast value describes the future");
  if (r.kind === "forecast" && r.time.issuedAt && to < Date.parse(r.time.issuedAt)) problems.push("forecast period ends before its issue time");
  if (retrieved > now + 5 * 60 * 1000) problems.push("retrieval time is in the future");
  out.push(
    problems.length
      ? { check: "timestamp", status: "fail", detail: problems.join("; ") + "." }
      : { check: "timestamp", status: "pass", detail: "Valid time and retrieval time are consistent." },
  );

  // Geography
  const { lat, lon, requested, scope } = r.location;
  if (scope === "global" || scope === "country" || scope === "region") {
    out.push({ check: "geography", status: "pass", detail: `Area value (${scope}); no point coordinates expected.` });
  } else if (lat === null || lon === null) {
    out.push({ check: "geography", status: "fail", detail: "Point value without coordinates." });
  } else if (requested) {
    const km = distanceKm(requested, { lat, lon });
    const max = opts.maxGridOffsetKm ?? 50;
    out.push(
      km > max
        ? { check: "geography", status: "warn", detail: `Provider grid point is ${km.toFixed(1)} km from the requested point.` }
        : { check: "geography", status: "pass", detail: `Provider grid point is ${km.toFixed(1)} km from the requested point.` },
    );
  } else {
    out.push({ check: "geography", status: "pass", detail: "Coordinates within valid ranges." });
  }

  // Staleness
  const stale = isStale(r, now);
  out.push(
    stale
      ? { check: "staleness", status: "warn", detail: `Older than the source's update cycle (${r.updateFrequency}${r.expectedLatency ? ` + ${r.expectedLatency} latency` : ""}).` }
      : { check: "staleness", status: "pass", detail: "Within the source's update cycle." },
  );

  return out;
}

/**
 * Checks a series of records of one indicator from one source: duplicates and outliers.
 * Outliers use a robust z-score (median absolute deviation); they are flagged, never dropped,
 * because extremes are often the real story in climate data.
 */
export function validateSeries(records: ProvenanceRecord[], zThreshold = 5): Map<string, ValidationResult[]> {
  const results = new Map<string, ValidationResult[]>();
  const add = (id: string, v: ValidationResult) => results.set(id, [...(results.get(id) ?? []), v]);

  const seen = new Map<string, string>();
  for (const r of records) {
    const key = `${r.source.providerId}|${r.indicator.code}|${r.location.lat}|${r.location.lon}|${r.location.country}|${r.time.validFrom}|${r.time.issuedAt ?? ""}`;
    const first = seen.get(key);
    if (first) add(r.id, { check: "duplicate", status: "fail", detail: `Duplicate of record ${first} (same source, place and valid time).` });
    else seen.set(key, r.id);
  }

  const values = records.map((r) => r.value).filter((v): v is number => typeof v === "number");
  if (values.length >= 8) {
    const median = quantile(values, 0.5);
    const mad = quantile(values.map((v) => Math.abs(v - median)), 0.5);
    if (mad > 0) {
      for (const r of records) {
        if (typeof r.value !== "number") continue;
        const z = (0.6745 * (r.value - median)) / mad;
        if (Math.abs(z) > zThreshold) {
          add(r.id, { check: "outlier", status: "warn", detail: `Robust z-score ${z.toFixed(1)} against this series (median ${median}). Flagged for review, not removed.` });
        }
      }
    }
  }
  return results;
}

function quantile(xs: number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

/** Runs record and series checks and writes results and the stale flag into each record. */
export function applyValidation(records: ProvenanceRecord[], opts: ValidateOptions = {}): ProvenanceRecord[] {
  // Only compare like with like: one provider, indicator, resolution, kind and place per series.
  const groups = new Map<string, ProvenanceRecord[]>();
  for (const r of records) {
    const k = `${r.source.providerId}|${r.indicator.code}|${r.temporalResolution}|${r.kind}|${r.location.country ?? `${r.location.lat},${r.location.lon}`}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const series = new Map<string, ValidationResult[]>();
  for (const g of groups.values()) for (const [id, v] of validateSeries(g)) series.set(id, [...(series.get(id) ?? []), ...v]);
  return records.map((r) => {
    const results = [...validateRecord(r, opts), ...(series.get(r.id) ?? [])];
    return { ...r, quality: { ...r.quality, validation: results, stale: isStale(r, opts.now) } };
  });
}

/** Worst status across a record's validation results, for compact display. */
export function worstStatus(results: ValidationResult[]): "pass" | "warn" | "fail" {
  if (results.some((r) => r.status === "fail")) return "fail";
  if (results.some((r) => r.status === "warn")) return "warn";
  return "pass";
}
