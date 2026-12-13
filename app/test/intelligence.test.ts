import { describe, expect, it } from "vitest";
import { parseGistemp } from "@/adapters/nasa-gistemp";
import { parseGmlCo2 } from "@/adapters/noaa-gml";
import { OWID_CHARTS, parseOwid, parseOwidAll } from "@/adapters/owid";
import type { ProvenanceRecord } from "@/core/provenance";
import { aggregate } from "@/services/aggregate";
import { analyseSeries, compatibility } from "@/services/analysis";
import { growthRangeRule, rankRule, windowRankRule } from "@/services/insights";
import { AnalysisSummarySchema, buildSummary } from "@/services/summary";
import { fixture } from "./helpers";

/**
 * Analysis, insight rules and summaries on REAL recorded provider responses (full GISTEMP table,
 * Mauna Loa monthly means since 2010 and OWID excerpts since 2005, all captured 13 Dec 2026).
 * Expected numbers below were worked out by hand from those files.
 */
const retrievedAt = "2026-12-13T07:00:00Z";
const now = new Date("2026-12-13T07:00:00Z");
const gistemp = parseGistemp(fixture("gistemp-glb-full.csv"), { retrievedAt, now });
const gMonthly = gistemp.filter((r) => r.temporalResolution === "P1M");
const gAnnual = gistemp.filter((r) => r.temporalResolution === "P1Y");
const co2 = parseGmlCo2(fixture("noaa-gml-co2-mm-mlo-2010-excerpt.csv"), { retrievedAt });
const spec = (ind: string) => OWID_CHARTS.find((c) => c.indicator === ind)!;
const owid = (file: string, ind: string, code: string) => parseOwid(fixture(file), spec(ind), code, { retrievedAt });

describe("series analysis on GISTEMP annual means since 1995", () => {
  const recs = gAnnual.filter((r) => r.time.validFrom >= "1995");
  const a = analyseSeries(recs)!;

  it("reports the latest published year, never the unfinished one", () => {
    expect(a.latest?.t).toBe("2025-01-01T00:00:00Z");
    expect(a.latest?.value).toBeCloseTo(1.19, 6);
  });
  it("compares with the previous year and refuses a second baseline on a provider anomaly", () => {
    const prev = a.comparisons.find((c) => c.kind === "previous_period");
    expect(prev).toMatchObject({ status: "ok" });
    if (prev?.status === "ok") expect(prev.absolute).toBeCloseTo(1.19 - 1.28, 6);
    const base = a.comparisons.find((c) => c.kind === "baseline");
    expect(base?.status).toBe("not_applicable");
  });
  it("finds a statistically significant warming trend with an autocorrelation-adjusted test", () => {
    expect(a.trend.status).toBe("ok");
    if (a.trend.status !== "ok") return;
    expect(a.trend.perDecade).toBeGreaterThan(0.2);
    expect(a.trend.perDecade).toBeLessThan(0.35);
    expect(a.trend.significant).toBe(true);
    expect(a.trendDirection).toBe("rising");
  });
  it("lists the methods and the provider's baseline limitation", () => {
    expect(a.methods).toEqual(expect.arrayContaining(["latest_value", "previous_period", "linear_trend", "moving_average"]));
    expect(a.limitations.join(" ")).toMatch(/1951–1980/);
  });
});

describe("series analysis on Mauna Loa monthly CO₂", () => {
  const a = analyseSeries(co2)!;
  it("compares October 2026 with September 2026 and with October 2025", () => {
    expect(a.latest?.t).toBe("2026-10-01T00:00:00Z");
    const yoy = a.comparisons.find((c) => c.kind === "year_over_year");
    expect(yoy?.status).toBe("ok");
    if (yoy?.status === "ok") expect(yoy.absolute).toBeCloseTo(426.69 - 424.87, 6);
  });
  it("decomposes the seasonal cycle (amplitude about 6 to 7 ppm at Mauna Loa)", () => {
    expect(a.decomposition?.status).toBe("ok");
    if (a.decomposition?.status === "ok") {
      expect(a.decomposition.seasonalAmplitude).toBeGreaterThan(5.5);
      expect(a.decomposition.seasonalAmplitude).toBeLessThan(8);
      // May is the seasonal peak at Mauna Loa, September/October the trough.
      const max = a.decomposition.seasonal.reduce((m, s) => (s.effect > m.effect ? s : m));
      expect(max.month).toBe(5);
    }
  });
  it("computes a trend because the selection spans more than 10 years", () => {
    expect(a.trend.status).toBe("ok");
  });
});

