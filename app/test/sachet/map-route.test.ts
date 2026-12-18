import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { sharedCache } from "@/adapters/shared/client";
import { getDb, resetDb } from "@/server/db";
import * as t from "@/server/db/schema";
import { CHITWAN, KATHMANDU } from "@/server/db/seed-data";
import { DEMO_RECORD_LABEL } from "@/core/sachet";
import { fixture } from "../helpers";

vi.mock("next/server", () => ({ connection: async () => {} }));

/**
 * Prompt 4 endpoints against an in-memory PGlite with the demo seed: map features, district risk, the manual
 * route check, the timeline, the field check and the assistant's read-only Sachet tools. Provider calls replay
 * recorded fixtures or fail; nothing reaches the network.
 */
let ip = 0;
const req = (path: string, init?: RequestInit) => new Request(`http://localhost${path}`, { ...init, headers: { "x-forwarded-for": `10.6.0.${++ip % 250}`, ...(init?.headers ?? {}) } });
const post = (path: string, body: unknown) => req(path, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });

let providers: "ok" | "down" = "down";
beforeAll(async () => {
  // The recorded fixtures are from 2026-12-13 06:45 UTC; pin the clock there so forward-looking rules read them
  // the same way on every day. Only Date is faked (and it keeps ticking), so timers, the database and run ordering behave normally.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-13T07:00:00Z"), shouldAdvanceTime: true });
  process.env.SACHET_PGLITE_DIR = "memory://";
  delete process.env.DATABASE_URL;
  await resetDb();
});
afterAll(async () => {
  vi.useRealTimers();
  await resetDb();
  vi.unstubAllGlobals();
  delete process.env.SACHET_PGLITE_DIR;
});
beforeEach(() => {
  sharedCache.clear();
  providers = "down";
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request) => {
      const url = String(input instanceof Request ? input.url : input);
      if (providers === "down" || url.includes("start_date")) return new Response("upstream error", { status: 503 });
      const table: [string, string][] = [
        ["api.open-meteo.com/v1/forecast", "open-meteo-forecast.json"],
        ["air-quality-api", "open-meteo-air-quality.json"],
        ["flood-api", "open-meteo-flood.json"],
      ];
      const hit = table.find(([k]) => url.includes(k));
      return hit ? new Response(fixture(hit[1]), { status: 200 }) : new Response("not found", { status: 404 });
    }),
  );
});

// A manual route across Chitwan, passing ~0.5 km from the verified demo elephant report (27.592, 84.497)
const CHITWAN_ROUTE = [
  [84.35, 27.59],
  [84.6, 27.59],
];

describe("/api/sachet/map/features", () => {
  it("returns incident features in the view with type, source, time and the DEMO label", async () => {
    const { GET } = await import("@/app/api/sachet/map/features/route");
    const res = await GET(req("/api/sachet/map/features?layer=incidents&bbox=84,27.3,85,28"));
    expect(res.status).toBe(200);
    const b = await res.json();
    expect(b.type).toBe("FeatureCollection");
    expect(b.features).toHaveLength(3);
    const types = b.features.map((f: { properties: { recordType: string } }) => f.properties.recordType).sort();
    expect(types).toEqual(["unverified_report", "verified_report", "verified_report"]);
    for (const f of b.features) {
      expect(f.properties.isDemo).toBe(true);
      expect(f.properties.demoLabel).toBe(DEMO_RECORD_LABEL);
      expect(f.properties.sourceName).toBeTruthy();
      expect(f.properties.timeIso).toMatch(/^\d{4}-/);
    }
    const unverified = b.features.find((f: { properties: { recordType: string } }) => f.properties.recordType === "unverified_report");
    expect(unverified.properties.timeLabel).toMatch(/event date not recorded/);
    expect(unverified.properties.verification).toBe("Unverified report");
  });

  it("returns an empty view outside the records and filters by hazard and time", async () => {
    const { GET } = await import("@/app/api/sachet/map/features/route");
    const empty = await (await GET(req("/api/sachet/map/features?layer=incidents&bbox=80.1,28.5,81,29.5"))).json();
    expect(empty.features).toEqual([]);
    const flood = await (await GET(req("/api/sachet/map/features?layer=incidents&hazard=flood"))).json();
    expect(flood.features).toHaveLength(1);
    const old = await (await GET(req("/api/sachet/map/features?layer=incidents&to=2026-11-30"))).json();
    expect(old.features.map((f: { properties: { title: string } }) => f.properties.title)).toEqual(["DEMO: wildlife-context example (curated history placeholder)"]);
  });

  it("returns demo evidence as observation and forecast markers, stale and labelled", async () => {
    const { GET } = await import("@/app/api/sachet/map/features/route");
    const b = await (await GET(req("/api/sachet/map/features?layer=evidence"))).json();
    const types = new Set(b.features.map((f: { properties: { recordType: string } }) => f.properties.recordType));
    expect(types.has("forecast")).toBe(true);
    for (const f of b.features) {
      expect(f.properties.isDemo).toBe(true);
      expect(f.properties.freshness).not.toMatch(/^Fresh/);
    }
  });

  it("rejects bad parameters", async () => {
    const { GET } = await import("@/app/api/sachet/map/features/route");
    for (const q of ["layer=roads", "layer=incidents&bbox=85,27,84,28", "layer=incidents&bbox=1,2,3", "layer=incidents&from=2026-12-10&to=2026-12-01", "layer=incidents&x=1"]) {
      expect((await GET(req(`/api/sachet/map/features?${q}`))).status).toBe(400);
    }
  });
});

