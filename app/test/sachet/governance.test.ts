import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, resetDb } from "@/server/db";
import * as t from "@/server/db/schema";
import { CHITWAN, KATHMANDU, BAGMATI, userId } from "@/server/db/seed-data";
import { stableUuid } from "@/server/db/ids";
import { resetServerEnv } from "@/server/env";
import { ALERT_DEMO_NOTICE, DEMO_MODE_NOTICE } from "@/core/sachet";
import { SESSION_COOKIE } from "@/server/session";

vi.mock("next/server", () => ({ connection: async () => {} }));

/**
 * The governed workflow end to end, through the real route handlers and an in-memory PGlite (no network):
 * sign-in, report intake, verification, the alert state machine, tiers, scope, separation of duties,
 * geofencing, simulated delivery, expiry, all-clear, audit immutability and feed health.
 */

let ip = 0;
const nextIp = () => `10.77.${Math.floor(++ip / 250)}.${ip % 250}`;
const cookies = new Map<string, string>();

function req(path: string, init: { method?: string; body?: unknown; as?: string; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { "x-forwarded-for": nextIp(), ...(init.headers ?? {}) };
  if (init.as) headers.cookie = `${SESSION_COOKIE}=${cookies.get(init.as)}`;
  if (init.body !== undefined) headers["content-type"] = "application/json";
  return new Request(`http://localhost${path}`, { method: init.method ?? (init.body !== undefined ? "POST" : "GET"), headers, body: init.body !== undefined ? JSON.stringify(init.body) : undefined });
}
const ctx = <P extends Record<string, string>>(params: P) => ({ params: Promise.resolve(params) });

async function signIn(key: string) {
  const { POST } = await import("@/app/api/sachet/session/route");
  const res = await POST(req("/api/sachet/session", { body: { userId: userId(key) } }));
  expect(res.status).toBe(200);
  const set = res.headers.get("set-cookie")!;
  expect(set).toMatch(/HttpOnly/);
  expect(set).toMatch(/SameSite=Strict/);
  cookies.set(key, set.split(";")[0].split("=").slice(1).join("="));
}

const routes = {
  reports: () => import("@/app/api/sachet/reports/route"),
  report: () => import("@/app/api/sachet/reports/[id]/route"),
  verify: () => import("@/app/api/sachet/reports/[id]/verification/route"),
  alerts: () => import("@/app/api/sachet/alerts/route"),
  alert: () => import("@/app/api/sachet/alerts/[id]/route"),
  action: () => import("@/app/api/sachet/alerts/[id]/[action]/route"),
};

async function act(id: string, action: string, as: string | undefined, body: unknown = {}) {
  const { POST } = await routes.action();
  return POST(req(`/api/sachet/alerts/${id}/${action}`, { body, as }), ctx({ id, action }));
}
async function detail(id: string, as?: string) {
  const { GET } = await routes.alert();
  return GET(req(`/api/sachet/alerts/${id}`, { as }), ctx({ id }));
}

const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
/** A point near Bharatpur, inside Chitwan District. */
const CHITWAN_PT = { lat: 27.6766, lon: 84.4333 };

async function submitReport(over: Record<string, unknown> = {}, as?: string) {
  const { POST } = await routes.reports();
  return POST(
    req("/api/sachet/reports", {
      as,
      body: { category: "wildlife", title: `Elephant near a field ${Math.random().toString(36).slice(2, 7)}`, description: "An elephant was seen at the edge of rice fields after dusk.", ...CHITWAN_PT, precisionM: 300, ...over },
    }),
  );
}

async function verifiedIncident(): Promise<string> {
  const r = await submitReport();
  const { id } = await r.json();
  const { POST } = await routes.verify();
  const v = await POST(req(`/api/sachet/reports/${id}/verification`, { as: "verifier", body: { decision: "verified", reason: "Confirmed with a second demo source." } }), ctx({ id }));
  expect(v.status).toBe(201);
  return id;
}

/** A current, high-level assessment fixture (labelled DEMO), so tier rules can be exercised. */
async function assessmentFixture(level: string, validHours: number, hazard = "wildlife"): Promise<string> {
  const db = await getDb();
  const id = stableUuid(`test-assessment:${level}:${validHours}:${hazard}:${Math.random()}`);
  await db.insert(t.riskAssessments).values({
    id,
    areaId: CHITWAN,
    hazardType: hazard,
    level,
    ruleSet: "test-fixture",
    ruleVersion: "0",
    confidence: "low",
    confidenceReason: "Test fixture",
    explanation: "Test fixture, not a real assessment.",
    assessedAt: new Date(Date.now() - 3_600_000).toISOString(),
    validUntil: inHours(validHours),
    isDemo: true,
  });
  return id;
}

async function draft(over: Record<string, unknown> = {}, as = "author") {
  const { POST } = await routes.alerts();
  return POST(
    req("/api/sachet/alerts", {
      as,
      body: {
        hazardType: "wildlife",
        tier: "advisory",
        title: "DEMO wildlife advisory",
        message: "Wild elephant movement was verified near farmland in Chitwan this evening.",
        targets: [CHITWAN],
        expiresAt: inHours(12),
        ...over,
      },
    }),
  );
}

async function draftId(over: Record<string, unknown> = {}) {
  const res = await draft(over);
  expect(res.status).toBe(201);
  return (await res.json()).id as string;
}

async function approvedAlert(over: Record<string, unknown> = {}, approver = "approver") {
  const id = await draftId(over);
  const s = await act(id, "submit", "author");
  expect(s.status).toBe(200);
  const { contentHash } = await s.json();
  const a = await act(id, "approve", approver, { contentHash, reason: "Evidence checked." });
  expect(a.status).toBe(200);
  return id;
}

async function auditFor(id: string) {
  const db = await getDb();
  const r = await db.execute(sql`select action, outcome from audit_events where entity_id = ${id} order by at, created_at`);
  return (Array.isArray(r) ? r : (r as { rows: unknown[] }).rows) as { action: string; outcome: string }[];
}

let verified: string;

beforeAll(async () => {
  process.env.SACHET_PGLITE_DIR = "memory://";
  delete process.env.DATABASE_URL;
  delete process.env.DEMO_ACCESS_CODE;
  resetServerEnv();
  await resetDb();
  for (const k of ["reporter", "verifier", "author", "approver", "approver-senior", "operator", "admin"]) await signIn(k);
  verified = await verifiedIncident();
}, 120_000);
afterAll(async () => {
  await resetDb();
  delete process.env.SACHET_PGLITE_DIR;
});

// ---------------------------------------------------------------------------------------------------
describe("demo sign-in", () => {
  it("rejects a tampered cookie and an unknown account, and never trusts a client-supplied role", async () => {
    const { GET, POST } = await import("@/app/api/sachet/session/route");
    const me = await (await GET(req("/api/sachet/session", { as: "author" }))).json();
    expect(me.actor).toMatchObject({ role: "author" });
    const tampered = cookies.get("author")!.replace(/^./, (c) => (c === "a" ? "b" : "a"));
    const r = await GET(new Request("http://localhost/api/sachet/session", { headers: { cookie: `${SESSION_COOKIE}=${tampered}`, "x-forwarded-for": nextIp() } }));
    expect((await r.json()).actor).toBeNull();
    expect((await POST(req("/api/sachet/session", { body: { userId: stableUuid("nobody") } }))).status).toBe(401);
    // A role in the body is an unknown field: the strict schema refuses it
    expect((await POST(req("/api/sachet/session", { body: { userId: userId("reporter"), role: "admin" } }))).status).toBe(400);
  });

  it("requires the access code when one is configured (constant-time compare) and refuses cross-site sign-in", async () => {
    process.env.DEMO_ACCESS_CODE = "local-test-code-not-a-secret";
    resetServerEnv();
    try {
      const { POST } = await import("@/app/api/sachet/session/route");
      expect((await POST(req("/api/sachet/session", { body: { userId: userId("author") } }))).status).toBe(401);
      expect((await POST(req("/api/sachet/session", { body: { userId: userId("author"), accessCode: "wrong" } }))).status).toBe(401);
      expect((await POST(req("/api/sachet/session", { body: { userId: userId("author"), accessCode: "local-test-code-not-a-secret" } }))).status).toBe(200);
      const cross = await POST(req("/api/sachet/session", { body: { userId: userId("author"), accessCode: "local-test-code-not-a-secret" }, headers: { origin: "https://evil.example" } }));
      expect(cross.status).toBe(403);
      // Guessing: after 5 wrong codes from one address, even the right code is refused for 10 minutes
      const from = (accessCode: string) => POST(req("/api/sachet/session", { body: { userId: userId("author"), accessCode }, headers: { "x-forwarded-for": "10.250.0.9" } }));
      for (let i = 0; i < 5; i++) expect((await from(`guess-${i}`)).status).toBe(401);
      expect((await from("local-test-code-not-a-secret")).status).toBe(429);
    } finally {
      delete process.env.DEMO_ACCESS_CODE;
      resetServerEnv();
    }
  });
});

// ---------------------------------------------------------------------------------------------------
describe("report intake and verification", () => {
  it("stores a public report as unverified, hidden from public lists, with no contact details", async () => {
    const res = await submitReport();
    expect(res.status).toBe(201);
    const b = await res.json();
    expect(b).toMatchObject({ verificationStatus: "unverified", area: { id: CHITWAN } });
    const { GET } = await import("@/app/api/sachet/incidents/route");
    const pub = await (await GET(req("/api/sachet/incidents?limit=200"))).json();
    expect(pub.incidents.map((i: { id: string }) => i.id)).not.toContain(b.id);
  });

  it("cannot be submitted as verified, outside Nepal, with contact details, or twice", async () => {
    expect((await submitReport({ verificationStatus: "verified" })).status).toBe(400);
    expect((await submitReport({ category: "protest" })).status).toBe(400);
    expect((await submitReport({ lat: 27.0, lon: 89.5 })).status).toBe(400);
    expect((await submitReport({ lat: 26.3, lon: 85.0 })).status).toBe(422); // inside the accepted box, outside Nepal's districts (India)
    expect((await submitReport({ description: "Call me on +977 9800000000 about the elephant." })).status).toBe(422);
    const same = { title: "Water over the road near the bridge", category: "flood", description: "Water is flowing over the road near the bridge." };
    expect((await submitReport(same)).status).toBe(201);
    expect((await submitReport(same)).status).toBe(409);
  });

  it("is rate limited per address", async () => {
    const { POST } = await routes.reports();
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) {
      const r = new Request("http://localhost/api/sachet/reports", { method: "POST", headers: { "x-forwarded-for": "10.200.0.1", "content-type": "application/json" }, body: "{}" });
      statuses.push((await POST(r)).status);
    }
    expect(statuses).toContain(429);
  });

  it("lets only an in-scope verifier decide, never the reporter, and records reason and audit", async () => {
    const r = await submitReport({}, "reporter");
    const { id } = await r.json();
    const { POST } = await routes.verify();
    const decide = (as: string | undefined, body: unknown) => POST(req(`/api/sachet/reports/${id}/verification`, { as, body }), ctx({ id }));
    const good = { decision: "verified", reason: "Confirmed with a second demo source." };
    expect((await decide(undefined, good)).status).toBe(401);
    for (const role of ["reporter", "author", "approver", "operator", "admin"]) expect((await decide(role, good)).status).toBe(403);
    expect((await decide("verifier", { decision: "verified" })).status).toBe(400); // reason required
    expect((await decide("verifier", { decision: "maybe", reason: "Not a decision we know." })).status).toBe(400);
    expect((await decide("verifier", { decision: "under_review", reason: "Asked the reporter for a photo." })).status).toBe(201);
    expect((await decide("verifier", good)).status).toBe(201);
    expect((await decide("verifier", { decision: "rejected", reason: "Changing my mind later." })).status).toBe(409); // final
    const trail = await auditFor(id);
    expect(trail.map((a) => a.action)).toEqual(expect.arrayContaining(["report.submitted", "report.verification", "permission.denied"]));
    expect(trail.filter((a) => a.outcome === "denied").length).toBeGreaterThanOrEqual(5);
  });

  it("a verifier cannot verify a report they submitted themselves", async () => {
    const r = await submitReport({}, "verifier");
    const { id } = await r.json();
    const { POST } = await routes.verify();
    const res = await POST(req(`/api/sachet/reports/${id}/verification`, { as: "verifier", body: { decision: "verified", reason: "My own report, looks right." } }), ctx({ id }));
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("own_report");
  });

  it("refuses an out-of-scope verifier decision (Kathmandu is outside the Chitwan verifier's scope)", async () => {
    const r = await submitReport({ lat: 27.7172, lon: 85.324 });
    const { id, area } = await r.json();
    expect(area.id).toBe(KATHMANDU);
    const { POST } = await routes.verify();
    const res = await POST(req(`/api/sachet/reports/${id}/verification`, { as: "verifier", body: { decision: "verified", reason: "Outside my district." } }), ctx({ id }));
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("out_of_scope");
  });

  it("flags possible duplicates for review, links them without merging or deleting, and keeps the original text", async () => {
    const a = await (await submitReport({ title: "Elephant in the maize field", description: "Large elephant eating maize at the edge of the village." })).json();
    const b = await (await submitReport({ title: "Elephant eating maize", description: "An elephant was eating maize at the village edge.", lat: CHITWAN_PT.lat + 0.001 })).json();
    const { GET } = await routes.report();
    const d = await (await GET(req(`/api/sachet/reports/${b.id}`, { as: "verifier" }), ctx({ id: b.id }))).json();
    expect(d.duplicateCandidates.map((c: { id: string }) => c.id)).toContain(a.id);
    expect(d.claimNote).toMatch(/Submitted claim/);
    expect(d.submittedBy).toBe("public");
    const { POST } = await routes.verify();
    expect((await POST(req(`/api/sachet/reports/${b.id}/verification`, { as: "verifier", body: { decision: "duplicate", reason: "Same elephant, same evening." } }), ctx({ id: b.id }))).status).toBe(400);
    const res = await POST(req(`/api/sachet/reports/${b.id}/verification`, { as: "verifier", body: { decision: "duplicate", duplicateOf: a.id, reason: "Same elephant, same evening." } }), ctx({ id: b.id }));
    expect(res.status).toBe(201);
    const db = await getDb();
    const rows = await db.select().from(t.incidents).where(sql`id in (${a.id}, ${b.id})`);
    expect(rows).toHaveLength(2);
    const dup = rows.find((r) => r.id === b.id)!;
    expect(dup).toMatchObject({ verificationStatus: "duplicate", duplicateOf: a.id, description: "An elephant was eating maize at the village edge." });
  });

  it("the review queue is scoped: the reporter sees only their own reports, viewers and operators nothing", async () => {
    const { GET } = await routes.reports();
    expect((await GET(req("/api/sachet/reports"))).status).toBe(401);
    expect((await GET(req("/api/sachet/reports", { as: "operator" }))).status).toBe(403);
    const mine = await (await GET(req("/api/sachet/reports?status=verified", { as: "reporter" }))).json();
    const db = await getDb();
    const own = await db.select({ id: t.incidents.id, reporterId: t.incidents.reporterId }).from(t.incidents);
    const ownIds = new Set(own.filter((r) => r.reporterId === userId("reporter")).map((r) => r.id));
    expect(mine.reports.every((r: { id: string }) => ownIds.has(r.id))).toBe(true);
    const queue = await (await GET(req("/api/sachet/reports", { as: "verifier" }))).json();
    expect(queue.reports.every((r: { area: { id: string } }) => r.area.id === CHITWAN)).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------------
describe("alert drafting and the state machine", () => {
  it("only an in-scope author can draft; an unverified report can never support an alert", async () => {
    expect((await draft({ incidentIds: [verified] }, "")).status).toBe(401);
    for (const role of ["reporter", "verifier", "approver", "operator", "admin"]) expect((await draft({ incidentIds: [verified] }, role)).status).toBe(403);
    expect((await draft({ incidentIds: [verified], targets: [KATHMANDU] })).status).toBe(403); // out of scope
    const u = await (await submitReport()).json();
    const res = await draft({ incidentIds: [u.id] });
    expect(res.status).toBe(422);
    expect((await res.json()).error.code).toBe("unverified_evidence");
    // Creating a draft does not change the supporting incident
    const db = await getDb();
    const [row] = await db.select().from(t.incidents).where(sql`id = ${u.id}`);
    expect(row.verificationStatus).toBe("unverified");
  });

  it("a client cannot create an alert in an approved or active state", async () => {
    expect((await draft({ incidentIds: [verified], state: "active" })).status).toBe(400);
    expect((await draft({ incidentIds: [verified], isDemo: false })).status).toBe(400);
    const id = await draftId({ incidentIds: [verified] });
    const { PATCH } = await routes.alert();
    expect((await PATCH(req(`/api/sachet/alerts/${id}`, { method: "PATCH", as: "author", body: { state: "approved" } }), ctx({ id }))).status).toBe(400);
    expect((await act(id, "activate", "approver")).status).toBe(404);
  });

  it("runs every permitted transition: draft → pending → approved → active → cleared", async () => {
    const id = await draftId({ incidentIds: [verified] });
    const s = await act(id, "submit", "author");
    expect(s.status).toBe(200);
    const { contentHash } = await s.json();
    const a = await act(id, "approve", "approver", { contentHash, reason: "Checked evidence and target." });
    expect(a.status).toBe(200);
    const d = await act(id, "simulate-delivery", "approver", {});
    expect(d.status).toBe(200);
    const sim = await d.json();
    expect(sim).toMatchObject({ outcome: "completed", alertState: "active", notice: DEMO_MODE_NOTICE });
    expect(sim.deliveries[0].note).toMatch(/Simulated delivery completed for the demonstration audience/);
    expect(JSON.stringify(sim)).not.toMatch(/delivered to residents/i);
    const c = await act(id, "clear", "approver", { reason: "Demo all-clear: the elephant moved back into the forest." });
    expect(c.status).toBe(200);
    const det = await (await detail(id)).json();
    expect(det.alert).toMatchObject({ state: "cleared", clearedReason: expect.stringMatching(/all-clear/) });
    expect(det.notices.alert).toBe(ALERT_DEMO_NOTICE);
    expect((await auditFor(id)).map((x) => x.action)).toEqual(
      expect.arrayContaining(["alert.created", "alert.submitted", "alert.approved", "simulation.started", "alert.activated", "simulation.completed", "alert.cleared"]),
    );
  });

  it("supports withdraw (pending → draft), reject and cancel", async () => {
    const id = await draftId({ incidentIds: [verified] });
    await act(id, "submit", "author");
    expect((await act(id, "withdraw", "author")).status).toBe(200);
    expect((await act(id, "cancel", "author", { reason: "No longer needed." })).status).toBe(200);
    const id2 = await draftId({ incidentIds: [verified] });
    await act(id2, "submit", "author");
    expect((await act(id2, "reject", "approver", {})).status).toBe(400); // reason required
    expect((await act(id2, "reject", "approver", { reason: "Message is not clear enough." })).status).toBe(200);
    const id3 = await approvedAlert({ incidentIds: [verified] });
    expect((await act(id3, "cancel", "author", { reason: "Author cannot cancel an approved alert." })).status).toBe(403);
    expect((await act(id3, "cancel", "approver", { reason: "Cancelled before simulation." })).status).toBe(200);
  });

  it("rejects invalid transitions: draft → approved/active, pending → delivery, rejected/expired/cleared → active", async () => {
    const d1 = await draftId({ incidentIds: [verified] });
    expect((await act(d1, "approve", "approver", { contentHash: "0".repeat(64) })).status).toBe(409);
    expect((await act(d1, "simulate-delivery", "approver")).status).toBe(403); // not the approver of record
    expect((await act(d1, "clear", "approver", { reason: "Not active." })).status).toBe(409);
    await act(d1, "submit", "author");
    const pending = await act(d1, "simulate-delivery", "approver");
    expect([403, 409]).toContain(pending.status);
    await act(d1, "reject", "approver", { reason: "Rejected for the test." });
    expect((await act(d1, "submit", "author")).status).toBe(409);
    expect((await act(d1, "simulate-delivery", "approver")).status).toBe(403);
    const cleared = await approvedAlert({ incidentIds: [verified] });
    await act(cleared, "simulate-delivery", "approver");
    await act(cleared, "clear", "approver", { reason: "Cleared for the test." });
    expect((await act(cleared, "simulate-delivery", "approver")).status).toBe(409);
    expect((await act(cleared, "submit", "author")).status).toBe(409);
    const trail = await auditFor(d1);
    expect(trail.some((x) => x.outcome === "refused")).toBe(true);
  });

  it("locks content after submission and approval; a material change needs a new alert (supersede)", async () => {
    const id = await approvedAlert({ incidentIds: [verified] });
    const { PATCH } = await routes.alert();
    const edit = await PATCH(req(`/api/sachet/alerts/${id}`, { method: "PATCH", as: "author", body: { message: "A silently edited message after approval." } }), ctx({ id }));
    expect(edit.status).toBe(409);
    expect((await edit.json()).error.code).toBe("content_locked");
    // Even a direct database update is refused by the content-lock trigger
    const db = await getDb();
    await expect(db.update(t.alerts).set({ message: "Tampered directly in the database." }).where(sql`id = ${id}`)).rejects.toThrow();
    await expect(db.delete(t.alertTargets).where(sql`alert_id = ${id}`)).rejects.toThrow();
    // Replacement (escalation/de-escalation/correction) goes through the full process again
    await act(id, "simulate-delivery", "approver");
    const rep = await approvedAlert({ incidentIds: [verified], supersedesId: id, message: "Corrected demo advisory: elephant movement verified near farmland." });
    expect((await act(rep, "simulate-delivery", "approver")).status).toBe(200);
    const old = await (await detail(id)).json();
    expect(old.alert).toMatchObject({ state: "cleared", clearedReason: `Superseded by alert ${rep}` });
  });

  it("approval applies only to the reviewed content: a stale content hash is refused", async () => {
    const id = await draftId({ incidentIds: [verified] });
    const first = await (await act(id, "submit", "author")).json();
    await act(id, "withdraw", "author");
    const { PATCH } = await routes.alert();
    expect((await PATCH(req(`/api/sachet/alerts/${id}`, { method: "PATCH", as: "author", body: { title: "DEMO wildlife advisory, revised" } }), ctx({ id }))).status).toBe(200);
    const second = await (await act(id, "submit", "author")).json();
    expect(second.contentHash).not.toBe(first.contentHash);
    const stale = await act(id, "approve", "approver", { contentHash: first.contentHash });
    expect(stale.status).toBe(409);
    expect((await stale.json()).error.code).toBe("content_changed");
    expect((await act(id, "approve", "approver", { contentHash: second.contentHash })).status).toBe(200);
  });
});

// ---------------------------------------------------------------------------------------------------
describe("approval: role, tier, scope, separation of duties, evidence", () => {
  it("only approvers approve; authors cannot approve; the author of record can never approve their own alert", async () => {
    const id = await draftId({ incidentIds: [verified] });
    const { contentHash } = await (await act(id, "submit", "author")).json();
    expect((await act(id, "approve", undefined, { contentHash })).status).toBe(401);
    for (const role of ["reporter", "verifier", "author", "operator", "admin"]) expect((await act(id, "approve", role, { contentHash })).status).toBe(403);
    // Self-approval: make the approver the author of record of a draft, then try to approve it
    const db = await getDb();
    const selfId = stableUuid(`self-approval:${Math.random()}`);
    await db.insert(t.alerts).values({ id: selfId, hazardType: "wildlife", tier: "advisory", title: "Self approval test", message: "A test alert drafted by the approver account.", state: "draft", authorId: userId("approver"), expiresAt: inHours(6) });
    await db.insert(t.alertTargets).values({ alertId: selfId, areaId: CHITWAN });
    await db.update(t.alerts).set({ state: "pending_approval", contentHash: "0".repeat(64) }).where(sql`id = ${selfId}`);
    const self = await act(selfId, "approve", "approver", { contentHash: "0".repeat(64) });
    expect(self.status).toBe(403);
    expect((await self.json()).error.code).toBe("self_approval");
  });

  it("an approver limited to watch cannot approve a warning; the senior approver can", async () => {
    const hi = await assessmentFixture("high", 6);
    const id = await draftId({ tier: "warning", incidentIds: [verified], assessmentIds: [hi], expiresAt: inHours(12) });
    const s = await act(id, "submit", "author");
    expect(s.status).toBe(200);
    const { contentHash } = await s.json();
    const low = await act(id, "approve", "approver", { contentHash });
    expect(low.status).toBe(403);
    expect((await low.json()).error.code).toBe("tier_not_permitted");
    expect((await act(id, "reject", "approver", { reason: "Above my limit." })).status).toBe(403);
    expect((await act(id, "approve", "approver-senior", { contentHash })).status).toBe(200);
  });

  it("blocks a target outside the approver's scope", async () => {
    // The senior approver (Bagmati) may approve Chitwan; the Chitwan approver may not approve an alert that also targets Kathmandu.
    const db = await getDb();
    const id = stableUuid(`scope-test:${Math.random()}`);
    await db.insert(t.alerts).values({ id, hazardType: "wildlife", tier: "advisory", title: "Scope test", message: "A test alert targeting a district outside the approver's scope.", state: "draft", authorId: userId("author"), expiresAt: inHours(6) });
    await db.insert(t.alertTargets).values([{ alertId: id, areaId: CHITWAN }, { alertId: id, areaId: KATHMANDU }]);
    await db.update(t.alerts).set({ state: "pending_approval", contentHash: "0".repeat(64) }).where(sql`id = ${id}`);
    const r = await act(id, "approve", "approver", { contentHash: "0".repeat(64) });
    expect(r.status).toBe(403);
    expect((await r.json()).error.code).toBe("out_of_scope");
    expect(BAGMATI).toBeTruthy();
  });

  it("requires supporting evidence, and stale (expired) assessments block submission", async () => {
    expect((await act(await draftId({}), "submit", "author")).status).toBe(422);
    const stale = await assessmentFixture("high", -1);
    const r = await act(await draftId({ assessmentIds: [stale] }), "submit", "author");
    expect(r.status).toBe(422);
    const b = await r.json();
    expect(b.error.issues.map((i: { code: string }) => i.code)).toContain("stale_assessment");
    // An advisory supported by a current moderate assessment alone is acceptable
    const ok = await assessmentFixture("moderate", 6);
    expect((await act(await draftId({ assessmentIds: [ok] }), "submit", "author")).status).toBe(200);
  });

  it("re-checks freshness at approval: an assessment that expired after submission blocks approval", async () => {
    const a = await assessmentFixture("moderate", 6);
    const id = await draftId({ assessmentIds: [a] });
    const { contentHash } = await (await act(id, "submit", "author")).json();
    const db = await getDb();
    await db.update(t.riskAssessments).set({ validUntil: new Date(Date.now() - 60_000).toISOString() }).where(sql`id = ${a}`);
    const r = await act(id, "approve", "approver", { contentHash });
    expect(r.status).toBe(422);
    expect((await r.json()).error.issues.map((i: { code: string }) => i.code)).toContain("stale_assessment");
  });

  it("revoking an account during the workflow removes its permissions at the next request", async () => {
    const id = await draftId({ incidentIds: [verified] });
    const { contentHash } = await (await act(id, "submit", "author")).json();
    const db = await getDb();
    await db.update(t.users).set({ active: false }).where(sql`id = ${userId("approver")}`);
    try {
      expect((await act(id, "approve", "approver", { contentHash })).status).toBe(401);
    } finally {
      await db.update(t.users).set({ active: true }).where(sql`id = ${userId("approver")}`);
    }
    expect((await act(id, "approve", "approver", { contentHash })).status).toBe(200);
  });
});

// ---------------------------------------------------------------------------------------------------
describe("demo delivery, expiry and visibility", () => {
  it("records simulated failure accurately and keeps the alert approved for a retry", async () => {
    const id = await approvedAlert({ incidentIds: [verified] });
    const f = await act(id, "simulate-delivery", "approver", { simulateFailure: "adapter_failure" });
    expect(f.status).toBe(200);
    const fb = await f.json();
    expect(fb).toMatchObject({ outcome: "failed", alertState: "approved" });
    expect(fb.deliveries[0]).toMatchObject({ status: "simulated_failed", failureReason: expect.stringMatching(/Simulated adapter failure/) });
    const ok = await (await act(id, "simulate-delivery", "approver", {})).json();
    expect(ok.outcome).toBe("completed");
    const det = await (await detail(id, "approver")).json();
    expect(det.deliveries.map((d: { status: string }) => d.status).sort()).toEqual(["simulated_failed", "simulated_sent"]);
    expect(det.deliveries.every((d: { audienceLabel: string }) => /no recipients/.test(d.audienceLabel))).toBe(true);
    const db = await getDb();
    const rows = await db.select().from(t.demoDeliveries).where(sql`alert_id = ${id}`);
    expect(rows.every((r) => r.channel === "demo" && r.adapter === "demo")).toBe(true);
    await expect(db.update(t.demoDeliveries).set({ status: "simulated_sent" }).where(sql`alert_id = ${id}`)).rejects.toThrow();
  });

  it("only the approver of record can run the simulation, and an expired alert is refused", async () => {
    const id = await approvedAlert({ incidentIds: [verified] });
    expect((await act(id, "simulate-delivery", "approver-senior")).status).toBe(403);
    expect((await act(id, "simulate-delivery", "author")).status).toBe(403);
    // Expire it: the system moves approved → expired once expires_at passes (content trigger allows state changes only)
    const db = await getDb();
    await db.execute(sql`alter table alerts disable trigger alerts_content_lock`);
    await db.update(t.alerts).set({ expiresAt: new Date(Date.now() - 1000).toISOString() }).where(sql`id = ${id}`);
    await db.execute(sql`alter table alerts enable trigger alerts_content_lock`);
    const r = await act(id, "simulate-delivery", "approver");
    expect(r.status).toBe(409);
    expect((await r.json()).error.code).toBe("alert_expired");
    expect((await (await detail(id)).json()).alert.state).toBe("expired");
    expect((await auditFor(id)).map((x) => x.action)).toEqual(expect.arrayContaining(["alert.expired", "simulation.refused"]));
  });

  it("an active alert is not cleared or expired because a feed fails", async () => {
    const id = await approvedAlert({ incidentIds: [verified] });
    await act(id, "simulate-delivery", "approver");
    const db = await getDb();
    await db.insert(t.ingestionRuns).values({ id: stableUuid(`run:${Math.random()}`), sourceId: "open-meteo", startedAt: new Date().toISOString(), finishedAt: new Date().toISOString(), status: "failed", records: 0, errorSummary: "Simulated outage (test)" });
    const det = await (await detail(id)).json();
    expect(det.alert.state).toBe("active");
  });

  it("public viewers see active and historical alerts only; drafts are not disclosed", async () => {
    const id = await draftId({ incidentIds: [verified] });
    const { GET } = await routes.alerts();
    const pub = await (await GET(req("/api/sachet/alerts?limit=200"))).json();
    expect(pub.view).toBe("public");
    expect(pub.alerts.every((a: { state: string }) => ["active", "expired", "cleared"].includes(a.state))).toBe(true);
    expect((await detail(id)).status).toBe(404);
    expect((await detail(id, "verifier")).status).toBe(404);
    const internal = await (await GET(req("/api/sachet/alerts?limit=200", { as: "approver" }))).json();
    expect(internal.alerts.map((a: { id: string }) => a.id)).toContain(id);
    const det = await (await detail(id, "author")).json();
    expect(det.allowed).toMatchObject({ edit: true, submit: true, approve: false });
    expect(det.preview).toMatch(/^\[DEMO/);
    expect(det.preview).toContain(DEMO_MODE_NOTICE);
  });
});

describe("delivery fails closed in the service", () => {
  it("refuses a broken demo configuration and a real channel, records the refusal, and changes nothing", async () => {
    const { simulateDelivery } = await import("@/services/sachet/alerts/service");
    const { loadActor } = await import("@/server/session");
    const { newCtx } = await import("@/services/sachet/audit");
    const id = await approvedAlert({ incidentIds: [verified] });
    const actor = await loadActor(userId("approver"));
    await expect(simulateDelivery(id, { simulateFailure: "none" }, newCtx(actor), { config: { mode: "live" } })).rejects.toMatchObject({ status: 503, code: "invalid_demo_configuration" });
    await expect(simulateDelivery(id, { simulateFailure: "none" }, newCtx(actor), { channel: "sms" })).rejects.toMatchObject({ status: 403, code: "real_transport_refused" });
    const db = await getDb();
    expect(await db.select().from(t.demoDeliveries).where(sql`alert_id = ${id}`)).toHaveLength(0);
    expect((await (await detail(id, "approver")).json()).alert.state).toBe("approved");
    expect((await auditFor(id)).filter((x) => x.action === "simulation.refused" && x.outcome === "refused")).toHaveLength(2);
  });

  it("a full simulated delivery through the route makes no network request", async () => {
    const http = await import("node:http");
    const https = await import("node:https");
    const spies = [vi.spyOn(globalThis, "fetch"), vi.spyOn(http.default, "request"), vi.spyOn(https.default, "request")];
    try {
      const id = await approvedAlert({ incidentIds: [verified] });
      expect((await act(id, "simulate-delivery", "approver")).status).toBe(200);
      for (const s of spies) expect(s).not.toHaveBeenCalled();
    } finally {
      spies.forEach((s) => s.mockRestore());
    }
  });
});

// ---------------------------------------------------------------------------------------------------
describe("audit and monitoring", () => {
  it("audit rows cannot be updated, deleted or truncated, and there is no audit write route", async () => {
    const db = await getDb();
    await expect(db.update(t.auditEvents).set({ action: "tampered" })).rejects.toThrow();
    await expect(db.delete(t.auditEvents)).rejects.toThrow();
    await expect(db.execute(sql`truncate audit_events`)).rejects.toThrow();
    await expect(db.update(t.verificationRecords).set({ reason: "tampered" })).rejects.toThrow();
    const mod = (await import("@/app/api/sachet/audit/route")) as Record<string, unknown>;
    expect(Object.keys(mod).filter((k) => ["POST", "PUT", "PATCH", "DELETE"].includes(k))).toEqual([]);
    const { GET } = mod as { GET: (r: Request) => Promise<Response> };
    expect((await GET(req("/api/sachet/audit"))).status).toBe(401);
    expect((await GET(req("/api/sachet/audit", { as: "author" }))).status).toBe(403);
    const list = await (await GET(req("/api/sachet/audit?entity=alert", { as: "admin" }))).json();
    expect(list.count).toBeGreaterThan(0);
    expect(JSON.stringify(list)).not.toMatch(/sachet_session|SESSION_SECRET|x-forwarded-for/);
  });

  it("feed health is for operators and admins, shows stale and failed feeds, and states its limits", async () => {
    const { GET } = await import("@/app/api/sachet/system/health/route");
    expect((await GET(req("/api/sachet/system/health"))).status).toBe(401);
    expect((await GET(req("/api/sachet/system/health", { as: "approver" }))).status).toBe(403);
    const h = await (await GET(req("/api/sachet/system/health", { as: "operator" }))).json();
    expect(h.database.status).toBe("ok");
    expect(h.feeds.sources.find((s: { id: string }) => s.id === "nasa-firms").feed.state).toBe("unavailable");
    expect(h.feeds.sources.find((s: { id: string }) => s.id === "open-meteo").feed.state).toMatch(/unavailable|degraded/);
    expect(h.ingestion.lastFailureAt).not.toBeNull();
    expect(h.limits.join(" ")).toMatch(/does not mean a hazard has ended/);
  });
});
