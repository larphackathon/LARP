import "server-only";
import { desc, eq, sql } from "drizzle-orm";
import { databaseHealth, getDb, type DatabaseHealth } from "@/server/db";
import * as t from "@/server/db/schema";
import { requirePermission, type ActionCtx } from "./audit";
import { iso, listSources, type FeedState, type SourceView } from "./records";

/**
 * Operational heartbeat for operators and admins (P5 §9). It reports what Sachet knows about its own data
 * pipeline. It says nothing about hazards: a healthy feed is not "no hazard", a failed feed is not "hazard
 * ended", and a simulated delivery is not a person informed.
 */

export const MONITORING_LIMITS = [
  "A healthy application does not mean the surrounding environment is hazard-free.",
  "A failed or stale data feed does not mean a hazard has ended. Alerts are never cleared because a feed went quiet.",
  "A successful simulated notification does not mean a real person has been informed. No message ever leaves Sachet.",
  "Ingestion runs only on request (npm run ingest or the protected ingest route) until a schedule is added in Prompt 6, so freshness depends on that.",
];

export interface SystemHealth {
  generatedAt: string;
  application: { status: "ok"; demoMode: true };
  database: DatabaseHealth;
  feeds: { counts: Record<FeedState, number>; sources: SourceView[] };
  ingestion: { lastRunAt: string | null; lastSuccessAt: string | null; lastFailureAt: string | null; lastFailureSummary: string | null; runsStored: number };
  alerts: { byState: Record<string, number>; activePastExpiry: number };
  limits: string[];
}

export async function systemHealth(ctx: ActionCtx): Promise<SystemHealth> {
  await requirePermission(ctx, "ops.health", {}, "system", null);
  const db = await getDb();
  const database = await databaseHealth();
  const sources = await listSources();
  const counts: Record<FeedState, number> = { healthy: 0, degraded: 0, stale: 0, unavailable: 0, unknown: 0 };
  for (const s of sources) counts[s.feed.state]++;
  const [last] = await db.select().from(t.ingestionRuns).orderBy(desc(t.ingestionRuns.startedAt)).limit(1);
  const [lastOk] = await db.select().from(t.ingestionRuns).where(sql`${t.ingestionRuns.status} in ('ok', 'partial')`).orderBy(desc(t.ingestionRuns.startedAt)).limit(1);
  const [lastFail] = await db.select().from(t.ingestionRuns).where(eq(t.ingestionRuns.status, "failed")).orderBy(desc(t.ingestionRuns.startedAt)).limit(1);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(t.ingestionRuns);
  const byState = await db.select({ state: t.alerts.state, n: sql<number>`count(*)::int` }).from(t.alerts).groupBy(t.alerts.state);
  const [{ overdue }] = await db
    .select({ overdue: sql<number>`count(*)::int` })
    .from(t.alerts)
    .where(sql`${t.alerts.state} = 'active' and ${t.alerts.expiresAt} <= ${ctx.now.toISOString()}`);
  return {
    generatedAt: ctx.now.toISOString(),
    application: { status: "ok", demoMode: true },
    database,
    feeds: { counts, sources },
    ingestion: {
      lastRunAt: iso(last?.startedAt ?? null),
      lastSuccessAt: iso(lastOk?.finishedAt ?? null),
      lastFailureAt: iso(lastFail?.startedAt ?? null),
      lastFailureSummary: lastFail?.errorSummary ?? null,
      runsStored: n,
    },
    alerts: { byState: Object.fromEntries(byState.map((r) => [r.state, r.n])), activePastExpiry: overdue },
    limits: MONITORING_LIMITS,
  };
}