describe("/api/sachet/map/risk", () => {
  it("shows unassessed districts as not assessed, never low, and ignores the demo assessment", async () => {
    const { GET } = await import("@/app/api/sachet/map/risk/route");
    const b = await (await GET(req("/api/sachet/map/risk"))).json();
    expect(b.districts).toHaveLength(77);
    const chitwan = b.districts.find((d: { areaId: string }) => d.areaId === CHITWAN);
    expect(chitwan).toMatchObject({ state: "not_assessed", highest: null });
    expect(b.counts.not_assessed).toBe(77);
    expect(b.notice).toMatch(/not an official warning/);
  });

  it("colours a district from its representative-point assessment after a district check", async () => {
    providers = "ok";
    const { GET: assess } = await import("@/app/api/sachet/assess/route");
    expect((await assess(req(`/api/sachet/assess?area=${KATHMANDU}`))).status).toBe(200);
    const { GET } = await import("@/app/api/sachet/map/risk/route");
    const b = await (await GET(req("/api/sachet/map/risk"))).json();
    const ktm = b.districts.find((d: { areaId: string }) => d.areaId === KATHMANDU);
    expect(ktm.state).toBe("assessed");
    expect(ktm.highest).toBe("moderate");
    expect(ktm.drivers).toEqual(["air_quality"]);
    expect(ktm.insufficient).toContain("flood");
  });
});

