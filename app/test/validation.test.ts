import { describe, expect, it } from "vitest";
import { parsePower } from "@/adapters/nasa-power";
import { parseGmlCo2 } from "@/adapters/noaa-gml";
import { applyValidation, distanceKm, durationMs, isStale, validateRecord, validateSeries, worstStatus } from "@/core/validation";
import type { ProvenanceRecord } from "@/core/provenance";
import { aggregate } from "@/services/aggregate";
import { fixture } from "./helpers";

const retrievedAt = "2026-12-13T07:00:00Z";
const now = Date.parse(retrievedAt);
const power = () => parsePower(fixture("nasa-power-daily.json"), "temperature_2m", { url: "https://power.larc.nasa.gov/x", requested: { lat: 27.7017, lon: 85.3206 }, retrievedAt });
const byCheck = (r: ReturnType<typeof validateRecord>, c: string) => r.find((x) => x.check === c);

describe("record checks", () => {
  it("passes a normal POWER value and reports the grid offset distance", () => {
    const res = validateRecord(power()[0], { now });
    expect(worstStatus(res)).toBe("pass");
    expect(byCheck(res, "geography")!.detail).toMatch(/km from the requested point/);
  });

  it("warns on a missing value (fill value) without removing it", () => {
    expect(byCheck(validateRecord(power().at(-1)!, { now }), "missing")!.status).toBe("warn");
  });

  it("fails an impossible value", () => {
    const r: ProvenanceRecord = { ...power()[0], value: 75 };
    expect(byCheck(validateRecord(r, { now }), "range")).toMatchObject({ status: "fail" });
  });

  it("fails an unexpected unit", () => {
    const r: ProvenanceRecord = { ...power()[0], unit: "K" };
    expect(byCheck(validateRecord(r, { now }), "unit")!.status).toBe("fail");
  });

  it("fails a non-forecast value that describes the future", () => {
    const r: ProvenanceRecord = { ...power()[0], time: { ...power()[0].time, validFrom: "2027-01-01T00:00:00Z", validTo: "2027-01-02T00:00:00Z" } };
    expect(byCheck(validateRecord(r, { now }), "timestamp")!.status).toBe("fail");
  });

  it("fails validTo before validFrom", () => {
    const r: ProvenanceRecord = { ...power()[0], time: { ...power()[0].time, validTo: "2026-12-01T00:00:00Z" } };
    expect(byCheck(validateRecord(r, { now }), "timestamp")!.detail).toMatch(/before validFrom/);
  });

  it("warns when the provider grid point is far from the requested point", () => {
    const r: ProvenanceRecord = { ...power()[0], location: { ...power()[0].location, requested: { lat: 28.7, lon: 85.3 } } };
    expect(byCheck(validateRecord(r, { now }), "geography")!.status).toBe("warn");
  });
});

describe("freshness", () => {
  it("parses ISO durations", () => {
    expect(durationMs("PT1H")).toBe(3_600_000);
    expect(durationMs("P1D")).toBe(86_400_000);
  });

  it("a POWER day from last week is fresh (latency allowed); a value from last year is stale", () => {
    const r = power()[0];
    expect(isStale(r, now)).toBe(false);
    expect(isStale({ ...r, time: { ...r.time, validFrom: "2025-12-01T00:00:00Z", validTo: "2025-12-02T00:00:00Z" } }, now)).toBe(true);
  });

  it("monthly CO₂ for October is fresh in mid-December", () => {
    const co2 = parseGmlCo2(fixture("noaa-gml-co2-mm-mlo-excerpt.csv"), { retrievedAt }).at(-1)!;
    expect(isStale(co2, now)).toBe(false);
  });
});

describe("series checks", () => {
  it("flags duplicates", () => {
    const recs = power();
    const res = validateSeries([...recs, { ...recs[0], id: "rec_duplicate01" }]);
    expect(res.get("rec_duplicate01")?.[0]).toMatchObject({ check: "duplicate", status: "fail" });
  });

  it("flags an outlier with a robust z-score and keeps it", () => {
    const recs = power().slice(0, 7);
    const spike = { ...recs[0], id: "rec_spike00001", value: 45, time: { ...recs[0].time, validFrom: "2026-12-20T00:00:00Z" } };
    const out = applyValidation([...recs, spike], { now });
    const flagged = out.find((r) => r.id === "rec_spike00001")!;
    expect(flagged.value).toBe(45);
    expect(flagged.quality.validation.some((v) => v.check === "outlier" && v.status === "warn")).toBe(true);
  });

  it("haversine distance is sane", () => {
    expect(distanceKm({ lat: 0, lon: 0 }, { lat: 1, lon: 0 })).toBeCloseTo(111.2, 0);
  });
});

describe("aggregation", () => {
  it("computes a monthly mean only when at least 80% of days are present", () => {
    const recs = power(); // 5–12 Dec: 7 values + 1 fill, far below 80% of December
    const [dec] = aggregate(recs, "monthly", "temperature_2m");
    expect(dec.value).toBeNull();
    expect(dec.quality.flags.join(" ")).toMatch(/incomplete period: mean of 7 of 31/);
    expect(dec.derivedFrom).toHaveLength(8);
    expect(dec.processing.status).toBe("aggregated");
  });

  it("sums precipitation and averages temperature", () => {
    const base = power()[0];
    const days = Array.from({ length: 30 }, (_, i) => ({
      ...base,
      id: `rec_day${String(i).padStart(8, "0")}`,
      value: 1,
      time: { ...base.time, validFrom: `2026-11-${String(i + 1).padStart(2, "0")}T00:00:00Z`, validTo: `2026-11-${String(i + 2).padStart(2, "0")}T00:00:00Z` },
    }));
    expect(aggregate(days, "monthly", "temperature_2m")[0].value).toBe(1);
    const precip = days.map((d) => ({ ...d, indicator: { code: "precipitation_sum", name: "p" }, unit: "mm" }));
    expect(aggregate(precip, "monthly", "precipitation_sum")[0].value).toBe(30);
  });

  it("refuses to aggregate records from different sources together", () => {
    const a = power()[0];
    expect(() => aggregate([a, { ...a, id: "rec_other0001", source: { ...a.source, providerId: "open-meteo-archive" } }], "monthly", "temperature_2m")).toThrow(/different sources/);
  });
});
