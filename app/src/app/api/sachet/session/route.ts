import { z } from "zod";
import { asc, eq } from "drizzle-orm";
import { DEMO_AUTH_NOTICE, ROLE_LABEL } from "@/core/sachet";
import { apiError, clientIp, json } from "@/server/api";
import { getDb } from "@/server/db";
import * as t from "@/server/db/schema";
import { sachetAction, sachetRead } from "@/server/sachet-api";
import { accessCodeMatches, accessCodeMode, clearSessionCookie, loadActor, recordSignInFailure, sessionCookie, SESSION_TTL_S, signInLocked, signSession } from "@/server/session";
import { recordAudit } from "@/services/sachet/audit";
import { areaNames } from "@/services/sachet/areas";

/**
 * Demo sign-in (ARCHITECTURE D7). GET: who is signed in, the fictional demo accounts and whether an access
 * code is required. POST: sign in as a demo account. DELETE: sign out. Not production authentication.
 */

async function demoAccounts() {
  const db = await getDb();
  const users = await db.select().from(t.users).where(eq(t.users.active, true)).orderBy(asc(t.users.role), asc(t.users.displayName));
  const scopes = await db.select().from(t.userAreaScopes);
  const names = await areaNames();
  return users
    .filter((u) => u.isDemo && u.role !== "viewer")
    .map((u) => ({
      id: u.id,
      displayName: u.displayName,
      role: u.role,
      roleLabel: ROLE_LABEL[u.role] ?? u.role,
      tierMax: u.approvalTierMax,
      scopes: scopes.filter((s) => s.userId === u.id).map((s) => names.get(s.areaId) ?? "Unknown area"),
    }));
}

export const GET = sachetRead(z.object({}).strict(), async ({ ctx }) => {
  const names = await areaNames();
  return json({
    notice: DEMO_AUTH_NOTICE,
    accessCode: accessCodeMode(),
    actor: ctx.actor
      ? { id: ctx.actor.id, displayName: ctx.actor.displayName, role: ctx.actor.role, roleLabel: ROLE_LABEL[ctx.actor.role], tierMax: ctx.actor.tierMax, scopes: ctx.actor.scopes.map((s) => ({ id: s, name: names.get(s) ?? "Unknown area" })) }
      : null,
    accounts: await demoAccounts(),
  });
});

const SignIn = z.object({ userId: z.string().uuid(), accessCode: z.string().max(200).optional() }).strict();

export const POST = sachetAction(
  SignIn,
  async ({ body, ctx, req }) => {
    const mode = accessCodeMode();
    if (mode === "disabled") return apiError(503, "sign_in_disabled", "Demo sign-in is switched off: DEMO_ACCESS_CODE is not set on this server.");
    const db = await getDb();
    const ip = clientIp(req);
    if (signInLocked(ip)) return apiError(429, "too_many_failures", "Too many wrong access codes from this address. Wait 10 minutes and try again.");
    if (!accessCodeMatches(body.accessCode)) {
      recordSignInFailure(ip);
      await recordAudit(db, { ...ctx, actor: null }, { action: "session.sign_in_failed", entity: "session", outcome: "denied", detail: { reason: "access_code" } });
      return apiError(401, "invalid_access_code", "The demo access code is not correct.");
    }
    const actor = await loadActor(body.userId);
    if (!actor || actor.role === "viewer") return apiError(401, "unknown_account", "That demo account does not exist or is switched off.");
    const now = Math.floor(ctx.now.getTime() / 1000);
    const token = signSession({ uid: actor.id, iat: now, exp: now + SESSION_TTL_S });
    if (!token) return apiError(503, "sign_in_disabled", "Demo sign-in is switched off: SESSION_SECRET is not set on this server.");
    await recordAudit(db, { ...ctx, actor }, { action: "session.signed_in", entity: "session", entityId: actor.id });
    const res = json({ actor: { id: actor.id, displayName: actor.displayName, role: actor.role }, expiresInSeconds: SESSION_TTL_S });
    res.headers.append("Set-Cookie", sessionCookie(token, req));
    return res;
  },
);

export const DELETE = sachetAction(null, async ({ ctx, req }) => {
  if (ctx.actor) await recordAudit(await getDb(), ctx, { action: "session.signed_out", entity: "session", entityId: ctx.actor.id });
  const res = json({ signedOut: true });
  res.headers.append("Set-Cookie", clearSessionCookie(req));
  return res;
});
