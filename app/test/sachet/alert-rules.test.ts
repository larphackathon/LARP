import { describe, expect, it } from "vitest";
import { checkGeofence, validGeometry, type AreaLike, type EvidenceLocation } from "@/services/sachet/alerts/geofence";
import { blocking, renderPreview, validateAlert, type ValidationInput } from "@/services/sachet/alerts/validate";
import { canTransition, contentHash, TRANSITIONS, type AlertContent } from "@/services/sachet/alerts/policy";
import { duplicateCandidates, personalDataIn, textSimilarity } from "@/services/sachet/incidents";
import { ALERT_PREVIEW_PREFIX, DEMO_MODE_NOTICE } from "@/core/sachet";

/** Pure rules: geofence, alert validation, the state machine, content hashing, duplicates. No database. */

const square = (x: number, y: number, s: number) => ({ type: "Polygon", coordinates: [[[x, y], [x + s, y], [x + s, y + s], [x, y + s], [x, y]]] });
const index = new Map<string, AreaLike>([
  ["np", { id: "np", name: "Nepal", level: "country", parentId: null, geometry: square(80, 26, 9) }],
  ["prov", { id: "prov", name: "Test Province", level: "province", parentId: "np", geometry: square(84, 27, 2) }],
  ["d1", { id: "d1", name: "District One", level: "district", parentId: "prov", geometry: square(84, 27, 1) }],
  ["d2", { id: "d2", name: "District Two", level: "district", parentId: "prov", geometry: square(85, 27, 1) }],
  ["nogeo", { id: "nogeo", name: "No Geometry", level: "district", parentId: "prov", geometry: null }],
  ["badgeo", { id: "badgeo", name: "Bad Geometry", level: "district", parentId: "prov", geometry: { type: "Polygon", coordinates: [[[84, 27], [85, 27]]] } }],
]);
const inc = (lat: number, lon: number, precisionM = 200, areaId: string | null = "d1"): EvidenceLocation => ({ kind: "incident", id: `i${lat}${lon}`, label: "Incident", areaId, point: { lat, lon }, precisionM });
const codes = (r: { issues: { code: string }[] }) => r.issues.map((i) => i.code);

describe("geofence", () => {
  it("accepts a valid district target that contains the evidence", () => {
    const r = checkGeofence(["d1"], index, [inc(27.5, 84.5)]);
    expect(blocking(r.issues as never)).toEqual([]);
    expect(r.relations[0].insideTargets).toEqual(["District One"]);
  });
  it("blocks an unknown area, missing geometry and invalid geometry", () => {
    expect(codes(checkGeofence(["nope"], index, [inc(27.5, 84.5)]))).toContain("unknown_area");
    expect(codes(checkGeofence(["nogeo"], index, [inc(27.5, 84.5)]))).toContain("missing_geometry");
    expect(codes(checkGeofence(["badgeo"], index, [inc(27.5, 84.5)]))).toContain("invalid_geometry");
    expect(validGeometry(square(84, 27, 1))).toBe(true);
    expect(validGeometry({ type: "Point", coordinates: [84, 27] })).toBe(false);
  });
  it("blocks a missing target and evidence outside the target", () => {
    expect(codes(checkGeofence([], index, [inc(27.5, 84.5)]))).toContain("missing_target");
    expect(codes(checkGeofence(["d2"], index, [inc(27.5, 84.5)]))).toContain("evidence_outside_target");
  });
  it("blocks an incorrectly expanded target (extra district with no evidence, or a province/country)", () => {
    expect(codes(checkGeofence(["d1", "d2"], index, [inc(27.5, 84.5)]))).toContain("target_without_evidence");
    expect(codes(checkGeofence(["prov"], index, [inc(27.5, 84.5)]))).toContain("target_broader_than_evidence");
    expect(codes(checkGeofence(["np"], index, [inc(27.5, 84.5)]))).toContain("target_too_broad");
  });
  it("warns when an approximate location's uncertainty crosses the target boundary, and states district granularity", () => {
    const near = checkGeofence(["d1"], index, [inc(27.5, 84.995, 2000)]);
    expect(codes(near)).toContain("uncertainty_crosses_boundary");
    expect(near.issues.find((i) => i.code === "uncertainty_crosses_boundary")!.severity).toBe("warn");
    expect(near.relations[0].note).toMatch(/approximate/);
    expect(codes(near)).toContain("district_granularity");
  });
  it("blocks evidence without any location", () => {
    expect(codes(checkGeofence(["d1"], index, [{ kind: "incident", id: "x", label: "No place", areaId: null, point: null, precisionM: null }]))).toContain("evidence_without_location");
    expect(codes(checkGeofence(["d1"], index, []))).toContain("missing_evidence_location");
  });
  it("relates an area-level assessment to its district and ancestors", () => {
    const r = checkGeofence(["d1"], index, [{ kind: "assessment", id: "a", label: "Assessment", areaId: "d1", point: null, precisionM: null }]);
    expect(blocking(r.issues as never)).toEqual([]);
  });
});

