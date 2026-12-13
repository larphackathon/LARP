/**
 * Statistical analysis engine. Pure functions with no I/O, used on the server by the analytics,
 * comparison and insight services, and safe to import in the browser.
 *
 * Every method here has an entry in METHODS (src/services/methods.ts) that says what it computes,
 * what it assumes, how it treats missing values and what it cannot tell you. Rules kept throughout:
 *   - missing values (null) are never filled, interpolated or treated as zero;
 *   - a method that lacks enough data returns `insufficient` instead of a number;
 *   - "significant" is only ever said when a test was run, and the test is named.
 */

export interface Point {
  /** Start of the period (UTC ISO 8601) */
  t: string;
  /** End of the period (exclusive), when known; used for the period midpoint */
  t2?: string;
  v: number | null;
}

export type Insufficient = { status: "insufficient"; reason: string; n: number };

const YEAR_MS = 365.2425 * 864e5;

/** Midpoint of a period as a decimal year (e.g. July 2020 ≈ 2020.54). */
export function decimalYear(p: Pick<Point, "t" | "t2">): number {
  const a = Date.parse(p.t);
  const b = p.t2 ? Date.parse(p.t2) : a;
  return 1970 + (a + b) / 2 / YEAR_MS;
}

export function present(points: Point[]): (Point & { v: number })[] {
  return points.filter((p): p is Point & { v: number } => typeof p.v === "number" && Number.isFinite(p.v));
}