describe("POST /api/sachet/route", () => {
  it("finds exposure along part of the route, per hazard, with distance and uncertainty", async () => {
    const { POST } = await import("@/app/api/sachet/route/route");
    const res = await POST(post("/api/sachet/route", { coordinates: CHITWAN_ROUTE, bufferKm: 1 }));
    expect(res.status).toBe(200);
    const b = await res.json();
    expect(b.method).toMatch(/not road-network routing/);
    expect(b.overview.districts.some((d: { name: string }) => d.name === "Chitwan District")).toBe(true);
    expect(b.overall.status).toBe("exposure_identified");
    expect(b.overall.text).toBe("Potential hazard exposure identified along part of this route.");
    const wildlife = b.hazards.find((h: { hazard: string }) => h.hazard === "wildlife");
    expect(wildlife.status).toBe("exposure_identified");
    const elephant = wildlife.records.find((r: { title: string }) => r.title.includes("elephant"));
    expect(elephant.exposure).toBe("within");
    expect(elephant.distanceKm).toBeLessThan(1);
    expect(elephant.demoLabel).toBe(DEMO_RECORD_LABEL);
    // The context record 4.4 km away with ±5 km precision may be inside the buffer: kept, marked uncertain
    const context = wildlife.records.find((r: { title: string }) => r.title.includes("wildlife-context"));
    expect(context.exposure).toBe("possibly_within");
    // Hazards with no records and no current data are insufficient, not low
    const fire = b.hazards.find((h: { hazard: string }) => h.hazard === "fire");
    expect(fire.status).toBe("insufficient_data");
    // Expired demo assessment and stale demo evidence are labelled, never used as current
    const rain = b.hazards.find((h: { hazard: string }) => h.hazard === "rain");
    expect(rain.assessments[0]).toMatchObject({ expired: true });
    expect(rain.assessments[0].levelLabel).toMatch(/DEMO/);
    expect(rain.evidence.every((e: { usableAsCurrent: boolean }) => !e.usableAsCurrent)).toBe(true);
    expect(b.comparison.supported).toBe(false);
    expect(b.noGuarantee).toMatch(/cannot tell you that a route is safe/);
    expect(JSON.stringify(b)).not.toMatch(/guaranteed safe|safe route|safest|hazard-free|risk-free/i);
  });

  it("keeps nearby records outside the buffer as context and never marks the whole route", async () => {
    const { POST } = await import("@/app/api/sachet/route/route");
    // ~2.2 km south of the elephant report
    const b = await (await POST(post("/api/sachet/route", { coordinates: [[84.45, 27.572], [84.55, 27.572]], bufferKm: 0.5 }))).json();
    const wildlife = b.hazards.find((h: { hazard: string }) => h.hazard === "wildlife");
    const elephant = wildlife.records.find((r: { title: string }) => r.title.includes("elephant"));
    expect(elephant.exposure).toBe("nearby");
  });

  it("says there is not enough data when nothing is known along the route", async () => {
    const { POST } = await import("@/app/api/sachet/route/route");
    const b = await (await POST(post("/api/sachet/route", { coordinates: [[81.0, 29.3], [81.1, 29.35]] }))).json();
    expect(b.overall.status).toBe("insufficient_data");
    expect(b.overall.text).toBe("There is not enough data to evaluate this route.");
  });

  it("rejects empty, invalid, outside-Nepal and non-JSON routes", async () => {
    const { POST } = await import("@/app/api/sachet/route/route");
    expect((await POST(post("/api/sachet/route", { coordinates: [] }))).status).toBe(400);
    expect((await POST(post("/api/sachet/route", "not json"))).status).toBe(400);
    expect((await POST(post("/api/sachet/route", { coordinates: [[84.3, 27.6]] }))).status).toBe(422);
    expect((await POST(post("/api/sachet/route", { coordinates: [[77.2, 28.6], [77.3, 28.7]] }))).status).toBe(422);
    expect((await POST(post("/api/sachet/route", { coordinates: CHITWAN_ROUTE, bufferKm: 50 }))).status).toBe(400);
  });
});

describe("/api/sachet/timeline", () => {
  it("places incidents at their event date and labels report-only dates", async () => {
    const { GET } = await import("@/app/api/sachet/timeline/route");
    const b = await (await GET(req(`/api/sachet/timeline?family=incident&area=${CHITWAN}`))).json();
    // Three demo incidents plus the Chitwan row from the wildlife compilation (district status, no event date).
    expect(b.counts.incident).toBe(4);
    const elephant = b.items.find((i: { title: string }) => i.title.includes("elephant"));
    expect(elephant).toMatchObject({ atLabel: "Event date", at: "2026-12-11T17:30:00.000Z", secondary: { label: "Reported" }, verification: "Verified", isDemo: true, demoLabel: DEMO_RECORD_LABEL });
    const flood = b.items.find((i: { title: string }) => i.title.includes("water"));
    expect(flood.atLabel).toMatch(/event date not recorded/);
    expect(flood.verification).toBe("Unverified report");
  });

  it("places forecasts at their issue time and assessments when made, and filters", async () => {
    const { GET } = await import("@/app/api/sachet/timeline/route");
    const ev = await (await GET(req(`/api/sachet/timeline?family=evidence&hazard=rain&area=${CHITWAN}`))).json();
    expect(ev.items[0]).toMatchObject({ recordType: "forecast", atLabel: "Forecast issued", at: "2026-12-12T00:00:00.000Z", secondary: { label: "Forecast for" } });
    const asm = await (await GET(req(`/api/sachet/timeline?family=assessment&area=${CHITWAN}`))).json();
    expect(asm.items[0].notice).toMatch(/not an official warning/);
    const verified = await (await GET(req("/api/sachet/timeline?status=unverified"))).json();
    expect(verified.items.every((i: { family: string }) => i.family === "incident")).toBe(true);
    expect((await GET(req("/api/sachet/timeline?from=2026-12-10&to=2026-12-01"))).status).toBe(400);
  });
});

