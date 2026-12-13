import { describe, expect, it } from "vitest";
import type { ProvenanceRecord } from "@/core/provenance";
import { freshnessOf } from "@/services/sachet/freshness";
import { runEngine, summarise, explain } from "@/services/sachet/risk/engine";
import { assessRain, dhmCategory, RAIN_RULE } from "@/services/sachet/risk/rules/rain";
import { assessAir } from "@/services/sachet/risk/rules/air";
import { assessFlood, percentile } from "@/services/sachet/risk/rules/flood";
import { assessWildlife } from "@/services/sachet/risk/rules/wildlife";
import { assessLandslide } from "@/services/sachet/risk/rules/context-only";
import type { EvidenceInput, IncidentInput } from "@/services/sachet/risk/types";

/** Pure rule tests. Inputs are built in code to hit exact boundaries; no provider response is simulated. */
const NOW = Date.parse("2026-12-13T08:00:00Z");
const ctx = { now: NOW, point: { lat: 27.68, lon: 84.43 }, areaName: "Chitwan District" };

function rec(o: Partial<ProvenanceRecord> & { code: string; value: number | null; kind: ProvenanceRecord["kind"]; validFrom: string; validTo?: string; freq?: string; retrievedAt?: string }): ProvenanceRecord {
  return {
    id: `r-${o.code}-${o.validFrom}-${o.value}`,
    kind: o.kind,
    source: { providerId: "open-meteo", datasetId: "x", url: "https://example.org/x", licence: "CC BY 4.0", attribution: "Weather data by Open-Meteo.com (CC BY 4.0)" },
    indicator: { code: o.code, name: o.code },
    value: o.value,
    unit: "mm",
    location: { lat: 27.68, lon: 84.43, scope: "grid_cell" },
    time: { validFrom: o.validFrom, validTo: o.validTo, retrievedAt: o.retrievedAt ?? "2026-12-13T07:30:00Z" },
    temporalResolution: "P1D",
    updateFrequency: o.freq ?? "PT1H",
    quality: { flags: [], limitations: [], validation: [], stale: false },
    processing: { status: "as_reported", steps: [] },
  };
}
const ev = (r: ProvenanceRecord, isDemo = false): EvidenceInput => ({ record: r, freshness: freshnessOf(r, NOW), isDemo });
const rainDay = (mm: number | null, day = "2026-12-13", retrievedAt?: string) =>
  ev(rec({ code: "precipitation_sum", value: mm, kind: "forecast", validFrom: `${day}T00:00:00Z`, validTo: `${shift(day)}T00:00:00Z`, retrievedAt }));
