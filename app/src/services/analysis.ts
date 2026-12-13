import { getIndicator } from "@/core/indicators";
import type { ProvenanceRecord } from "@/core/provenance";
import { getSource } from "@/core/sources";
import type { MethodId } from "./methods";
import {
  baselineMean,
  change,
  decimalYear,
  decomposeMonthly,
  histogram,
  linearTrend,
  mean,
  monthlyClimatology,
  movingAverage,
  present,
  robustOutliers,
  summarise,
  type Decomposition,
  type Histogram,
  type Insufficient,
  type Point,
  type Summary,
  type TrendResult,
} from "./stats";

/**
 * Series analysis: turns the provenance records of ONE indicator, from ONE source, at ONE place
 * or scope into the comparisons, trend and statistics the dashboard shows and the AI assistant
 * will read. Pure: no fetching. Every number keeps a reference to the record ids it came from.
 */

export type Resolution = ProvenanceRecord["temporalResolution"];

export interface ValueRef {
  recordId: string;
  /** Start of the valid period (UTC) */
  t: string;
  value: number;
}

export type ComparisonKind = "previous_period" | "year_over_year" | "baseline" | "selection_mean";

export type Comparison =
  | {
      kind: ComparisonKind;
      status: "ok";
      label: string;
      current: ValueRef;
      /** The reference value, or the baseline mean */
      reference: { value: number; label: string; recordIds: string[] };
      absolute: number;
      percent: number | null;
      method: MethodId;
    }
  | { kind: ComparisonKind; status: "not_applicable"; label: string; reason: string; method: MethodId };

export type TrendDirection = "rising" | "falling" | "no_clear_trend" | "not_assessed";

export interface SeriesAnalysis {
  indicator: { code: string; name: string; unit: string; unitLabel: string };
  sourceId: string;
  sourceName: string;
  datasetId: string;
  kind: ProvenanceRecord["kind"];
  temporalResolution: Resolution;
  scope: { type: ProvenanceRecord["location"]["scope"]; name: string | null; country?: string; lat?: number | null; lon?: number | null };
  period: { from: string; to: string } | null;
  completeness: { present: number; total: number };
  latest: ValueRef | null;
  comparisons: Comparison[];
  trend: (TrendResult & { perDecade: number; perDecadeStdError: number }) | Insufficient | { status: "not_computed"; reason: string };
  trendDirection: TrendDirection;
  summary: Summary;
  movingAverage: { window: number; label: string; points: Point[] } | null;
  outliers: { t: string; v: number; z: number }[];
  climatology: { fromYear: number; toYear: number; months: { month: number; mean: number | null; years: number }[] } | null;
  decomposition: Decomposition | Insufficient | null;
  histogram: Histogram | null;
  /** Methods used, in the order they appear */
  methods: MethodId[];
  /** Limitations from the records and from the analysis */
  limitations: string[];
  /** Stale records in the selection */
  staleCount: number;
  retrievedAt: string | null;
}

export interface AnalyseOptions {
  /** Baseline years, used only when the data covers them; never applied to provider anomalies */
  baseline?: [number, number];
  /** Moving-average window in periods; defaults by resolution */
  movingAverageWindow?: number;
}

const MIN_TREND_SPAN_YEARS = 10;

export function toPoints(records: ProvenanceRecord[]): Point[] {
  return records.map((r) => ({ t: r.time.validFrom, t2: r.time.validTo, v: r.value }));
}

function ref(r: ProvenanceRecord): ValueRef {
  return { recordId: r.id, t: r.time.validFrom, value: r.value as number };
}

function shiftYear(iso: string, years: number): string {
  return `${String(Number(iso.slice(0, 4)) + years).padStart(4, "0")}${iso.slice(4)}`;
}

const PERIOD_WORD: Partial<Record<Resolution, string>> = { P1D: "day", P1M: "month", P3M: "season", P1Y: "year" };

function defaultWindow(res: Resolution): { window: number; label: string } | null {
  if (res === "P1Y") return { window: 10, label: "10-year" };
  if (res === "P1M") return { window: 12, label: "12-month" };
  if (res === "P1D") return { window: 7, label: "7-day" };
  if (res === "P3M") return { window: 4, label: "4-season" };
  return null;
}

