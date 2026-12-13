import { describe, expect, it } from "vitest";
import { evidenceFeatures, incidentFeatures } from "@/services/sachet/map-features";
import { evidenceRecordType, FRESHNESS_LABEL, incidentDate, incidentRecordType, MAP_RECORD_TYPES } from "@/core/sachet-map";
import { DEMO_RECORD_LABEL } from "@/core/sachet";
import type { EvidenceView, IncidentView } from "@/services/sachet/records";

/** Map feature building (pure). The browser map draws exactly these features and popups. */
const incident = (o: Partial<IncidentView>): IncidentView => ({
  id: "i1",
  type: "wildlife",
  title: "Record",
  description: "",
  origin: "community_report",
  verificationStatus: "verified",
  occurredAt: "2026-12-01T10:00:00.000Z",
  reportedAt: "2026-12-02T10:00:00.000Z",
  location: { lat: 27.6, lon: 84.4, precisionM: 100, rounded: true },
  area: { id: "a", name: "Chitwan District" },
  species: null,
  severityReported: "unknown",
  source: { id: "s", name: "Source name", attribution: "Attribution text", connection: "curated" },
  isDemo: false,
  demoLabel: null,
  verification: null,
  ...o,
});

describe("record types", () => {
  it("gives incidents, reports, historical records and evidence different types and labels", () => {
    expect(incidentRecordType({ origin: "community_report", verificationStatus: "verified" })).toBe("verified_report");
    expect(incidentRecordType({ origin: "community_report", verificationStatus: "unverified" })).toBe("unverified_report");
    expect(incidentRecordType({ origin: "demo", verificationStatus: "under_review" })).toBe("unverified_report");
    expect(incidentRecordType({ origin: "historical_dataset", verificationStatus: "unverified" })).toBe("historical_record");
    expect(incidentRecordType({ origin: "community_report", verificationStatus: "rejected" })).toBeNull();
    expect(evidenceRecordType({ kind: "forecast", isOfficialWarning: false })).toBe("forecast");
    expect(evidenceRecordType({ kind: "modelled", isOfficialWarning: false })).toBe("model_estimate");
    expect(evidenceRecordType({ kind: "observed", isOfficialWarning: false })).toBe("observation");
    expect(evidenceRecordType({ kind: "forecast", isOfficialWarning: true })).toBe("official_warning");
    const labels = Object.values(MAP_RECORD_TYPES).map((m) => m.label);
    const shapes = Object.values(MAP_RECORD_TYPES).map((m) => m.shape);
    expect(new Set(labels).size).toBe(labels.length);
    expect(new Set(shapes).size).toBe(shapes.length); // shape, not only colour, tells them apart
  });

  it("never labels any freshness state as live", () => {
    for (const v of Object.values(FRESHNESS_LABEL)) expect(v.toLowerCase()).not.toContain("live");
    expect(FRESHNESS_LABEL.stale).toMatch(/Stale/);
    expect(FRESHNESS_LABEL.expired).toMatch(/Expired/);
  });

  it("uses the event date when known and says so when only the report date exists", () => {
    expect(incidentDate({ occurredAt: "2026-12-01T00:00:00Z", reportedAt: "2026-12-05T00:00:00Z" })).toMatchObject({ label: "Event date", eventDateKnown: true });
    expect(incidentDate({ occurredAt: null, reportedAt: "2026-12-05T00:00:00Z" }).label).toMatch(/event date not recorded/);
  });
});

describe("incidentFeatures", () => {
  it("puts source, timestamp, verification and the demo label on every feature", () => {
    const set = incidentFeatures([incident({ isDemo: true, demoLabel: DEMO_RECORD_LABEL, origin: "demo" })]);
    const p = set.features[0].properties;
    expect(set.features[0].geometry.coordinates).toEqual([84.4, 27.6]);
    expect(p).toMatchObject({ recordType: "verified_report", sourceName: "Source name", attribution: "Attribution text", timeIso: "2026-12-01T10:00:00.000Z", timeLabel: "Event date", verification: "Verified", isDemo: true, demoLabel: DEMO_RECORD_LABEL });
  });

  it("does not place records without coordinates and says why", () => {
    const set = incidentFeatures([incident({ id: "x", location: { lat: null, lon: null, precisionM: null, rounded: true } }), incident({ id: "y", location: { lat: 999, lon: 84, precisionM: 100, rounded: true }, area: null })]);
    expect(set.features).toHaveLength(0);
    expect(set.unmapped.map((u) => u.id)).toEqual(["x", "y"]);
    expect(set.unmapped[0].reason).toMatch(/Location unavailable/);
  });

  it("marks coarse locations as approximate and drops rejected reports", () => {
    const set = incidentFeatures([incident({ id: "a", location: { lat: 27.6, lon: 84.4, precisionM: 5000, rounded: true } }), incident({ id: "r", verificationStatus: "rejected" })]);
    expect(set.features.map((f) => f.id)).toEqual(["a"]);
    expect(set.features[0].properties.approximate).toBe(true);
  });

  it("returns an empty collection for no records", () => {
    expect(incidentFeatures([])).toEqual({ type: "FeatureCollection", features: [], unmapped: [] });
  });
});

describe("evidenceFeatures", () => {
  it("labels forecasts as forecasts with their freshness, never as incidents", () => {
    const e = {
      id: "e1",
      kind: "forecast",
      hazardType: "rain",
      indicator: "precipitation_sum",
      value: 12.34,
      unit: "mm",
      area: { id: "a", name: "Kathmandu District" },
      validFrom: "2026-12-13T00:00:00.000Z",
      validTo: null,
      issuedAt: null,
      retrievedAt: "2026-12-13T01:00:00.000Z",
      stale: true,
      freshness: "stale",
      category: "live",
      isDemo: false,
      isOfficialWarning: false,
      source: { id: "open-meteo", name: "Open-Meteo", attribution: "x", connection: "live" },
      record: { location: { lat: 27.7, lon: 85.3 }, indicator: { name: "Daily precipitation total" }, source: { attribution: "Weather data by Open-Meteo.com" } },
    } as unknown as EvidenceView;
    const p = evidenceFeatures([e]).features[0].properties;
    expect(p).toMatchObject({ recordType: "forecast", recordTypeLabel: "Forecast", timeLabel: "Forecast for", freshness: FRESHNESS_LABEL.stale, value: "12.34 mm", approximate: true, attribution: "Weather data by Open-Meteo.com" });
  });
});