describe("analysis refuses what it cannot support", () => {
  it("does not compute a trend on a short monthly series", () => {
    const a = analyseSeries(co2.slice(-24))!;
    expect(a.trend.status).toBe("not_computed");
    expect(a.trendDirection).toBe("not_assessed");
  });
  it("refuses to analyse records from different sources together", () => {
    expect(() => analyseSeries([...co2.slice(-3), ...gMonthly.slice(-3)])).toThrow();
  });
  it("applies a baseline only when 80% of it is covered", () => {
    const pc = owid("owid-co2-per-capita-2005-excerpt.csv", "co2_emissions_per_capita", "DEU");
    const ok = analyseSeries(pc, { baseline: [2005, 2014] })!;
    expect(ok.comparisons.find((c) => c.kind === "baseline")?.status).toBe("ok");
    const no = analyseSeries(pc, { baseline: [1991, 2020] })!;
    expect(no.comparisons.find((c) => c.kind === "baseline")?.status).toBe("not_applicable");
  });
});

describe("compatibility of two series", () => {
  it("allows two countries from the same dataset", () => {
    const c = compatibility(owid("owid-renewable-share-2005-excerpt.csv", "renewable_share_electricity", "DEU"), owid("owid-renewable-share-2005-excerpt.csv", "renewable_share_electricity", "IND"));
    expect(c.comparable).toBe(true);
  });
  it("blocks different indicators, units and resolutions", () => {
    const c = compatibility(co2, gAnnual);
    expect(c.comparable).toBe(false);
    expect(c.blockers.length).toBeGreaterThanOrEqual(2);
  });
});

describe("insight rules on recorded data (reproducible)", () => {
  it("flags November 2026 as the highest November in the GISTEMP record", () => {
    const o = rankRule(gMonthly, "P1M");
    expect(o.run.outcome).toBe("flagged");
    expect(o.insight?.measurement.value).toBeCloseTo(1.72, 6);
    expect(o.insight?.title).toMatch(/Nov 2026: highest/);
    expect(o.insight?.comparison).toMatch(/since 1880/);
    expect(o.insight?.detection).toBe("statistical");
    expect(o.insight?.limitations.join(" ")).toMatch(/does not identify a cause/);
  });
  it("ranks 2025 as the 2nd highest year (2024 is higher)", () => {
    const o = rankRule(gAnnual, "P1Y");
    expect(o.run.outcome).toBe("flagged");
    expect(o.insight?.title).toMatch(/2nd highest/);
  });
  it("flags October 2026's CO₂ rise as smaller than any October rise in the previous 10 years", () => {
    // Oct 2026 − Oct 2025 = 1.82 ppm; the smallest of 2016–2025 was 1.84 ppm (2022).
    const o = growthRangeRule(co2);
    expect(o.run.outcome).toBe("flagged");
    expect(o.insight?.direction).toBe("lower");
    expect(o.insight?.what).toMatch(/\+1\.82 ppm/);
  });
  it("reports nothing unusual for the world's renewable share in 2025", () => {
    const o = growthRangeRule(owid("owid-renewable-share-2005-excerpt.csv", "renewable_share_electricity", "OWID_WRL"));
    expect(o.run.outcome).toBe("nothing_unusual");
    expect(o.insight).toBeUndefined();
  });
  it("does not run without enough years, and says why", () => {
    const o = growthRangeRule(co2.slice(-30));
    expect(o.run.outcome).toBe("not_run");
    expect(o.run.detail).toMatch(/consecutive years/);
  });
  it("gives the same insight id for the same input", () => {
    expect(rankRule(gMonthly, "P1M").insight?.id).toBe(rankRule([...gMonthly], "P1M").insight?.id);
  });
});