/** Provider series that are already anomalies against the provider's baseline. */
const PROVIDER_ANOMALIES: Record<string, string> = { global_temperature_anomaly: "1951–1980 (GISTEMP)" };

export function analyseSeries(records: ProvenanceRecord[], opts: AnalyseOptions = {}): SeriesAnalysis | null {
  if (!records.length) return null;
  const first = records[0];
  if (records.some((r) => r.source.providerId !== first.source.providerId || r.indicator.code !== first.indicator.code || r.temporalResolution !== first.temporalResolution)) {
    throw new Error("analyseSeries needs records of one indicator, source and resolution");
  }
  const sorted = [...records].sort((a, b) => a.time.validFrom.localeCompare(b.time.validFrom));
  const def = getIndicator(first.indicator.code);
  const res = first.temporalResolution;
  const points = toPoints(sorted);
  const withValue = sorted.filter((r) => r.value !== null);
  const latestRec = withValue.at(-1) ?? null;
  const methods: MethodId[] = ["latest_value"];
  const limitations = new Set<string>(sorted.flatMap((r) => r.quality.limitations));
  if (sorted.some((r) => r.processing.status === "aggregated")) methods.push("temporal_aggregation");

  // ── Comparisons ──
  const comparisons: Comparison[] = [];
  const word = PERIOD_WORD[res] ?? "period";
  if (latestRec) {
    const idx = sorted.indexOf(latestRec);
    const prev = idx > 0 ? sorted[idx - 1] : undefined;
    methods.push("previous_period");
    if (!prev) comparisons.push({ kind: "previous_period", status: "not_applicable", label: `vs previous ${word}`, reason: "The selection has no earlier period.", method: "previous_period" });
    else if (prev.time.validTo && prev.time.validTo !== latestRec.time.validFrom)
      comparisons.push({ kind: "previous_period", status: "not_applicable", label: `vs previous ${word}`, reason: "The periods are not consecutive in this selection.", method: "previous_period" });
    else if (prev.value === null)
      comparisons.push({ kind: "previous_period", status: "not_applicable", label: `vs previous ${word}`, reason: `The previous ${word} has no value in the source.`, method: "previous_period" });
    else {
      const c = change(prev.value, latestRec.value);
      comparisons.push({
        kind: "previous_period",
        status: "ok",
        label: `vs previous ${word}`,
        current: ref(latestRec),
        reference: { value: prev.value, label: prev.time.validFrom, recordIds: [prev.id] },
        absolute: c.absolute!,
        percent: c.percent,
        method: "previous_period",
      });
    }

    if (res !== "P1Y" && res !== "instant" && res !== "PT1H" && res !== "PT15M" && res !== "climatology") {
      methods.push("year_over_year");
      const target = shiftYear(latestRec.time.validFrom, -1);
      const ly = sorted.find((r) => r.time.validFrom === target);
      if (!ly || ly.value === null)
        comparisons.push({ kind: "year_over_year", status: "not_applicable", label: `vs same ${word} a year earlier`, reason: ly ? "That period has no value in the source." : "The selection does not reach back a year.", method: "year_over_year" });
      else {
        const c = change(ly.value, latestRec.value);
        comparisons.push({
          kind: "year_over_year",
          status: "ok",
          label: `vs same ${word} a year earlier`,
          current: ref(latestRec),
          reference: { value: ly.value, label: ly.time.validFrom, recordIds: [ly.id] },
          absolute: c.absolute!,
          percent: c.percent,
          method: "year_over_year",
        });
      }
    }

    // Baseline: never on provider anomalies (that would subtract a second baseline).
    const providerBase = PROVIDER_ANOMALIES[first.indicator.code];
    if (providerBase) {
      comparisons.push({
        kind: "baseline",
        status: "not_applicable",
        label: "vs baseline",
        reason: `Values are already anomalies relative to ${providerBase}; the value itself is the comparison with that baseline.`,
        method: "baseline_comparison",
      });
    } else if (opts.baseline && (res === "P1M" || res === "P1Y" || res === "P3M")) {
      methods.push("baseline_comparison");
      const [by0, by1] = opts.baseline;
      const sameCal = (r: ProvenanceRecord) => res === "P1Y" || r.time.validFrom.slice(5, 7) === latestRec.time.validFrom.slice(5, 7);
      const basePts = toPoints(sorted.filter(sameCal));
      const b = baselineMean(basePts, by0, by1, 1);
      if (b.mean === null)
        comparisons.push({ kind: "baseline", status: "not_applicable", label: `vs ${by0}–${by1} average`, reason: `Only ${b.n} of ${b.expected} baseline values are in the selection (80% needed).`, method: "baseline_comparison" });
      else {
        const c = change(b.mean, latestRec.value);
        const ids = sorted.filter((r) => sameCal(r) && Number(r.time.validFrom.slice(0, 4)) >= by0 && Number(r.time.validFrom.slice(0, 4)) <= by1 && r.value !== null).map((r) => r.id);
        comparisons.push({
          kind: "baseline",
          status: "ok",
          label: `vs ${by0}–${by1} average${res === "P1Y" ? "" : ` for the same ${word}`}`,
          current: ref(latestRec),
          reference: { value: b.mean, label: `mean of ${b.n} values, ${by0}–${by1}`, recordIds: ids },
          absolute: c.absolute!,
          percent: c.percent,
          method: "baseline_comparison",
        });
      }
    }

    // Selection mean, same calendar period.
    if (res === "P1M" || res === "P1Y" || res === "P3M" || res === "P1D") {
      methods.push("selection_mean_comparison");
      const others = sorted.filter(
        (r) => r !== latestRec && r.value !== null && (res === "P1Y" || res === "P1D" ? true : r.time.validFrom.slice(5, 7) === latestRec.time.validFrom.slice(5, 7)),
      );
      const m = mean(others.map((r) => r.value as number));
      const minN = res === "P1D" ? 7 : 3;
      if (m === null || others.length < minN)
        comparisons.push({
          kind: "selection_mean",
          status: "not_applicable",
          label: "vs average of the selection",
          reason: `Needs at least ${minN} other ${res === "P1M" || res === "P3M" ? `values for the same ${word}` : "values"} in the selection; ${others.length} available.`,
          method: "selection_mean_comparison",
        });
      else {
        const c = change(m, latestRec.value);
        const span = `${others[0].time.validFrom.slice(0, res === "P1D" ? 10 : 4)} to ${others.at(-1)!.time.validFrom.slice(0, res === "P1D" ? 10 : 4)}`;
        comparisons.push({
          kind: "selection_mean",
          status: "ok",
          label: res === "P1M" || res === "P3M" ? `vs average for the same ${word}, ${span}` : `vs average of the selection, ${span}`,
          current: ref(latestRec),
          reference: { value: m, label: `mean of ${others.length} values, ${span}`, recordIds: others.map((r) => r.id) },
          absolute: c.absolute!,
          percent: c.percent,
          method: "selection_mean_comparison",
        });
      }
    }
  }

  // ── Trend ──
  const pts = present(points);
  const spanYears = pts.length > 1 ? decimalYear(pts.at(-1)!) - decimalYear(pts[0]) : 0;
  let trend: SeriesAnalysis["trend"];
  if (res !== "P1Y" && spanYears < MIN_TREND_SPAN_YEARS) {
    trend = {
      status: "not_computed",
      reason: `The selection spans ${spanYears.toFixed(1)} years. A linear trend on ${word === "day" ? "daily" : word === "month" ? "monthly" : "sub-annual"} data needs at least ${MIN_TREND_SPAN_YEARS} years, so the seasonal cycle and weather do not pose as a trend.`,
    };
  } else {
    methods.push("linear_trend");
    const t = linearTrend(points);
    trend = t.status === "ok" ? { ...t, perDecade: t.slopePerYear * 10, perDecadeStdError: t.slopeStdError * 10 } : t;
  }
  const trendDirection: TrendDirection = trend.status !== "ok" ? "not_assessed" : !trend.significant ? "no_clear_trend" : trend.slopePerYear > 0 ? "rising" : "falling";

  // ── Smoothing, screening, distribution, seasonality ──
  const win = opts.movingAverageWindow ? { window: opts.movingAverageWindow, label: `${opts.movingAverageWindow}-${word}` } : defaultWindow(res);
  const ma = win && points.length >= win.window * 2 ? { ...win, points: movingAverage(points, win.window) } : null;
  if (ma) methods.push("moving_average");
  const outliers = robustOutliers(points);
  methods.push("outliers");
  const hist = histogram(pts.map((p) => p.v));
  if (hist) methods.push("distribution");

  let climatology: SeriesAnalysis["climatology"] = null;
  let decomposition: SeriesAnalysis["decomposition"] = null;
  if (res === "P1M" && pts.length >= 24) {
    const y0 = Number(pts[0].t.slice(0, 4));
    const y1 = Number(pts.at(-1)!.t.slice(0, 4));
    climatology = { fromYear: y0, toYear: y1, months: monthlyClimatology(points, y0, y1) };
    methods.push("monthly_climatology");
    // Decompose the most recent run of consecutive months (up to 30 years).
    const recent = points.slice(-360);
    decomposition = decomposeMonthly(recent);
    methods.push("seasonal_decomposition");
  }

  const src = getSource(first.source.providerId);
  return {
    indicator: { code: first.indicator.code, name: first.indicator.name, unit: first.unit, unitLabel: def?.unitLabel ?? first.unit },
    sourceId: first.source.providerId,
    sourceName: src?.name ?? first.source.providerId,
    datasetId: first.source.datasetId,
    kind: first.kind,
    temporalResolution: res,
    scope: { type: first.location.scope, name: first.location.name ?? null, country: first.location.country, lat: first.location.lat, lon: first.location.lon },
    period: { from: sorted[0].time.validFrom, to: sorted.at(-1)!.time.validTo ?? sorted.at(-1)!.time.validFrom },
    completeness: { present: pts.length, total: points.length },
    latest: latestRec ? ref(latestRec) : null,
    comparisons,
    trend,
    trendDirection,
    summary: summarise(points),
    movingAverage: ma,
    outliers,
    climatology,
    decomposition,
    histogram: hist,
    methods,
    limitations: [...limitations],
    staleCount: sorted.filter((r) => r.quality.stale).length,
    retrievedAt: sorted.map((r) => r.time.retrievedAt).sort().at(-1) ?? null,
  };
}

