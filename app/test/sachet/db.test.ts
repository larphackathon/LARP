import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { migrateDatabase, openDatabase, type DbHandle } from "@/server/db/connect";
import { isSeeded, seedDatabase } from "@/server/db/seed";
import * as t from "@/server/db/schema";
import { ProvenanceRecordSchema } from "@/core/provenance";
import { DEMO_RECORD_LABEL } from "@/core/sachet";
import { CHITWAN, EVIDENCE, buildAreas, userId } from "@/server/db/seed-data";
import { stableUuid } from "@/server/db/ids";

/** Database tests against a real in-memory Postgres (PGlite). No network. */
let h: DbHandle;
beforeAll(async () => {
  h = await openDatabase({ SACHET_PGLITE_DIR: "memory://" } as unknown as NodeJS.ProcessEnv);
  await migrateDatabase(h);
}, 60_000);
afterAll(async () => h?.close());

const rows = (r: unknown) => (Array.isArray(r) ? r : (r as { rows: unknown[] }).rows) as Record<string, unknown>[];

describe("migrations", () => {
  it("create all 16 Sachet tables and can be applied twice", async () => {
    await migrateDatabase(h);
    const r = rows(await h.db.execute(sql`select table_name from information_schema.tables where table_schema = 'public' order by 1`));
    expect(r.map((x) => x.table_name)).toEqual([
      "alert_actions", "alert_evidence", "alert_targets", "alerts", "areas", "audit_events", "data_sources", "demo_deliveries",
      "evidence_records", "incidents", "ingestion_runs", "risk_assessments", "safety_actions", "user_area_scopes", "users", "verification_records",
    ]);
  });
});

describe("seed", () => {
  it("loads Nepal's 7 provinces and 77 districts, all inside Nepal's bounding box", async () => {
    expect(await isSeeded(h.db)).toBe(false);
    const res = await seedDatabase(h.db);
    expect(res.inserted.areas).toBe(85);
    expect(await isSeeded(h.db)).toBe(true);
    const areas = buildAreas();
    expect(areas.filter((a) => a.level === "province")).toHaveLength(7);
    expect(areas.filter((a) => a.level === "district")).toHaveLength(77);
    for (const a of areas) {
      expect(a.minLon).toBeGreaterThan(79.9);
      expect(a.maxLon).toBeLessThan(88.3);
      expect(a.minLat).toBeGreaterThan(26.3);
      expect(a.maxLat).toBeLessThan(30.5);
    }
  });

  it("is insert-only and repeatable: a second run adds nothing and changes nothing", async () => {
    const before = rows(await h.db.execute(sql`select count(*)::int as n from incidents`))[0].n;
    const res = await seedDatabase(h.db);
    expect(Object.values(res.inserted).every((n) => n === 0)).toBe(true);
    expect(rows(await h.db.execute(sql`select count(*)::int as n from incidents`))[0].n).toBe(before);
  });

  it("labels every fictional row and stores no contact details", async () => {
    const incidents = await h.db.select().from(t.incidents);
    expect(incidents.length).toBeGreaterThanOrEqual(3);
    for (const i of incidents.filter((x) => x.isDemo)) {
      expect(i.description).toContain(DEMO_RECORD_LABEL);
      expect(i.title.startsWith("DEMO")).toBe(true);
    }
    // The uploaded wildlife compilation is real-source context: never demo, never verified, never located.
    const compiled = incidents.filter((x) => x.sourceId === "nepal-wildlife-compilation-2026");
    expect(compiled.length).toBe(77);
    for (const i of compiled) {
      expect(i.isDemo).toBe(false);
      expect(i.verificationStatus).toBe("unverified");
      expect(i.origin).toBe("historical_dataset");
      expect(i.lat).toBeNull();
    }
    const users = await h.db.select().from(t.users);
    expect(new Set(users.map((u) => u.role))).toEqual(new Set(t.ROLES));
    expect(users.every((u) => u.isDemo)).toBe(true);
    expect(Object.keys(users[0])).not.toEqual(expect.arrayContaining(["email"]));
    const statuses = incidents.map((i) => i.verificationStatus);
    expect(statuses).toContain("verified");
    expect(statuses).toContain("unverified");
  });

  it("stores evidence as valid provenance records with demo flags", async () => {
    for (const e of EVIDENCE) expect(ProvenanceRecordSchema.safeParse(e.record).success).toBe(true);
    const ev = await h.db.select().from(t.evidenceRecords);
    expect(new Set(ev.map((e) => e.kind))).toEqual(new Set(["observed", "forecast"]));
    expect(ev.every((e) => e.isDemo && e.sourceId === "sachet-demo" && !e.isOfficialWarning)).toBe(true);
  });

  it("keeps the verified demo incident linked to its verification record and the draft alert", async () => {
    const v = await h.db.select().from(t.verificationRecords);
    expect(v).toHaveLength(1);
    expect(v[0].verifierId).toBe(userId("verifier"));
    const [alert] = await h.db.select().from(t.alerts);
    expect(alert.state).toBe("draft");
    expect(alert.isDemo).toBe(true);
    const targets = await h.db.select().from(t.alertTargets);
    expect(targets.map((x) => x.areaId)).toEqual([CHITWAN]);
  });
});

describe("constraints", () => {
  const bad = (p: Promise<unknown>) => expect(p).rejects.toThrow();

  it("rejects values outside the closed lists", async () => {
    await bad(h.db.insert(t.users).values({ id: stableUuid("x1"), displayName: "x", role: "superuser" }));
    await bad(
      h.db.insert(t.incidents).values({ id: stableUuid("x2"), incidentType: "protest", title: "x", description: "x", origin: "demo", reportedAt: "2026-12-12T00:00:00Z", sourceId: "sachet-demo" }),
    );
    await bad(h.db.insert(t.alerts).values({ id: stableUuid("x3"), hazardType: "wildlife", tier: "emergency", title: "x", message: "x", authorId: userId("author"), expiresAt: "2026-12-14T00:00:00Z" }));
  });

  it("refuses an alert that is not a demo, and foreign keys that point nowhere", async () => {
    await bad(h.db.insert(t.alerts).values({ id: stableUuid("x4"), hazardType: "wildlife", tier: "advisory", title: "x", message: "x", authorId: userId("author"), expiresAt: "2026-12-14T00:00:00Z", isDemo: false }));
    await bad(h.db.insert(t.alertTargets).values({ alertId: stableUuid("alert:demo-draft-wildlife"), areaId: stableUuid("nowhere") }));
  });

  it("requires a risk assessment to name an area or a route", async () => {
    await bad(
      h.db.insert(t.riskAssessments).values({ id: stableUuid("x5"), hazardType: "rain", level: "low", ruleSet: "x", ruleVersion: "1", confidence: "low", confidenceReason: "x", explanation: "x", assessedAt: "2026-12-12T00:00:00Z", validUntil: "2026-12-12T06:00:00Z" }),
    );
  });
});
