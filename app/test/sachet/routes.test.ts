import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { resetDb } from "@/server/db";
import { CHITWAN } from "@/server/db/seed-data";
import { stableUuid } from "@/server/db/ids";
import { ALERT_DEMO_NOTICE, DEMO_RECORD_LABEL } from "@/core/sachet";

vi.mock("next/server", () => ({ connection: async () => {} }));

/** /api/sachet/* route handlers against an in-memory PGlite, migrated and seeded on first use. */
let ip = 0;
const req = (path: string) => new Request(`http://localhost${path}`, { headers: { "x-forwarded-for": `10.9.0.${++ip % 250}` } });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

beforeAll(async () => {
  process.env.SACHET_PGLITE_DIR = "memory://";
  delete process.env.DATABASE_URL;
  await resetDb();
});
afterAll(async () => {
  await resetDb();
  delete process.env.SACHET_PGLITE_DIR;
});

describe("/api/sachet/summary", () => {
  it("returns coverage, counts and labelled demo data", async () => {
    const { GET } = await import("@/app/api/sachet/summary/route");
    const res = await GET(req("/api/sachet/summary"));
    expect(res.status).toBe(200);
    const b = await res.json();
    expect(b.coverage).toMatchObject({ country: "Nepal", provinces: 7, districts: 77, example: { id: CHITWAN, name: "Chitwan District" } });
    expect(b.incidents.verified).toBeGreaterThanOrEqual(1);
    expect(b.incidents.unverifiedDemo).toBe(1);
    expect(b.demo.label).toBe(DEMO_RECORD_LABEL);
    // Prompt 5: the public summary counts drafts but lists only active and historical demo alerts
    expect(b.alerts.byState.draft).toBe(1);
    expect(b.alerts.latest.every((a: { state: string; notice: string }) => ["active", "expired", "cleared"].includes(a.state) && a.notice === ALERT_DEMO_NOTICE)).toBe(true);
    expect(b.evidence.every((e: { stale: boolean; isDemo: boolean }) => e.isDemo)).toBe(true);
  }, 60_000);

  it("rejects unknown parameters", async () => {
    const { GET } = await import("@/app/api/sachet/summary/route");
    expect((await GET(req("/api/sachet/summary?x=1"))).status).toBe(400);
  });
});

describe("/api/sachet/areas", () => {
  it("lists districts, filters by name and returns GeoJSON", async () => {
    const { GET } = await import("@/app/api/sachet/areas/route");
    const all = await (await GET(req("/api/sachet/areas?level=district"))).json();
    expect(all.count).toBe(77);
    expect(all.areas[0]).not.toHaveProperty("geometry");
    const q = await (await GET(req("/api/sachet/areas?q=chitw"))).json();
    expect(q.areas.map((a: { name: string }) => a.name)).toEqual(["Chitwan District"]);
    const geo = await (await GET(req("/api/sachet/areas?level=province&format=geojson"))).json();
    expect(geo.type).toBe("FeatureCollection");
    expect(geo.features).toHaveLength(7);
    expect(geo.features[0].geometry.type).toBe("MultiPolygon");
  });

  it("lets the CDN cache boundary GeoJSON (reference data), but not the plain list", async () => {
    const { GET } = await import("@/app/api/sachet/areas/route");
    const geo = await GET(req("/api/sachet/areas?level=district&format=geojson"));
    expect(geo.headers.get("cache-control")).toContain("s-maxage=86400");
    const list = await GET(req("/api/sachet/areas?level=district"));
    expect(list.headers.get("cache-control")).not.toContain("s-maxage");
  });

  it("returns 400 for a bad level or parent", async () => {
    const { GET } = await import("@/app/api/sachet/areas/route");
    expect((await GET(req("/api/sachet/areas?level=ward2"))).status).toBe(400);
    expect((await GET(req("/api/sachet/areas?parent=chitwan"))).status).toBe(400);
  });

  it("returns one area with its parent, and 404 or 400 otherwise", async () => {
    const { GET } = await import("@/app/api/sachet/areas/[id]/route");
    const res = await GET(req(`/api/sachet/areas/${CHITWAN}`), ctx(CHITWAN));
    const b = await res.json();
    expect(b.parent.name).toBe("Bagmati Province");
    expect(b.geometry.type).toMatch(/Polygon/);
    expect((await GET(req("/api/sachet/areas/x"), ctx(stableUuid("missing")))).status).toBe(404);
    expect((await GET(req("/api/sachet/areas/x"), ctx("not-a-uuid"))).status).toBe(400);
  });
});

