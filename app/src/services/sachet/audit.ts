import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import type { Db } from "@/server/db/connect";
import * as t from "@/server/db/schema";
import { authorize, type AuthzContext, type Permission } from "@/server/authz";
import type { Actor } from "@/server/session";
import { iso } from "./records";

/**
 * Append-only audit trail (ARCHITECTURE §3). There is no update or delete function here, no route that
 * changes audit rows, and migration 0002 adds database triggers that reject UPDATE, DELETE and TRUNCATE.
 * Details never hold secrets, tokens, IP addresses or report text; actors are demo account ids.
 */

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Writer = Db | Tx;

/** Who is acting, and the request that groups their audit events. */
export interface ActionCtx {
  actor: Actor | null;
  requestId: string;
  now: Date;
}

export const newCtx = (actor: Actor | null, now = new Date()): ActionCtx => ({ actor, requestId: randomUUID(), now });

/** A refusal with an HTTP status, a stable code and a safe message. Routes turn it into the error envelope. */
export class GovernanceError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public issues?: unknown,
  ) {
    super(message);
  }
}

export interface AuditInput {
  action: string;
  entity: string;
  entityId?: string | null;
  outcome?: (typeof t.AUDIT_OUTCOMES)[number];
  detail?: Record<string, unknown>;
  before?: unknown;
  after?: unknown;
}

export const hashOf = (v: unknown) => (v === undefined ? null : createHash("sha256").update(JSON.stringify(v)).digest("hex"));

export async function recordAudit(w: Writer, ctx: ActionCtx, e: AuditInput): Promise<void> {
  await w.insert(t.auditEvents).values({
    id: randomUUID(),
    actorId: ctx.actor?.id ?? null,
    action: e.action,
    entity: e.entity,
    entityId: e.entityId ?? null,
    outcome: e.outcome ?? "ok",
    beforeHash: hashOf(e.before),
    afterHash: hashOf(e.after),
    detail: { ...(e.detail ?? {}), ...(ctx.actor ? { role: ctx.actor.role } : {}) },
    at: ctx.now.toISOString(),
    requestId: ctx.requestId,
  });
}

/**
 * authorize() plus an audit row for every denial. Throws GovernanceError on denial; returns nothing when
 * allowed. Use it for every protected operation so denials are never silent.
 */
export async function requirePermission(ctx: ActionCtx, perm: Permission, authz: AuthzContext, entity: string, entityId: string | null): Promise<void> {
  const d = authorize(ctx.actor, perm, authz);
  if (d.allowed) return;
  const db = await getDb();
  await recordAudit(db, ctx, { action: "permission.denied", entity, entityId, outcome: "denied", detail: { permission: perm, code: d.code } });
  throw new GovernanceError(d.status, d.code, d.reason);
}

export interface AuditView {
  id: string;
  at: string;
  action: string;
  outcome: string;
  entity: string;
  entityId: string | null;
  actor: string | null;
  actorRole: string | null;
  detail: Record<string, unknown>;
  requestId: string | null;
}

export async function listAudit(q: { entity?: string; entityId?: string; limit: number }): Promise<AuditView[]> {
  const db = await getDb();
  const rows = await db
    .select({ a: t.auditEvents, name: t.users.displayName })
    .from(t.auditEvents)
    .leftJoin(t.users, eq(t.users.id, t.auditEvents.actorId))
    .where(and(q.entity ? eq(t.auditEvents.entity, q.entity) : undefined, q.entityId ? eq(t.auditEvents.entityId, q.entityId) : undefined))
    .orderBy(desc(t.auditEvents.at), desc(t.auditEvents.createdAt))
    .limit(q.limit);
  return rows.map(({ a, name }) => {
    const detail = (a.detail ?? {}) as Record<string, unknown>;
    return {
      id: a.id,
      at: iso(a.at)!,
      action: a.action,
      outcome: a.outcome,
      entity: a.entity,
      entityId: a.entityId,
      actor: a.actorId ? (name ?? "Unknown account") : "System",
      actorRole: typeof detail.role === "string" ? detail.role : null,
      detail,
      requestId: a.requestId,
    };
  });
}
