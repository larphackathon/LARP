import { describe, expect, it } from "vitest";
import {
  baselineMean,
  change,
  decomposeMonthly,
  firstDifferences,
  histogram,
  incompleteBeta,
  linearTrend,
  monthlyAnomalies,
  monthlyClimatology,
  movingAverage,
  pearson,
  quantile,
  rankOf,
  robustOutliers,
  summarise,
  tTestTwoSided,
  type Point,
} from "@/services/stats";

/**
 * The statistics engine is checked against values with known answers (textbook tables, exact
 * arithmetic, closed forms). Inputs here are synthetic test vectors, never shown in the app.
 */
const annual = (start: number, vals: (number | null)[]): Point[] =>
  vals.map((v, i) => ({ t: `${start + i}-01-01T00:00:00Z`, t2: `${start + i + 1}-01-01T00:00:00Z`, v }));

const monthly = (startYear: number, vals: (number | null)[]): Point[] =>
  vals.map((v, i) => {
    const y = startYear + Math.floor(i / 12);
    const m = (i % 12) + 1;
    const ny = m === 12 ? y + 1 : y;
    const nm = m === 12 ? 1 : m + 1;
    return { t: `${y}-${String(m).padStart(2, "0")}-01T00:00:00Z`, t2: `${ny}-${String(nm).padStart(2, "0")}-01T00:00:00Z`, v };
  });

describe("Student t and incomplete beta", () => {
  it("matches the closed form I_x(1,1) = x and I_x(a,b) symmetry", () => {
    expect(incompleteBeta(0.3, 1, 1)).toBeCloseTo(0.3, 10);
    expect(incompleteBeta(0.3, 2.5, 4)).toBeCloseTo(1 - incompleteBeta(0.7, 4, 2.5), 10);
  });
  it("reproduces critical values from a t table", () => {
    expect(tTestTwoSided(2.228, 10)).toBeCloseTo(0.05, 3);
    expect(tTestTwoSided(2.086, 20)).toBeCloseTo(0.05, 3);
    expect(tTestTwoSided(3.169, 10)).toBeCloseTo(0.01, 3);
    expect(tTestTwoSided(0, 7)).toBeCloseTo(1, 10);
  });
});

describe("linear trend", () => {
  it("recovers an exact line and reports it as significant", () => {
    const t = linearTrend(annual(2000, Array.from({ length: 20 }, (_, i) => 1 + 0.5 * i + (i % 2 ? 0.01 : -0.01))));
    expect(t.status).toBe("ok");
    if (t.status !== "ok") return;
    expect(t.slopePerYear).toBeCloseTo(0.5, 2);
    expect(t.significant).toBe(true);
    expect(t.rSquared).toBeGreaterThan(0.99);
  });
  it("does not call a flat noisy series significant", () => {
    const vals = [0.3, -0.2, 0.1, -0.4, 0.2, 0.0, -0.1, 0.4, -0.3, 0.1, -0.2, 0.2];
    const t = linearTrend(annual(2000, vals));
    expect(t.status).toBe("ok");
    if (t.status === "ok") expect(t.significant).toBe(false);
  });
  it("refuses with fewer than 10 values and skips gaps without filling them", () => {
    expect(linearTrend(annual(2000, [1, 2, 3, 4, 5])).status).toBe("insufficient");
    const t = linearTrend(annual(2000, [1, 2, null, 4, 5, 6, 7, null, 9, 10, 11, 12]));
    expect(t.status).toBe("ok");
    if (t.status === "ok") {
      expect(t.n).toBe(10);
      expect(t.slopePerYear).toBeCloseTo(1, 4);
    }
  });
  it("refuses when autocorrelation leaves too few independent values", () => {
    const vals = Array.from({ length: 40 }, (_, i) => 0.3 * Math.sin(i / 6));
    expect(linearTrend(annual(1980, vals)).status).toBe("insufficient");
  });
  it("widens the standard error when residuals are autocorrelated", () => {
    // A slow oscillation around a line: strongly autocorrelated residuals.
    const vals = Array.from({ length: 120 }, (_, i) => 0.02 * i + 0.3 * Math.sin(i / 2));
    const t = linearTrend(annual(1900, vals));
    if (t.status !== "ok") throw new Error("expected ok");
    expect(t.lag1Autocorrelation).toBeGreaterThan(0.5);
    expect(t.nEffective).toBeLessThan(t.n / 2);
  });
});