describe("/api/sachet/incidents", () => {
  it("rounds locations, hides reporter identity and labels demo rows", async () => {
    const { GET } = await import("@/app/api/sachet/incidents/route");
    const b = await (await GET(req("/api/sachet/incidents?limit=100"))).json();
    expect(b.count).toBe(b.incidents.length);
    const demo = b.incidents.filter((i: { demoLabel: string | null }) => i.demoLabel);
    expect(demo.length).toBe(3);
    for (const i of b.incidents) {
      expect(i).not.toHaveProperty("reporterId");
      if (i.location) expect(Math.round(i.location.lat * 1000)).toBe(i.location.lat * 1000);
    }
    const verified = b.incidents.find((i: { verificationStatus: string; verification: unknown }) => i.verificationStatus === "verified" && i.verification);
    expect(verified.verification.verifier).toContain("Demo Verifier");
  });

  it("filters by status and type, and rejects categories outside the closed list", async () => {
    const { GET } = await import("@/app/api/sachet/incidents/route");
    const u = await (await GET(req("/api/sachet/incidents?status=unverified&limit=100"))).json();
    expect(u.incidents.filter((i: { type: string }) => i.type !== "wildlife").map((i: { type: string }) => i.type)).toEqual(["flood"]);
    expect((await GET(req("/api/sachet/incidents?type=protest"))).status).toBe(400);
    expect((await GET(req("/api/sachet/incidents?limit=0"))).status).toBe(400);
  });

  it("returns 404 for an unknown incident", async () => {
    const { GET } = await import("@/app/api/sachet/incidents/[id]/route");
    expect((await GET(req("/x"), ctx(stableUuid("none")))).status).toBe(404);
    expect((await GET(req("/x"), ctx(stableUuid("incident:demo-verified-wildlife")))).status).toBe(200);
  });
});

describe("/api/sachet/alerts, sources, evidence, assessments", () => {
  it("alerts carry the demo notice on the list and on each item", async () => {
    const { GET } = await import("@/app/api/sachet/alerts/route");
    const b = await (await GET(req("/api/sachet/alerts"))).json();
    expect(b.notice).toBe(ALERT_DEMO_NOTICE);
    // Prompt 5: drafts are internal; the public list holds active and historical alerts only
    expect(b.view).toBe("public");
    expect(b.alerts.some((a: { state: string }) => a.state === "draft")).toBe(false);
    const { listAlerts } = await import("@/services/sachet/records");
    expect((await listAlerts({ limit: 5 }))[0]).toMatchObject({ state: "draft", isDemo: true, notice: ALERT_DEMO_NOTICE, targets: [{ id: CHITWAN }] });
    expect((await GET(req("/api/sachet/alerts?state=sent"))).status).toBe(400);
    const one = await import("@/app/api/sachet/alerts/[id]/route");
    expect((await one.GET(req("/x"), ctx(stableUuid("none")))).status).toBe(404);
  });

  it("sources report placeholders as unavailable and never as healthy", async () => {
    const { GET } = await import("@/app/api/sachet/sources/route");
    const b = await (await GET(req("/api/sachet/sources"))).json();
    const firms = b.sources.find((s: { id: string }) => s.id === "nasa-firms");
    expect(firms.feed.state).toBe("unavailable");
    const om = b.sources.find((s: { id: string }) => s.id === "open-meteo");
    expect(om.feed.state).toBe("unknown");
  });

  it("evidence carries a freshness flag and is filterable by kind", async () => {
    const { GET } = await import("@/app/api/sachet/evidence/route");
    const b = await (await GET(req("/api/sachet/evidence?kind=forecast"))).json();
    expect(b.count).toBe(1);
    expect(b.evidence[0]).toMatchObject({ kind: "forecast", isDemo: true, unit: "mm" });
    expect(typeof b.evidence[0].stale).toBe("boolean");
    expect((await GET(req("/api/sachet/evidence?kind=guess"))).status).toBe(400);
  });

  it("assessments carry the estimate notice", async () => {
    const { GET } = await import("@/app/api/sachet/assessments/route");
    const b = await (await GET(req(`/api/sachet/assessments?area=${CHITWAN}`))).json();
    expect(b.notice).toMatch(/not an official warning/);
    expect(b.assessments[0]).toMatchObject({ level: "low", isDemo: true, ruleSet: "demo-example" });
  });
});

describe("/api/health", () => {
  it("includes a database check", async () => {
    const { GET } = await import("@/app/api/health/route");
    const b = await (await GET(req("/api/health"))).json();
    expect(b.database).toMatchObject({ status: "ok", driver: "pglite" });
    expect(JSON.stringify(b.database)).not.toMatch(/postgres:\/\//);
  });
});