export function mean(xs: number[]): number | null {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

/** Sample standard deviation (n − 1). */
export function stdDev(xs: number[]): number | null {
  if (xs.length < 2) return null;
  const m = mean(xs)!;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
}

/** Quantile with linear interpolation between order statistics (type 7, the R and NumPy default). */
export function quantile(xs: number[], q: number): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

export function median(xs: number[]): number | null {
  return quantile(xs, 0.5);
}

/** Absolute and percentage change from `from` to `to`. Percentage is null when `from` is 0 or the signs differ. */
export function change(from: number | null, to: number | null): { absolute: number | null; percent: number | null } {
  if (from === null || to === null) return { absolute: null, percent: null };
  const absolute = to - from;
  const percent = from === 0 || Math.sign(from) !== Math.sign(to) ? null : (absolute / Math.abs(from)) * 100;
  return { absolute, percent };
}

/**
 * Trailing moving average over `window` consecutive points. A window that contains any missing
 * value gives null: averaging over a gap would silently change what the window means.
 */
export function movingAverage(points: Point[], window: number): Point[] {
  if (window < 2) return points.map((p) => ({ ...p }));
  return points.map((p, i) => {
    if (i < window - 1) return { t: p.t, t2: p.t2, v: null };
    const slice = points.slice(i - window + 1, i + 1);
    if (slice.some((s) => s.v === null)) return { t: p.t, t2: p.t2, v: null };
    return { t: p.t, t2: p.t2, v: slice.reduce((a, s) => a + (s.v as number), 0) / window };
  });
}

// ── Student's t distribution ────────────────────────────────────────────────

function logGamma(x: number): number {
  // Lanczos approximation (g = 7, n = 9), accurate to ~1e-15 for x > 0.
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  x -= 1;
  let a = c[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Continued fraction for the incomplete beta function (modified Lentz). */
function betacf(a: number, b: number, x: number): number {
  const MAXIT = 300;
  const EPS = 3e-14;
  const FPMIN = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

/** Regularised incomplete beta function I_x(a, b). */
export function incompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
}

/** Two-sided p-value of a t statistic with `df` degrees of freedom. */
export function tTestTwoSided(t: number, df: number): number {
  if (!Number.isFinite(t)) return 0;
  return incompleteBeta(df / (df + t * t), df / 2, 0.5);
}

// ── Linear trend ────────────────────────────────────────────────────────────

export const SIGNIFICANCE_LEVEL = 0.05;
export const MIN_TREND_POINTS = 10;

export interface TrendResult {
  status: "ok";
  /** Units per year */
  slopePerYear: number;
  intercept: number;
  /** Standard error of the slope after the autocorrelation adjustment */
  slopeStdError: number;
  n: number;
  /** Effective sample size after the lag-1 autocorrelation adjustment */
  nEffective: number;
  lag1Autocorrelation: number;
  rSquared: number;
  tStatistic: number;
  pValue: number;
  /** Two-sided t-test at SIGNIFICANCE_LEVEL with the effective sample size */
  significant: boolean;
  /** Fitted values at the first and last point with data, for drawing the line */
  line: { from: { x: number; y: number }; to: { x: number; y: number } };
  /** Decimal-year span of the data used */
  span: [number, number];
}

/**
 * Ordinary least squares trend against time, with the slope's standard error inflated for lag-1
 * autocorrelation of the residuals (effective sample size n·(1−r1)/(1+r1), Santer et al. 2000,
 * J. Geophys. Res. 105(D6)). Significance is a two-sided t-test on n_eff − 2 degrees of freedom.
 * Missing values are skipped; x is the period midpoint, so uneven gaps are handled correctly.
 */
export function linearTrend(points: Point[]): TrendResult | Insufficient {
  const pts = present(points);
  const n = pts.length;
  if (n < MIN_TREND_POINTS) return { status: "insufficient", reason: `A trend needs at least ${MIN_TREND_POINTS} values; ${n} available.`, n };
  const xs = pts.map(decimalYear);
  const ys = pts.map((p) => p.v);
  const mx = mean(xs)!;
  const my = mean(ys)!;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i] - mx) ** 2;
    sxy += (xs[i] - mx) * (ys[i] - my);
    syy += (ys[i] - my) ** 2;
  }
  if (sxx === 0) return { status: "insufficient", reason: "All values fall at the same time.", n };
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  const resid = ys.map((y, i) => y - (intercept + slope * xs[i]));
  const sse = resid.reduce((a, r) => a + r * r, 0);
  // Lag-1 autocorrelation of residuals, in time order.
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    den += resid[i] ** 2;
    if (i > 0) num += resid[i] * resid[i - 1];
  }
  const r1raw = den > 0 ? num / den : 0;
  const r1 = Math.max(0, Math.min(0.99, r1raw)); // negative r1 would inflate n_eff above n: not allowed
  const nEff = Math.max(2, (n * (1 - r1)) / (1 + r1));
  const dfEff = nEff - 2;
  const rSquared = syy > 0 ? 1 - sse / syy : 0;
  if (dfEff <= 1) {
    return { status: "insufficient", reason: `Too few independent values after the autocorrelation adjustment (effective n ${nEff.toFixed(1)}).`, n };
  }
  const s2 = sse / dfEff;
  const se = Math.sqrt(s2 / sxx);
  const t = se > 0 ? slope / se : slope === 0 ? 0 : Infinity;
  const p = tTestTwoSided(t, dfEff);
  const x0 = xs[0];
  const x1 = xs[n - 1];
  return {
    status: "ok",
    slopePerYear: slope,
    intercept,
    slopeStdError: se,
    n,
    nEffective: nEff,
    lag1Autocorrelation: r1raw,
    rSquared,
    tStatistic: t,
    pValue: p,
    significant: p < SIGNIFICANCE_LEVEL,
    line: { from: { x: x0, y: intercept + slope * x0 }, to: { x: x1, y: intercept + slope * x1 } },
    span: [x0, x1],
  };
}

// ── Correlation ─────────────────────────────────────────────────────────────

export const MIN_CORRELATION_PAIRS = 8;

export interface CorrelationResult {
  status: "ok";
  r: number;
  n: number;
  pValue: number;
  significant: boolean;
}

/** Pearson correlation of paired values, with a two-sided t-test on n − 2 degrees of freedom. Pairs with a missing side are dropped. */
export function pearson(pairs: [number | null, number | null][]): CorrelationResult | Insufficient {
  const ok = pairs.filter((p): p is [number, number] => typeof p[0] === "number" && typeof p[1] === "number");
  const n = ok.length;
  if (n < MIN_CORRELATION_PAIRS) return { status: "insufficient", reason: `A correlation needs at least ${MIN_CORRELATION_PAIRS} complete pairs; ${n} available.`, n };
  const mx = mean(ok.map((p) => p[0]))!;
  const my = mean(ok.map((p) => p[1]))!;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (const [x, y] of ok) {
    sxy += (x - mx) * (y - my);
    sxx += (x - mx) ** 2;
    syy += (y - my) ** 2;
  }
  if (sxx === 0 || syy === 0) return { status: "insufficient", reason: "One of the variables does not vary.", n };
  const r = Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx * syy)));
  const df = n - 2;
  const t = Math.abs(r) === 1 ? Infinity : r * Math.sqrt(df / (1 - r * r));
  const p = tTestTwoSided(t, df);
  return { status: "ok", r, n, pValue: p, significant: p < SIGNIFICANCE_LEVEL };
}