describe("correlation", () => {
  it("computes Pearson r with a p-value and drops incomplete pairs", () => {
    const pairs: [number | null, number | null][] = [
      [1, 2.1],
      [2, 3.9],
      [3, 6.2],
      [4, 7.8],
      [5, 10.1],
      [6, 12.2],
      [7, 13.8],
      [8, 16.1],
      [9, null],
    ];
    const c = pearson(pairs);
    if (c.status !== "ok") throw new Error("expected ok");
    expect(c.n).toBe(8);
    expect(c.r).toBeGreaterThan(0.99);
    expect(c.significant).toBe(true);
  });
  it("refuses with fewer than 8 pairs", () => {
    expect(pearson([[1, 2], [2, 3], [3, 5]]).status).toBe("insufficient");
  });
  it("first differences remove a shared trend", () => {
    const d = firstDifferences(annual(2000, [1, 3, null, 6]));
    expect(d.map((p) => p.v)).toEqual([2, null, null]);
  });
});

describe("descriptive statistics", () => {
  it("quantiles use linear interpolation (type 7)", () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(quantile([1, 2, 3, 4, 5], 0.1)).toBeCloseTo(1.4, 10);
  });
  it("summary counts missing values and keeps the dates of extremes", () => {
    const s = summarise(annual(2000, [3, null, 1, 7]));
    expect(s).toMatchObject({ n: 3, missing: 1, min: { t: "2002-01-01T00:00:00Z", v: 1 }, max: { t: "2003-01-01T00:00:00Z", v: 7 } });
  });
  it("percentage change is undefined from zero or across a sign change", () => {
    expect(change(10, 12)).toEqual({ absolute: 2, percent: 20 });
    expect(change(0, 5).percent).toBeNull();
    expect(change(-0.2, 0.3).percent).toBeNull();
    expect(change(null, 3)).toEqual({ absolute: null, percent: null });
  });
  it("ranks with ties sharing the better rank", () => {
    expect(rankOf(5, [1, 5, 5, 9])).toBe(2);
    expect(rankOf(1, [1, 5, 9], false)).toBe(1);
  });
  it("histogram puts every value in exactly one bin", () => {
    const vals = Array.from({ length: 100 }, (_, i) => (i * 37) % 101);
    const h = histogram(vals)!;
    expect(h.bins.reduce((a, b) => a + b.count, 0)).toBe(100);
    expect(h.bins.length).toBeGreaterThanOrEqual(6);
  });
});

describe("moving average", () => {
  it("is null where the window is incomplete or spans a gap", () => {
    const ma = movingAverage(annual(2000, [1, 2, 3, null, 5, 6, 7]), 3);
    expect(ma.map((p) => p.v)).toEqual([null, null, 2, null, null, null, 6]);
  });
});

describe("outliers", () => {
  it("flags only the extreme value with a robust z-score", () => {
    const o = robustOutliers(annual(2000, [10, 11, 9, 10, 12, 10, 11, 9, 10, 40]));
    expect(o).toHaveLength(1);
    expect(o[0].v).toBe(40);
  });
});

describe("climatology and decomposition", () => {
  const seasonalShape = [-3, -2, 0, 2, 3, 4, 4, 3, 1, -1, -2, -3];
  const series = monthly(2000, Array.from({ length: 60 }, (_, i) => 10 + 0.01 * i + seasonalShape[i % 12]));

  it("builds a monthly climatology only where the baseline is at least 80% covered", () => {
    const withGaps = series.map((p, i) => (i % 12 === 0 && i < 36 ? { ...p, v: null } : p)); // January missing in 3 of 5 years
    const clim = monthlyClimatology(withGaps, 2000, 2004);
    expect(clim[0].mean).toBeNull();
    expect(clim[5].mean).toBeCloseTo(14 + 0.01 * 29, 6);
    const anom = monthlyAnomalies(withGaps, clim);
    expect(anom[0].v).toBeNull();
  });
  it("baseline mean applies the same coverage rule", () => {
    expect(baselineMean(annual(1951, Array(30).fill(1)), 1951, 1980, 1).mean).toBe(1);
    expect(baselineMean(annual(1951, Array(20).fill(1)), 1951, 1980, 1).mean).toBeNull();
  });
  it("recovers the seasonal shape and the trend", () => {
    const d = decomposeMonthly(series);
    if (d.status !== "ok") throw new Error("expected ok");
    const centred = seasonalShape.map((v) => v - seasonalShape.reduce((a, b) => a + b, 0) / 12);
    d.seasonal.forEach((s, i) => expect(s.effect).toBeCloseTo(centred[i], 1));
    expect(d.seasonalAmplitude).toBeCloseTo(7, 1);
    expect(d.trend[6].v).toBeCloseTo(10 + 0.06 + seasonalShape.reduce((a, b) => a + b, 0) / 12, 1);
  });
  it("refuses a series with gaps or under 36 months", () => {
    expect(decomposeMonthly(series.slice(0, 24)).status).toBe("insufficient");
    expect(decomposeMonthly(series.map((p, i) => (i === 30 ? { ...p, v: null } : p))).status).toBe("insufficient");
  });
});