describe("window rank rule", () => {
  // Synthetic daily records shaped like the archive adapter's, used only to exercise the rule.
  const base = owid("owid-co2-per-capita-2005-excerpt.csv", "co2_emissions_per_capita", "NPL")[0];
  const day = (year: number, i: number, v: number | null): ProvenanceRecord => ({
    ...base,
    id: `rec_test${year}${i}`,
    indicator: { code: "temperature_2m", name: "Air temperature at 2 m" },
    unit: "Cel",
    value: v,
    source: { ...base.source, providerId: "open-meteo-archive" },
    temporalResolution: "P1D",
    time: { validFrom: `${year}-11-${String(i + 1).padStart(2, "0")}T00:00:00Z`, retrievedAt },
  });
  const windows = (latest: number) => Array.from({ length: 11 }, (_, k) => Array.from({ length: 30 }, (_, i) => day(2026 - k, i, k === 0 ? latest : 10 + k * 0.1)));

  it("flags when the latest window is the highest of 11", () => {
    expect(windowRankRule(windows(12), "Kathmandu").run.outcome).toBe("flagged");
  });
  it("finds nothing unusual in the middle of the range", () => {
    expect(windowRankRule(windows(10.55), "Kathmandu").run.outcome).toBe("nothing_unusual");
  });
  it("does not run when a window is less than 80% complete", () => {
    const w = windows(12);
    w[3] = w[3].map((r, i) => (i < 10 ? { ...r, value: null } : r));
    expect(windowRankRule(w, "Kathmandu").run.outcome).toBe("not_run");
  });
});

describe("AI-ready summaries", () => {
  it("validate against the schema and carry sources, timestamps, methods and limitations", () => {
    const recs = gAnnual.filter((r) => r.time.validFrom >= "1995");
    const s = buildSummary({ indicator: "global_temperature_anomaly", status: "ok", records: recs, analysis: analyseSeries(recs), sourceId: "nasa-gistemp" });
    expect(AnalysisSummarySchema.safeParse(s).success).toBe(true);
    expect(s.currentObservation).toMatchObject({ value: 1.19, validFrom: "2025-01-01T00:00:00Z", kind: "historical" });
    expect(s.sources[0].attribution).toMatch(/NASA/);
    expect(s.timestamps.retrievedAt).toBe(retrievedAt);
    expect(s.trend.direction).toBe("rising");
    expect(s.methodology.map((m) => m.id)).toContain("linear_trend");
    expect(s.findings.join(" ")).not.toMatch(/caus|alarm|catastroph|danger/i);
  });
  it("describe an unavailable indicator without inventing a value", () => {
    const s = buildSummary({ indicator: "pm25", status: "unavailable", unavailableReason: "Network error", records: [], analysis: null, sourceId: null });
    expect(s.status).toBe("unavailable");
    expect(s.currentObservation).toBeNull();
    expect(s.findings).toEqual([]);
  });
});

describe("OWID whole-table parsing and aggregation", () => {
  it("parses every coded entity once, with the same records as the single-country path", () => {
    const text = fixture("owid-carbon-intensity-2005-excerpt.csv");
    const table = parseOwidAll(text, spec("carbon_intensity_electricity"), { retrievedAt });
    expect([...table.keys()].sort()).toEqual(["BRA", "CHN", "DEU", "IND", "KEN", "NPL", "OWID_WRL", "USA"]);
    expect(table.get("KEN")).toEqual(owid("owid-carbon-intensity-2005-excerpt.csv", "carbon_intensity_electricity", "KEN"));
  });
  it("aggregates Mauna Loa monthly means to annual means only for complete years", () => {
    const annual = aggregate(co2, "annual", "co2_concentration");
    expect(annual.find((r) => r.time.validFrom.startsWith("2025"))?.value).not.toBeNull();
    expect(annual.find((r) => r.time.validFrom.startsWith("2026"))?.value).toBeNull(); // 10 of 12 months
  });
});