// ── Compatibility of two series ──────────────────────────────────────────────

export interface Compatibility {
  comparable: boolean;
  /** Reasons the comparison is refused */
  blockers: string[];
  /** Differences the reader must know about */
  notes: string[];
}

/**
 * Whether two series can be drawn on one axis or compared. Same indicator definition and unit
 * and resolution are required. Different sources of the same indicator are allowed with a note
 * (different grids or methods); observed and modelled values are never treated as one series.
 */
export function compatibility(a: ProvenanceRecord[], b: ProvenanceRecord[]): Compatibility {
  const blockers: string[] = [];
  const notes: string[] = [];
  const ra = a[0];
  const rb = b[0];
  if (!ra || !rb) return { comparable: false, blockers: ["One of the series has no records."], notes };
  if (ra.indicator.code !== rb.indicator.code) blockers.push(`Different indicators (${ra.indicator.name} vs ${rb.indicator.name}).`);
  if (ra.unit !== rb.unit) blockers.push(`Different units (${ra.unit} vs ${rb.unit}).`);
  if (ra.temporalResolution !== rb.temporalResolution) blockers.push(`Different time resolutions (${ra.temporalResolution} vs ${rb.temporalResolution}).`);
  if ((ra.kind === "observed") !== (rb.kind === "observed")) blockers.push(`Observed values are not compared with ${ra.kind === "observed" ? rb.kind : ra.kind} estimates on one axis.`);
  if (ra.source.providerId !== rb.source.providerId)
    notes.push(`Different sources (${getSource(ra.source.providerId)?.name} and ${getSource(rb.source.providerId)?.name}): grids and methods differ.`);
  if (ra.source.datasetId !== rb.source.datasetId && ra.source.providerId === rb.source.providerId) notes.push("Different datasets from the same provider.");
  return { comparable: blockers.length === 0, blockers, notes };
}