/** First differences of a regular series: removes a shared trend before correlating two series over time. */
export function firstDifferences(points: Point[]): Point[] {
  return points.slice(1).map((p, i) => ({ t: p.t, t2: p.t2, v: p.v !== null && points[i].v !== null ? p.v - (points[i].v as number) : null }));
}

// ── Outliers ────────────────────────────────────────────────────────────────

export const OUTLIER_Z = 3.5;

/**
 * Robust z-score outliers: |0.6745·(x − median)/MAD| > threshold (Iglewicz and Hoaglin 1993).
 * Returns the flagged points with their scores. Flags are for review: nothing is removed.
 */
export function robustOutliers(points: Point[], threshold = OUTLIER_Z): { t: string; v: number; z: number }[] {
  const pts = present(points);
  if (pts.length < 8) return [];
  const vals = pts.map((p) => p.v);
  const med = median(vals)!;
  const mad = median(vals.map((v) => Math.abs(v - med)))!;
  if (mad === 0) return [];
  return pts.map((p) => ({ t: p.t, v: p.v, z: (0.6745 * (p.v - med)) / mad })).filter((o) => Math.abs(o.z) > threshold);
}

// ── Climatology, anomalies, seasonal decomposition ──────────────────────────

export const MIN_BASELINE_COVERAGE = 0.8;

/**
 * Mean value for each calendar month (1–12) over a baseline range of years, from monthly points.
 * A month gets a value only if at least 80% of the baseline years have it.
 */
export function monthlyClimatology(points: Point[], fromYear: number, toYear: number): { month: number; mean: number | null; years: number }[] {
  const years = toYear - fromYear + 1;
  return Array.from({ length: 12 }, (_, i) => {
    const m = i + 1;
    const vals = present(points)
      .filter((p) => {
        const y = Number(p.t.slice(0, 4));
        return Number(p.t.slice(5, 7)) === m && y >= fromYear && y <= toYear;
      })
      .map((p) => p.v);
    return { month: m, mean: vals.length / years >= MIN_BASELINE_COVERAGE ? mean(vals) : null, years: vals.length };
  });
}

/** Mean over a baseline range of years (annual or any resolution), with the same 80% coverage rule on expected points. */
export function baselineMean(points: Point[], fromYear: number, toYear: number, perYear: number): { mean: number | null; n: number; expected: number } {
  const vals = present(points)
    .filter((p) => {
      const y = Number(p.t.slice(0, 4));
      return y >= fromYear && y <= toYear;
    })
    .map((p) => p.v);
  const expected = (toYear - fromYear + 1) * perYear;
  return { mean: vals.length / expected >= MIN_BASELINE_COVERAGE ? mean(vals) : null, n: vals.length, expected };
}

/** Monthly anomalies against a monthly climatology. Months without a climatology value stay null. */
export function monthlyAnomalies(points: Point[], clim: { month: number; mean: number | null }[]): Point[] {
  return points.map((p) => {
    const c = clim[Number(p.t.slice(5, 7)) - 1]?.mean ?? null;
    return { t: p.t, t2: p.t2, v: p.v === null || c === null ? null : p.v - c };
  });
}

export interface Decomposition {
  status: "ok";
  /** 2×12 centred moving average; null for the first and last six months */
  trend: Point[];
  /** Mean detrended value for each calendar month, centred to sum to zero */
  seasonal: { month: number; effect: number }[];
  residual: Point[];
  /** Largest minus smallest seasonal effect */
  seasonalAmplitude: number;
}

export const MIN_DECOMPOSITION_MONTHS = 36;

/**
 * Classical additive decomposition of a monthly series: trend by a 2×12 centred moving average,
 * seasonal effect by calendar-month means of the detrended series, residual is what remains.
 * Needs at least 36 consecutive monthly points and no gaps, because the moving average cannot span one.
 */