function shift(d: string) {
  return new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

describe("freshness", () => {
  it("judges forecasts by issue or retrieval time and expires past periods", () => {
    expect(rainDay(5).freshness).toBe("fresh");
    expect(rainDay(5, "2026-12-13", "2026-12-13T06:30:00Z").freshness).toBe("aging");
    expect(rainDay(5, "2026-12-13", "2026-12-13T04:00:00Z").freshness).toBe("stale");
    expect(rainDay(5, "2026-12-11").freshness).toBe("expired");
    expect(rainDay(null).freshness).toBe("unavailable");
  });
  it("judges model values by valid time and keeps historical records as context", () => {
    const pm = rec({ code: "pm25", value: 20, kind: "modelled", validFrom: "2026-12-13T06:00:00Z", freq: "PT12H" });
    expect(freshnessOf(pm, NOW)).toBe("fresh");
    expect(freshnessOf({ ...pm, time: { ...pm.time, validFrom: "2026-12-12T09:00:00Z" } }, NOW)).toBe("aging");
    expect(freshnessOf({ ...pm, time: { ...pm.time, validFrom: "2026-12-11T00:00:00Z" } }, NOW)).toBe("stale");
    expect(freshnessOf({ ...pm, kind: "historical", time: { ...pm.time, validFrom: "2001-01-01T00:00:00Z" } }, NOW)).toBe("fresh");
  });
});

describe("rain rule (DHM intensity terms)", () => {
  it("maps DHM boundaries exactly", () => {
    expect([9.9, 10, 49.9, 50, 99.9, 100, 199.9, 200].map(dhmCategory)).toEqual(["light", "moderate", "moderate", "heavy", "heavy", "very heavy", "very heavy", "extremely heavy"]);
    expect(assessRain([rainDay(49.9)]).level).toBe("low");
    expect(assessRain([rainDay(50)]).level).toBe("moderate");
    expect(assessRain([rainDay(100)]).level).toBe("high");
    expect(assessRain([rainDay(200)]).level).toBe("critical");
  });
  it("uses the highest of several days and names it", () => {
    const out = assessRain([rainDay(12), rainDay(64, "2026-12-14"), rainDay(3, "2026-12-15")]);
    expect(out.level).toBe("moderate");
    expect(out.reason).toContain("64 mm on 2026-12-14");
    expect(out.factors).toHaveLength(3);
  });
  it("never gives low concern when data is missing or stale", () => {
    expect(assessRain([]).level).toBe("insufficient_data");
    expect(assessRain([rainDay(5, "2026-12-13", "2026-12-12T00:00:00Z")]).level).toBe("insufficient_data");
    expect(assessRain([rainDay(5, "2026-12-10")]).level).toBe("insufficient_data");
  });
  it("does not treat an observation as a forecast", () => {
    const obs = ev(rec({ code: "precipitation_sum", value: 150, kind: "modelled", validFrom: "2026-12-13T00:00:00Z" }));
    expect(assessRain([obs]).level).toBe("insufficient_data");
  });
  it("lowers confidence for aging inputs and for demo values", () => {
    expect(assessRain([rainDay(5)]).confidence).toBe("medium");
    expect(assessRain([rainDay(5, "2026-12-13", "2026-12-13T06:30:00Z")]).confidence).toBe("low");
    const demo = assessRain([{ ...rainDay(5), isDemo: true }]);
    expect(demo.confidence).toBe("low");
    expect(demo.usesDemo).toBe(true);
  });
});

describe("air rule (WHO 2021 PM2.5)", () => {
  const pm = (v: number) => ev({ ...rec({ code: "pm25", value: v, kind: "modelled", validFrom: "2026-12-13T07:00:00Z", freq: "PT12H" }), unit: "ug/m3" });
  it("bands at the guideline and interim targets, capped at high", () => {
    expect(assessAir([pm(15)]).level).toBe("low");
    expect(assessAir([pm(15.1)]).level).toBe("moderate");
    expect(assessAir([pm(50)]).level).toBe("moderate");
    expect(assessAir([pm(50.1)]).level).toBe("high");
    expect(assessAir([pm(300)]).level).toBe("high");
    expect(assessAir([pm(80)]).reason).toContain("above WHO interim target 1");
  });
  it("calls the value a concentration, never an AQI, and caps model confidence at medium", () => {
    const out = assessAir([pm(26.5)]);
    expect(out.factors[0].label).toContain("not an AQI");
    expect(out.confidence).not.toBe("high");
    expect(assessAir([]).level).toBe("insufficient_data");
  });
});

describe("flood rule (GloFAS percentile)", () => {
  const q = (v: number, day = "2026-12-14") => ev({ ...rec({ code: "river_discharge", value: v, kind: "forecast", validFrom: `${day}T00:00:00Z`, validTo: `${shift(day)}T00:00:00Z`, freq: "P1D" }), unit: "m3/s" });
  const clim = Array.from({ length: 10_000 }, (_, i) => i / 10); // 0..999.9 evenly
  it("compares the forecast peak with the cell's own record", () => {
    expect(percentile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(assessFlood([q(800)], clim).level).toBe("low");
    expect(assessFlood([q(950)], clim).level).toBe("moderate");
    expect(assessFlood([q(995)], clim).level).toBe("high");
    expect(assessFlood([q(5000)], clim).reason).toContain("above the highest day");
  });
  it("is insufficient without the comparison record or a usable forecast", () => {
    expect(assessFlood([q(950)], null).level).toBe("insufficient_data");
    expect(assessFlood([q(950)], clim.slice(0, 100)).level).toBe("insufficient_data");
    expect(assessFlood([], clim).level).toBe("insufficient_data");
  });
  it("marks a near-dry modelled cell as low confidence", () => {
    expect(assessFlood([q(0.2)], clim.map((v) => v / 2000)).confidence).toBe("low");
  });
});

describe("wildlife context rule", () => {
  const inc = (o: Partial<IncidentInput>): IncidentInput => ({ id: Math.random().toString(36), type: "wildlife", origin: "historical_dataset", verificationStatus: "verified", occurredAt: "2026-10-01T00:00:00Z", reportedAt: "2026-10-01T00:00:00Z", lat: 27.7, lon: 84.45, sourceName: "Dataset", isDemo: false, ...o });
  it("says insufficient data, not low, when no records exist", () => {
    const out = assessWildlife([], ctx);
    expect(out.level).toBe("insufficient_data");
    expect(out.reason).toContain("does not mean there is no wildlife conflict");
  });
  it("ignores unverified, rejected and far-away reports", () => {
    const out = assessWildlife([inc({ origin: "community_report", verificationStatus: "unverified" }), inc({ verificationStatus: "rejected", origin: "community_report" }), inc({ lat: 28.5 })], ctx);
    expect(out.level).toBe("insufficient_data");
  });
  it("scales by recency and never exceeds high or states a probability", () => {
    expect(assessWildlife([inc({ occurredAt: "2015-01-01T00:00:00Z" })], ctx).level).toBe("low");
    expect(assessWildlife([inc({})], ctx).level).toBe("moderate");
    const many = assessWildlife([inc({}), inc({ occurredAt: "2026-11-01T00:00:00Z" }), inc({ occurredAt: "2026-12-01T00:00:00Z" }), inc({}), inc({})], ctx);
    expect(many.level).toBe("high");
    expect(many.reason).toContain("not a prediction");
    expect(many.reason).not.toMatch(/probab|likely|will occur|%/i);
  });
  it("marks demo-only context as low-confidence demo", () => {
    const out = assessWildlife([inc({ origin: "demo", isDemo: true })], ctx);
    expect(out.usesDemo).toBe(true);
    expect(out.confidence).toBe("low");
  });
});

describe("engine and explanations", () => {
  it("returns one assessment per hazard, landslide and fire without a level", () => {
    const out = runEngine({ rain: [rainDay(64)], discharge: [], climatology: null, pm25: [], incidents: [] }, ctx);
    expect(out.map((a) => a.hazard)).toEqual(["rain", "flood", "landslide", "air_quality", "fire", "wildlife"]);
    expect(out.find((a) => a.hazard === "landslide")!.level).toBe("insufficient_data");
    expect(out.find((a) => a.hazard === "landslide")!.reason).toContain("Rain alone does not predict a landslide");
    expect(out.find((a) => a.hazard === "fire")!.level).toBe("insufficient_data");
  });
  it("explains only evidence that exists, and states expiry and the estimate notice", () => {
    const [rain] = runEngine({ rain: [rainDay(64)], discharge: [], climatology: null, pm25: [], incidents: [] }, ctx);
    expect(rain.explanation).toContain("Open-Meteo");
    expect(rain.explanation).toContain("Valid until");
    expect(rain.explanation).toContain("not an official warning");
    const none = explain(RAIN_RULE, assessRain([]), ctx, "2026-12-13T14:00:00Z");
    expect(none).toContain("Sources: none available");
    expect(none).not.toContain("Sources: Weather data");
  });
  it("summarises without averaging and names the driving hazard", () => {
    const out = runEngine({ rain: [rainDay(120)], discharge: [], climatology: null, pm25: [], incidents: [] }, ctx);
    const s = summarise(out);
    expect(s.highest).toBe("high");
    expect(s.drivers).toEqual(["rain"]);
    expect(s.text).toContain("not averaged");
    const empty = summarise(runEngine({ rain: [], discharge: [], climatology: null, pm25: [], incidents: [] }, ctx));
    expect(empty.highest).toBeNull();
    expect(empty.text).toContain("not the same as low concern");
  });
  it("landslide context mentions rain without leveling", () => {
    expect(assessLandslide([rainDay(250)]).level).toBe("insufficient_data");
  });
});