const now = Date.parse("2026-12-13T12:00:00Z");
const content = (over: Partial<AlertContent> = {}): AlertContent => ({
  hazardType: "wildlife",
  tier: "advisory",
  title: "Demo advisory",
  message: "Elephant movement was verified near farmland this evening.",
  effectiveAt: null,
  expiresAt: "2026-12-14T00:00:00Z",
  supersedesId: null,
  targets: ["d1"],
  actions: [],
  evidence: { incidents: ["i1"], assessments: [] },
  ...over,
});
const okGeo = checkGeofence(["d1"], index, [inc(27.5, 84.5)]);
const verifiedInc = { id: "i1", title: "Elephant", type: "wildlife", verificationStatus: "verified", occurredAt: "2026-12-13T10:00:00Z", reportedAt: "2026-12-13T10:10:00Z" };
const input = (over: Partial<ValidationInput> = {}): ValidationInput => ({ content: content(), incidents: [verifiedInc], assessments: [], actions: [], geofence: okGeo, now, ...over });
const blockCodes = (v: ValidationInput) => blocking(validateAlert(v)).map((i) => i.code);

describe("alert validation", () => {
  it("passes a well-formed advisory with a verified incident (with the library-gap warning)", () => {
    const issues = validateAlert(input());
    expect(blocking(issues)).toEqual([]);
    expect(issues.map((i) => i.code)).toContain("no_approved_action");
  });
  it("blocks missing pieces: message, hazard, expiry, evidence, target", () => {
    expect(blockCodes(input({ content: content({ message: "" }) }))).toContain("empty_message");
    expect(blockCodes(input({ content: content({ hazardType: "" }) }))).toContain("missing_hazard");
    expect(blockCodes(input({ content: content({ expiresAt: "" }) }))).toContain("missing_expiry");
    expect(blockCodes(input({ content: content({ evidence: { incidents: [], assessments: [] } }), incidents: [] }))).toContain("missing_evidence");
    expect(blockCodes(input({ geofence: checkGeofence([], index, [inc(27.5, 84.5)]) }))).toContain("missing_target");
  });
  it("blocks an expired or too-long validity", () => {
    expect(blockCodes(input({ content: content({ expiresAt: "2026-12-13T11:00:00Z" }) }))).toContain("expiry_in_past");
    expect(blockCodes(input({ content: content({ expiresAt: "2026-12-20T00:00:00Z" }) }))).toContain("validity_too_long");
    expect(blockCodes(input({ content: content({ tier: "warning", expiresAt: "2026-12-14T13:00:00Z" }) }))).toContain("validity_too_long");
  });
  it("never accepts an unverified incident, and blocks contradictions with the source record", () => {
    expect(blockCodes(input({ incidents: [{ ...verifiedInc, verificationStatus: "unverified" }] }))).toContain("unverified_evidence");
    expect(blockCodes(input({ content: content({ hazardType: "flood" }) }))).toContain("evidence_hazard_mismatch");
  });
  it("applies tier evidence rules: watch needs a high assessment or verified incident; warning needs both and current", () => {
    const moderate = { id: "a1", hazardType: "wildlife", level: "moderate", validUntil: "2026-12-13T18:00:00Z", isDemo: false };
    const high = { ...moderate, level: "high" };
    const base = { content: content({ tier: "watch", evidence: { incidents: [], assessments: ["a1"] } }), incidents: [] };
    expect(blockCodes(input({ ...base, assessments: [moderate] }))).toContain("tier_evidence_insufficient");
    expect(blockCodes(input({ ...base, assessments: [high] }))).toEqual([]);
    const warn = content({ tier: "warning", expiresAt: "2026-12-13T20:00:00Z" });
    expect(blockCodes(input({ content: warn }))).toContain("tier_needs_current_assessment");
    expect(blockCodes(input({ content: { ...warn, evidence: { incidents: ["i1"], assessments: ["a1"] } }, assessments: [high] }))).toEqual([]);
    const old = { ...verifiedInc, occurredAt: "2026-12-01T00:00:00Z" };
    expect(blockCodes(input({ content: { ...warn, evidence: { incidents: ["i1"], assessments: ["a1"] } }, incidents: [old], assessments: [high] }))).toContain("incident_not_current");
  });
  it("blocks stale assessments and insufficient-data assessments", () => {
    const stale = { id: "a1", hazardType: "wildlife", level: "high", validUntil: "2026-12-13T11:00:00Z", isDemo: false };
    expect(blockCodes(input({ assessments: [stale], content: content({ evidence: { incidents: ["i1"], assessments: ["a1"] } }) }))).toContain("stale_assessment");
    expect(blockCodes(input({ assessments: [{ ...stale, validUntil: "2026-12-13T18:00:00Z", level: "insufficient_data" }], content: content({ evidence: { incidents: ["i1"], assessments: ["a1"] } }) }))).toContain(
      "assessment_insufficient",
    );
  });
  it("blocks unsupported actions, unrest categories and claims of official status or real delivery", () => {
    expect(blockCodes(input({ content: content({ actions: ["s1"] }), actions: [{ id: "s1", hazardType: "flood", active: true, curationStatus: "approved" }] }))).toContain("action_hazard_mismatch");
    expect(blockCodes(input({ content: content({ actions: ["s1"] }), actions: [{ id: "s1", hazardType: "wildlife", active: false, curationStatus: "retired" }] }))).toContain("action_not_approved");
    expect(blockCodes(input({ content: content({ actions: ["s1"] }), actions: [] }))).toContain("action_not_found");
    expect(blockCodes(input({ content: content({ message: "A protest crowd is gathering near the bridge tonight." }) }))).toContain("excluded_category");
    expect(blockCodes(input({ content: content({ message: "This is an official warning from the Government of Nepal." }) }))).toContain("false_authority");
    expect(validateAlert(input({ content: content({ message: "Elephants were seen. Evacuate the village immediately please." }) })).map((i) => i.code)).toContain("possible_unsupported_instruction");
  });
  it("the preview always carries the DEMO marking", () => {
    const p = renderPreview(content(), ["District One"], []);
    expect(p.startsWith(ALERT_PREVIEW_PREFIX)).toBe(true);
    expect(p).toContain(DEMO_MODE_NOTICE);
    expect(p).toMatch(/No approved safety action/);
  });
});

