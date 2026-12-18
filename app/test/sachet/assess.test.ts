import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedCache } from "@/adapters/shared/client";
import { resetDb, getDb } from "@/server/db";
import { KATHMANDU, CHITWAN } from "@/server/db/seed-data";
import * as t from "@/server/db/schema";
import { eq } from "drizzle-orm";
import { fixture } from "../helpers";

vi.mock("next/server", () => ({ connection: async () => {} }));

/**
 * Place assessment and ingestion end to end, against an in-memory PGlite. Provider calls replay the
 * recorded Kathmandu responses in test/fixtures. The 1991–2020 discharge record has no recorded fixture,
 * so it fails here (no network), which the flood rule must report as insufficient data.
 */
let mode: "ok" | "down" = "ok";
function providerFetch() {
  return vi.fn(async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    if (mode === "down") return new Response("upstream error", { status: 503 });
    if (url.includes("flood-api") && url.includes("start_date")) return new Response("not recorded", { status: 503 });
    const table: [string, string][] = [
      ["api.open-meteo.com/v1/forecast", "open-meteo-forecast.json"],
      ["air-quality-api", "open-meteo-air-quality.json"],
      ["flood-api", "open-meteo-flood.json"],
    ];
    const hit = table.find(([k]) => url.includes(k));
    return hit ? new Response(fixture(hit[1]), { status: 200 }) : new Response("not found", { status: 404 });
  });
}

let ip = 0;
const req = (path: string, init?: RequestInit) => new Request(`http://localhost${path}`, { ...init, headers: { "x-forwarded-for": `10.7.0.${++ip % 250}`, ...(init?.headers ?? {}) } });

beforeAll(async () => {
  // The recorded fixtures are from 2026-12-13 06:45 UTC; pin the clock there so forward-looking rules read them
  // the same way on every day. Only Date is faked (and it keeps ticking), so timers, the database and run ordering behave normally.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-13T07:00:00Z"), shouldAdvanceTime: true });
  process.env.SACHET_PGLITE_DIR = "memory://";
  process.env.INGEST_SECRET = "test-secret-test-secret-123";
  delete process.env.DATABASE_URL;
  const { resetServerEnv } = await import("@/server/env");
  resetServerEnv();
  await resetDb();
  // Open, migrate and seed here, so the first test's 5 s budget is not spent on database start-up under load
  await getDb();
}, 60_000);
afterAll(async () => {
  vi.useRealTimers();
  await resetDb();
  vi.unstubAllGlobals();
  delete process.env.SACHET_PGLITE_DIR;
  delete process.env.INGEST_SECRET;
});
beforeEach(() => {
  sharedCache.clear();
  mode = "ok";
  vi.stubGlobal("fetch", providerFetch());
});

describe("/api/sachet/assess", () => {
  it("assesses a point in Kathmandu from live inputs, per hazard, with a named driver", async () => {
    const { GET } = await import("@/app/api/sachet/assess/route");
    const res = await GET(req("/api/sachet/assess?lat=27.7017&lon=85.3206"));
    expect(res.status).toBe(200);
    const b = await res.json();
    expect(b.place).toMatchObject({ areaId: KATHMANDU, areaName: "Kathmandu District", pointKind: "point" });
    const by = Object.fromEntries(b.assessments.map((a: { hazard: string }) => [a.hazard, a]));
    // Recorded forecast: 5.5 mm, 0, 0 → DHM "light" → low concern (never "safe")
    expect(by.rain.level).toBe("low");
    expect(by.rain.explanation).toContain("5.5 mm");
    expect(by.rain.explanation).toContain("not a safety guarantee");
    // Recorded CAMS PM2.5 26.5 µg/m³ → above the WHO guideline → moderate
    expect(by.air_quality.level).toBe("moderate");
    expect(by.air_quality.factors[0].kind).toBe("modelled");
    // No comparison record → no flood level
    expect(by.flood.level).toBe("insufficient_data");
    expect(by.fire.level).toBe("insufficient_data");
    expect(by.wildlife.level).toBe("insufficient_data");
    expect(b.summary.drivers).toEqual(["air_quality"]);
    expect(b.inputs.find((i: { indicator: string }) => i.indicator === "pm25").status).toBe("live");
    expect(JSON.stringify(b)).not.toMatch(/INGEST_SECRET|test-secret/);
  });

  it("uses documented wildlife context in Chitwan and labels it as demo", async () => {
    const { GET } = await import("@/app/api/sachet/assess/route");
    const b = await (await GET(req(`/api/sachet/assess?area=${CHITWAN}`))).json();
    const w = b.assessments.find((a: { hazard: string }) => a.hazard === "wildlife");
    expect(["low", "moderate"]).toContain(w.level);
    expect(w.isDemo).toBe(true);
    expect(w.explanation).toContain("DEMO");
  });

  it("rejects places outside Nepal, provinces and bad input", async () => {
    const { GET } = await import("@/app/api/sachet/assess/route");
    expect((await GET(req("/api/sachet/assess?lat=27.0&lon=89.5"))).status).toBe(400);
    expect((await GET(req("/api/sachet/assess?lat=26.5&lon=88.5"))).status).toBe(422);
    expect((await GET(req("/api/sachet/assess?lat=27.7"))).status).toBe(400);
    const db = await getDb();
    const [prov] = await db.select().from(t.areas).where(eq(t.areas.level, "province")).limit(1);
    expect((await GET(req(`/api/sachet/assess?area=${prov.id}`))).status).toBe(422);
  });
});

