/**
 * Loads the seed (seed-data.ts) into the database. Insert-only: every row has a fixed id and is
 * written with ON CONFLICT DO NOTHING, so running it again changes nothing and it never deletes,
 * updates or overwrites existing rows.
 */
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Db } from "./connect.ts";
import * as t from "./schema.ts";
import { stableUuid } from "./ids.ts";
import { WILDLIFE_RECORDS, WILDLIFE_SOURCE_ID } from "./seed-wildlife.ts";
import { ALERT, DATA_SOURCES, EVIDENCE, INCIDENTS, RISK_ASSESSMENT, ROLES_SEED, VERIFICATION, buildAreas, userId } from "./seed-data.ts";

export interface SeedResult {
  inserted: Record<string, number>;
}

export async function seedDatabase(db: Db): Promise<SeedResult> {
  const inserted: Record<string, number> = {};
  const count = (name: string, rows: unknown[]) => (inserted[name] = (inserted[name] ?? 0) + rows.length);

  // Areas parent-first, so the self-reference always resolves.
  const areas = buildAreas();
  for (const level of ["country", "province", "district"] as const) {
    const rows = areas.filter((a) => a.level === level);
    for (let i = 0; i < rows.length; i += 20) {
      count("areas", await db.insert(t.areas).values(rows.slice(i, i + 20)).onConflictDoNothing().returning({ id: t.areas.id }));
    }
  }

  count("data_sources", await db.insert(t.dataSources).values(DATA_SOURCES.map((s) => ({ ...s }))).onConflictDoNothing().returning({ id: t.dataSources.id }));

  count(
    "users",
    await db
      .insert(t.users)
      .values(ROLES_SEED.map((u) => ({ id: userId(u.key), displayName: u.displayName, role: u.role, approvalTierMax: u.tier, isDemo: true })))
      .onConflictDoNothing()
      .returning({ id: t.users.id }),
  );
  const scopes = ROLES_SEED.flatMap((u) => u.scopes.map((areaId) => ({ userId: userId(u.key), areaId })));
  if (scopes.length) count("user_area_scopes", await db.insert(t.userAreaScopes).values(scopes).onConflictDoNothing().returning({ id: t.userAreaScopes.userId }));

  count("evidence_records", await db.insert(t.evidenceRecords).values(EVIDENCE).onConflictDoNothing().returning({ id: t.evidenceRecords.id }));

  count(
    "incidents",
    await db
      .insert(t.incidents)
      .values(INCIDENTS.map(({ reporterKey, ...i }) => ({ ...i, sourceId: "sachet-demo", reporterId: reporterKey ? userId(reporterKey) : null, isDemo: true })))
      .onConflictDoNothing()
      .returning({ id: t.incidents.id }),
  );

  // District wildlife status from the uploaded compilation: unverified, district-level, no coordinates.
  count(
    "incidents_wildlife_compilation",
    await db
      .insert(t.incidents)
      .values(WILDLIFE_RECORDS.map((r) => ({ ...r, sourceId: WILDLIFE_SOURCE_ID, reporterId: null, isDemo: false })))
      .onConflictDoNothing()
      .returning({ id: t.incidents.id }),
  );

  const { verifierKey, ...verification } = VERIFICATION;
  count(
    "verification_records",
    await db
      .insert(t.verificationRecords)
      .values({ ...verification, verifierId: userId(verifierKey), evidenceRefs: [] })
      .onConflictDoNothing()
      .returning({ id: t.verificationRecords.id }),
  );

  count("risk_assessments", await db.insert(t.riskAssessments).values({ ...RISK_ASSESSMENT, isDemo: true }).onConflictDoNothing().returning({ id: t.riskAssessments.id }));

  const { authorKey, targets, evidenceIncidentId, ...alert } = ALERT;
  count("alerts", await db.insert(t.alerts).values({ ...alert, authorId: userId(authorKey), isDemo: true }).onConflictDoNothing().returning({ id: t.alerts.id }));
  count("alert_targets", await db.insert(t.alertTargets).values(targets.map((areaId) => ({ alertId: alert.id, areaId }))).onConflictDoNothing().returning({ id: t.alertTargets.alertId }));
  count(
    "alert_evidence",
    await db
      .insert(t.alertEvidence)
      .values({ id: stableUuid(`alert-evidence:${alert.id}:${evidenceIncidentId}`), alertId: alert.id, incidentId: evidenceIncidentId })
      .onConflictDoNothing()
      .returning({ id: t.alertEvidence.id }),
  );

  if (Object.values(inserted).some((n) => n > 0)) {
    await db.insert(t.auditEvents).values({
      id: randomUUID(),
      action: "seed.loaded",
      entity: "database",
      detail: { inserted },
    });
  }
  return { inserted };
}

/** True when the reference areas are present (used to decide whether a fresh PGlite needs seeding). */
export async function isSeeded(db: Db): Promise<boolean> {
  const r = await db.execute(sql`select count(*)::int as n from areas`);
  // postgres-js returns an array; PGlite returns { rows }
  const rows = (Array.isArray(r) ? r : (r as { rows: unknown[] }).rows) as { n: number }[];
  return (rows[0]?.n ?? 0) > 0;
}