describe("state machine and content hash", () => {
  it("has no shortcut to active and nothing leaves a terminal state", () => {
    expect(canTransition("draft", "approved")).toBe(false);
    expect(canTransition("draft", "active")).toBe(false);
    expect(canTransition("pending_approval", "active")).toBe(false);
    for (const s of ["rejected", "expired", "cleared", "cancelled"]) for (const to of Object.keys(TRANSITIONS)) expect(canTransition(s, to)).toBe(false);
    expect(canTransition("approved", "active")).toBe(true);
    expect(canTransition("active", "cleared")).toBe(true);
  });
  it("any material change gives a different hash; target order does not", () => {
    const h = contentHash(content());
    expect(contentHash(content({ message: content().message + "!" }))).not.toBe(h);
    expect(contentHash(content({ targets: ["d1", "d2"] }))).not.toBe(h);
    expect(contentHash(content({ tier: "watch" }))).not.toBe(h);
    expect(contentHash(content({ targets: ["d2", "d1"] }))).toBe(contentHash(content({ targets: ["d1", "d2"] })));
  });
});

describe("duplicates and privacy", () => {
  const base = { title: "Elephant in field", description: "Elephant eating maize", incidentType: "wildlife", verificationStatus: "unverified", occurredAt: null, reportedAt: "2026-12-13T10:00:00Z", lat: 27.5, lon: 84.5, locationPrecisionM: 200 };
  it("needs related category, nearby location and close time together", () => {
    const close = { ...base, id: "b", lat: 27.502 };
    expect(duplicateCandidates({ ...base, id: "a" }, [close]).map((c) => c.id)).toEqual(["b"]);
    expect(duplicateCandidates({ ...base, id: "a" }, [{ ...close, reportedAt: "2026-12-10T10:00:00Z" }])).toEqual([]); // same place, different day
    expect(duplicateCandidates({ ...base, id: "a" }, [{ ...close, incidentType: "fire" }])).toEqual([]);
    expect(duplicateCandidates({ ...base, id: "a" }, [{ ...close, lat: 27.6 }])).toEqual([]);
  });
  it("text similarity is a hint between 0 and 1", () => {
    expect(textSimilarity("elephant eating maize", "elephant eating maize")).toBe(1);
    expect(textSimilarity("elephant", "flood water")).toBe(0);
  });
  it("detects contact details", () => {
    expect(personalDataIn("call 9841234567")).toBe(true);
    expect(personalDataIn("mail me at a.b@example.com")).toBe(true);
    expect(personalDataIn("Two elephants near the school at 7 pm")).toBe(false);
  });
});