export function decomposeMonthly(points: Point[]): Decomposition | Insufficient {
  const n = points.length;
  if (n < MIN_DECOMPOSITION_MONTHS) return { status: "insufficient", reason: `Needs at least ${MIN_DECOMPOSITION_MONTHS} months; ${n} available.`, n };
  if (points.some((p) => p.v === null)) return { status: "insufficient", reason: "The series has gaps; a classical decomposition cannot span them.", n };
  const v = points.map((p) => p.v as number);
  const trend: Point[] = points.map((p, i) => {
    if (i < 6 || i > n - 7) return { t: p.t, t2: p.t2, v: null };
    let s = 0.5 * v[i - 6] + 0.5 * v[i + 6];
    for (let k = -5; k <= 5; k++) s += v[i + k];
    return { t: p.t, t2: p.t2, v: s / 12 };
  });
  const byMonth: number[][] = Array.from({ length: 12 }, () => []);
  points.forEach((p, i) => {
    if (trend[i].v !== null) byMonth[Number(p.t.slice(5, 7)) - 1].push(v[i] - (trend[i].v as number));
  });
  const raw = byMonth.map((xs) => mean(xs) ?? 0);
  const centre = mean(raw)!;
  const seasonal = raw.map((e, i) => ({ month: i + 1, effect: e - centre }));
  const residual = points.map((p, i) => ({
    t: p.t,
    t2: p.t2,
    v: trend[i].v === null ? null : v[i] - (trend[i].v as number) - seasonal[Number(p.t.slice(5, 7)) - 1].effect,
  }));
  const effects = seasonal.map((s) => s.effect);
  return { status: "ok", trend, seasonal, residual, seasonalAmplitude: Math.max(...effects) - Math.min(...effects) };
}

// ── Distribution ────────────────────────────────────────────────────────────

export interface Histogram {
  bins: { from: number; to: number; count: number }[];
  binWidth: number;
  method: string;
}

/** Histogram with Freedman–Diaconis bin width (2·IQR·n^(−1/3)), capped to 6–40 bins. */
export function histogram(values: number[]): Histogram | null {
  const n = values.length;
  if (n < 5) return null;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  if (lo === hi) return { bins: [{ from: lo, to: hi, count: n }], binWidth: 0, method: "single value" };
  const iqr = quantile(values, 0.75)! - quantile(values, 0.25)!;
  let width = iqr > 0 ? (2 * iqr) / Math.cbrt(n) : (hi - lo) / 10;
  let count = Math.ceil((hi - lo) / width);
  if (count < 6) count = 6;
  if (count > 40) count = 40;
  width = (hi - lo) / count;
  const bins = Array.from({ length: count }, (_, i) => ({ from: lo + i * width, to: lo + (i + 1) * width, count: 0 }));
  for (const x of values) bins[Math.min(count - 1, Math.floor((x - lo) / width))].count++;
  return { bins, binWidth: width, method: `Freedman–Diaconis rule, ${count} bins of equal width` };
}

export interface Summary {
  n: number;
  missing: number;
  mean: number | null;
  median: number | null;
  stdDev: number | null;
  min: { t: string; v: number } | null;
  max: { t: string; v: number } | null;
  p10: number | null;
  p90: number | null;
}

export function summarise(points: Point[]): Summary {
  const pts = present(points);
  const vals = pts.map((p) => p.v);
  let min: Summary["min"] = null;
  let max: Summary["max"] = null;
  for (const p of pts) {
    if (!min || p.v < min.v) min = { t: p.t, v: p.v };
    if (!max || p.v > max.v) max = { t: p.t, v: p.v };
  }
  return {
    n: pts.length,
    missing: points.length - pts.length,
    mean: mean(vals),
    median: median(vals),
    stdDev: stdDev(vals),
    min,
    max,
    p10: quantile(vals, 0.1),
    p90: quantile(vals, 0.9),
  };
}

/** 1-based rank of `value` among `values` (1 = highest when descending). Ties share the better rank. */
export function rankOf(value: number, values: number[], descending = true): number {
  return 1 + values.filter((x) => (descending ? x > value : x < value)).length;
}