describe("ingestion", () => {
  const post = (body: unknown, secret = "test-secret-test-secret-123") =>
    req("/api/sachet/ingest", { method: "POST", body: JSON.stringify(body), headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" } });

  it("requires the secret", async () => {
    const { POST } = await import("@/app/api/sachet/ingest/route");
    expect((await POST(post({}, "wrong"))).status).toBe(401);
    expect((await POST(post({ areas: ["x"] }))).status).toBe(400);
  });

  it("stores evidence once, records runs, and keeps data when a later refresh fails", async () => {
    const { POST } = await import("@/app/api/sachet/ingest/route");
    const db = await getDb();
    const first = await (await POST(post({ areas: [KATHMANDU] }))).json();
    expect(first.sources.find((s: { sourceId: string }) => s.sourceId === "open-meteo-air-quality").status).toBe("ok");
    const countLive = async () => (await db.select().from(t.evidenceRecords).where(eq(t.evidenceRecords.isDemo, false))).length;
    const n1 = await countLive();
    expect(n1).toBeGreaterThan(0);

    sharedCache.clear();
    await POST(post({ areas: [KATHMANDU] }));
    expect(await countLive()).toBe(n1); // idempotent: same provider records, no duplicates

    mode = "down";
    sharedCache.clear();
    const failed = await (await POST(post({ areas: [KATHMANDU] }))).json();
    expect(failed.sources.find((s: { sourceId: string }) => s.sourceId === "open-meteo-air-quality").status).toBe("failed");
    expect(await countLive()).toBe(n1); // nothing erased

    // The assessment falls back to the stored values and says they are cached
    const { GET } = await import("@/app/api/sachet/assess/route");
    const b = await (await GET(req(`/api/sachet/assess?area=${KATHMANDU}`))).json();
    expect(b.inputs.find((i: { indicator: string }) => i.indicator === "pm25").status).toBe("cached");

    const { GET: sources } = await import("@/app/api/sachet/sources/route");
    const s = await (await sources(req("/api/sachet/sources"))).json();
    const aq = s.sources.find((x: { id: string }) => x.id === "open-meteo-air-quality");
    expect(aq.feed.state).toBe("degraded");
    expect(aq.feed.explanation).toContain("latest refresh failed");
  });

  it("keeps forecasts and model values distinct in stored evidence", async () => {
    const { GET } = await import("@/app/api/sachet/evidence/route");
    const f = await (await GET(req(`/api/sachet/evidence?area=${KATHMANDU}&kind=forecast`))).json();
    expect(f.evidence.length).toBeGreaterThan(0);
    expect(f.evidence.every((e: { kind: string; record: { kind: string }; category: string }) => e.kind === "forecast" && e.record.kind === "forecast" && e.category === "live")).toBe(true);
    const m = await (await GET(req(`/api/sachet/evidence?area=${KATHMANDU}&kind=modelled`))).json();
    expect(m.evidence.some((e: { indicator: string }) => e.indicator === "pm25")).toBe(true);
    expect((await GET(req("/api/sachet/evidence?source=DROP%20TABLE"))).status).toBe(400);
  });

  it("stored assessments are listable and fetchable by id", async () => {
    const { GET } = await import("@/app/api/sachet/assessments/route");
    const b = await (await GET(req(`/api/sachet/assessments?area=${KATHMANDU}&latest=true`))).json();
    expect(new Set(b.assessments.map((a: { hazardType: string }) => a.hazardType)).size).toBe(b.assessments.length);
    const one = await import("@/app/api/sachet/assessments/[id]/route");
    const r = await one.GET(req("/x"), { params: Promise.resolve({ id: b.assessments[0].id }) });
    expect(r.status).toBe(200);
  });
});
