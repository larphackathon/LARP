import { TIER_ORDER } from "@/core/sachet";
import type { Actor } from "./session";

/**
 * The one authorisation policy (ARCHITECTURE §8, docs/sachet/ALERT_GOVERNANCE.md §2). Every protected
 * operation calls authorize() on the server; the UI only mirrors its answers to hide buttons. It is a pure
 * function of the server-side actor (loaded from the database, never from the client) and server-side facts
 * about the record, so it is easy to test exhaustively.
 *
 * It fails closed: an unknown permission, a missing area, a missing tier or a missing record fact is a denial.
 */

export const PERMISSIONS = [
  "report.submit",
  "report.review",
  "report.verify",
  "alert.view_internal",
  "alert.draft",
  "alert.edit",
  "alert.submit",
  "alert.withdraw",
  "alert.cancel_draft",
  "alert.approve",
  "alert.reject",
  "alert.cancel_approved",
  "alert.simulate",
  "alert.clear",
  "ops.health",
  "audit.read",
  "safety.manage",
] as const;
export type Permission = (typeof PERMISSIONS)[number];
type Role = Actor["role"];

/** Roles that may hold each permission at all. Scope, tier and separation of duties are checked after this. */
export const ROLE_PERMISSIONS: Record<Permission, readonly Role[]> = {
  // Anonymous members of the public may also submit (decision 040); signed-in roles follow the matrix.
  "report.submit": ["reporter", "verifier", "author"],
  "report.review": ["reporter", "verifier", "author", "approver", "admin"],
  "report.verify": ["verifier"],
  "alert.view_internal": ["author", "approver", "admin"],
  "alert.draft": ["author"],
  "alert.edit": ["author"],
  "alert.submit": ["author"],
  "alert.withdraw": ["author"],
  "alert.cancel_draft": ["author"],
  "alert.approve": ["approver"],
  "alert.reject": ["approver"],
  "alert.cancel_approved": ["approver"],
  "alert.simulate": ["approver"],
  "alert.clear": ["approver"],
  "ops.health": ["operator", "admin"],
  "audit.read": ["admin", "operator"],
  "safety.manage": ["admin"],
};

/** An area the action touches, with its ancestors (district → province → country), from the database. */
export interface AreaRef {
  id: string;
  ancestors: string[];
}

export interface AuthzContext {
  /** Every area the action touches: alert targets, or the report's area. Required for scoped permissions */
  areas?: AreaRef[];
  /** Alert tier, for tier-limited permissions */
  tier?: string;
  alert?: { authorId: string; approverId: string | null };
  report?: { reporterId: string | null };
}

export type Decision = { allowed: true } | { allowed: false; status: 401 | 403; code: string; reason: string };

const ALLOW: Decision = { allowed: true };
const deny = (status: 401 | 403, code: string, reason: string): Decision => ({ allowed: false, status, code, reason });

const SCOPED: ReadonlySet<Permission> = new Set([
  "report.verify",
  "alert.draft",
  "alert.edit",
  "alert.submit",
  "alert.withdraw",
  "alert.cancel_draft",
  "alert.approve",
  "alert.reject",
  "alert.cancel_approved",
  "alert.simulate",
  "alert.clear",
]);
const TIERED: ReadonlySet<Permission> = new Set(["alert.approve", "alert.reject", "alert.cancel_approved", "alert.clear"]);
const AUTHOR_ONLY: ReadonlySet<Permission> = new Set(["alert.edit", "alert.submit", "alert.withdraw", "alert.cancel_draft"]);

/** True when the actor's scopes cover the area itself or one of its ancestors. */
export function covers(actor: Pick<Actor, "scopes">, area: AreaRef): boolean {
  return actor.scopes.includes(area.id) || area.ancestors.some((a) => actor.scopes.includes(a));
}

export function tierWithin(tier: string | undefined, max: string | null): boolean {
  if (!tier || !max) return false;
  const i = TIER_ORDER.indexOf(tier as (typeof TIER_ORDER)[number]);
  const m = TIER_ORDER.indexOf(max as (typeof TIER_ORDER)[number]);
  return i >= 0 && m >= 0 && i <= m;
}

export function authorize(actor: Actor | null, perm: Permission, ctx: AuthzContext = {}): Decision {
  const roles = ROLE_PERMISSIONS[perm];
  if (!roles) return deny(403, "unknown_permission", "This action is not defined.");

  if (!actor) {
    if (perm === "report.submit") return ALLOW; // public intake, always stored unverified
    return deny(401, "unauthenticated", "Sign in with a demo account to do this.");
  }
  if (!roles.includes(actor.role)) return deny(403, "role_not_permitted", `The ${actor.role} role cannot do this.`);

  if (SCOPED.has(perm)) {
    const areas = ctx.areas ?? [];
    if (!areas.length) return deny(403, "no_area", "No geographic area could be established for this action, so it is refused.");
    const outside = areas.filter((a) => !covers(actor, a));
    if (outside.length) return deny(403, "out_of_scope", "At least one area is outside your assigned geographic scope.");
  }

  if (TIERED.has(perm) && !tierWithin(ctx.tier, actor.tierMax)) {
    return deny(403, "tier_not_permitted", `Your approval limit (${actor.tierMax ?? "none"}) does not cover the ${ctx.tier ?? "unknown"} tier.`);
  }

  if (perm === "report.verify") {
    if (!ctx.report) return deny(403, "no_record", "The report could not be established.");
    if (ctx.report.reporterId === actor.id) return deny(403, "own_report", "You cannot verify a report you submitted.");
  }
  if (AUTHOR_ONLY.has(perm)) {
    if (!ctx.alert) return deny(403, "no_record", "The alert could not be established.");
    if (ctx.alert.authorId !== actor.id) return deny(403, "not_author", "Only the alert's author can do this.");
  }
  if (perm === "alert.approve" || perm === "alert.reject") {
    if (!ctx.alert) return deny(403, "no_record", "The alert could not be established.");
    if (ctx.alert.authorId === actor.id) return deny(403, "self_approval", "You cannot approve or reject an alert you wrote.");
  }
  if (perm === "alert.simulate") {
    if (!ctx.alert) return deny(403, "no_record", "The alert could not be established.");
    if (ctx.alert.approverId !== actor.id) return deny(403, "not_approver", "Only the approver of this alert can run its simulated delivery.");
  }
  return ALLOW;
}

/** Report viewing for the review queue: reporters see their own, scoped roles their scope, admins everything. */
export function canViewReport(actor: Actor | null, report: { reporterId: string | null; area: AreaRef | null }): boolean {
  if (!actor || !ROLE_PERMISSIONS["report.review"].includes(actor.role)) return false;
  if (actor.role === "admin") return true;
  if (actor.role === "reporter") return report.reporterId === actor.id;
  return report.area !== null && covers(actor, report.area);
}