describe("/api/sachet/field", () => {
  it("gives plain cards for a district, separates guidance and shows the guidance gap", async () => {
    providers = "ok";
    const { GET } = await import("@/app/api/sachet/field/route");
    const res = await GET(req(`/api/sachet/field?area=${CHITWAN}`));
    expect(res.status).toBe(200);
    const b = await res.json();
    expect(b.cards.map((c: { hazard: string }) => c.hazard)).toEqual(["rain", "flood", "landslide", "wildlife", "air_quality"]);
    expect(b.notCovered.map((n: { hazard: string }) => n.hazard)).toEqual(["fire", "heat"]);
    const wildlife = b.cards.find((c: { hazard: string }) => c.hazard === "wildlife");
    expect(wildlife.isDemo).toBe(true);
    expect(wildlife.evidenceType).toMatch(/DEMO/);
    for (const c of b.cards) {
      expect(c.guidance).toEqual([]);
      expect(c.guidanceGap).toMatch(/no entry for this hazard yet/);
      expect(c.where).toMatch(/Chitwan District/);
    }
    const text = JSON.stringify(b);
    expect(text).not.toMatch(/you are in danger|you are safe|field is safe|guaranteed/i);
    expect(b.limitations.join(" ")).toMatch(/does not track you/);
  });

  it("uses curated guidance with its source when the library has an entry", async () => {
    const db = await getDb();
    await db.insert(t.safetyActions).values({ id: randomUUID(), hazardType: "rain", text: "Test guidance line.", sourceTitle: "Test source", sourceUrl: "https://www.dhm.gov.np/", active: true });
    const { GET } = await import("@/app/api/sachet/field/route");
    const b = await (await GET(req(`/api/sachet/field?area=${CHITWAN}`))).json();
    const rain = b.cards.find((c: { hazard: string }) => c.hazard === "rain");
    expect(rain.guidance[0]).toMatchObject({ text: "Test guidance line.", sourceTitle: "Test source", official: true });
    expect(rain.guidanceGap).toBeNull();
    await db.execute(sql`delete from safety_actions where text = 'Test guidance line.'`);
  });

  it("never stores a point (it may be the person's position)", async () => {
    const db = await getDb();
    const count = async () => (await db.select({ n: sql<number>`count(*)::int` }).from(t.riskAssessments))[0].n;
    const before = await count();
    const { GET } = await import("@/app/api/sachet/field/route");
    const res = await GET(req("/api/sachet/field?lat=27.63&lon=84.41"));
    expect(res.status).toBe(200);
    expect((await res.json()).place.pointKind).toBe("point");
    expect(await count()).toBe(before);
    expect((await GET(req("/api/sachet/field?lat=27.6"))).status).toBe(400);
    expect((await GET(req("/api/sachet/field?lat=28.6&lon=80.05"))).status).toBe(422);
  });
});

describe("assistant Sachet tools", () => {
  it("are registered, read-only and validate their arguments", async () => {
    const { executeTool, toolDeclarations } = await import("@/ai/tools");
    const names = toolDeclarations().map((d) => d.name);
    for (const n of ["sachet_find_area", "sachet_assess_place", "sachet_list_incidents", "sachet_route_exposure", "sachet_timeline", "sachet_feed_health"]) expect(names).toContain(n);
    expect(names.some((n) => /create|update|delete|verify|approve|send|alert/.test(n))).toBe(false);
    const area = await executeTool("sachet_find_area", { query: "chitwan" });
    expect(area.ok && (area.output!.data as { areas: { id: string }[] }).areas[0].id).toBe(CHITWAN);
    const db = await getDb();
    const count = async () => (await db.select({ n: sql<number>`count(*)::int` }).from(t.riskAssessments))[0].n;
    const before = await count();
    const assess = await executeTool("sachet_assess_place", { areaId: CHITWAN });
    expect(assess.ok).toBe(true);
    expect(JSON.stringify(assess.output!.data)).toMatch(/not an official warning/);
    expect(await count()).toBe(before);
    const route = await executeTool("sachet_route_exposure", { coordinates: CHITWAN_ROUTE });
    expect((route.output!.data as { overall: { status: string } }).overall.status).toBe("exposure_identified");
    const inc = await executeTool("sachet_list_incidents", { areaId: CHITWAN });
    const rows = (inc.output!.data as { incidents: { isDemo: boolean; verificationStatus: string }[] }).incidents;
    expect(rows.filter((i) => !i.isDemo).every((i) => i.verificationStatus === "unverified")).toBe(true);
    expect((await executeTool("sachet_assess_place", { lat: 27.6 })).error?.code).toBe("invalid_arguments");
    expect((await executeTool("sachet_feed_health", {})).ok).toBe(true);
    expect((await executeTool("sachet_timeline", { family: "incident" })).ok).toBe(true);
  }, 60_000);
});
