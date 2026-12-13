import { describe, expect, it } from "vitest";
import { authorize, canViewReport, PERMISSIONS, ROLE_PERMISSIONS, type AreaRef, type Permission } from "@/server/authz";
import { signSession, verifySession, type Actor } from "@/server/session";
import { ROLES } from "@/server/db/schema";

/** The full role matrix of authorize(), allowed and denied, plus scope, tier and separation of duties. Pure: no database. */

const CHITWAN: AreaRef = { id: "chitwan", ancestors: ["bagmati", "nepal"] };
const KATHMANDU: AreaRef = { id: "kathmandu", ancestors: ["bagmati", "nepal"] };
const KASKI: AreaRef = { id: "kaski", ancestors: ["gandaki", "nepal"] };

const actor = (role: Actor["role"], over: Partial<Actor> = {}): Actor => ({
  id: `${role}-id`,
  displayName: role,
  role,
  tierMax: role === "approver" ? "watch" : null,
  scopes: ["chitwan"],
  ...over,
});

/** A context in which every role-specific condition is satisfied, so only the role decides. */
function fullCtx(perm: Permission, a: Actor) {
  return {
    areas: [CHITWAN],
    tier: "advisory",
    alert: { authorId: perm.startsWith("alert.approve") || perm === "alert.reject" ? "someone-else" : a.id, approverId: a.id },
    report: { reporterId: "someone-else" },
  };
}

describe("authorize(): role matrix", () => {
  for (const perm of PERMISSIONS) {
    for (const role of ROLES) {
      const expected = ROLE_PERMISSIONS[perm].includes(role);
      it(`${perm} × ${role} → ${expected ? "allowed" : "denied"}`, () => {
        const a = actor(role);
        const d = authorize(a, perm, fullCtx(perm, a));
        expect(d.allowed).toBe(expected);
        if (!d.allowed) expect(d.status).toBe(403);
      });
    }
  }

  it("unauthenticated: only report submission (public intake) is allowed; everything else is 401", () => {
    for (const perm of PERMISSIONS) {
      const d = authorize(null, perm, { areas: [CHITWAN], tier: "advisory", alert: { authorId: "x", approverId: "y" }, report: { reporterId: null } });
      if (perm === "report.submit") expect(d.allowed).toBe(true);
      else expect(d).toMatchObject({ allowed: false, status: 401 });
    }
  });

  it("an unknown permission is denied (fail closed)", () => {
    expect(authorize(actor("admin"), "alert.delete" as Permission).allowed).toBe(false);
  });

  it("nobody, including admins, can change audit history or demo mode: no such permission exists", () => {
    expect(PERMISSIONS.some((p) => /audit\.(write|update|delete)|demo|delivery\.real/.test(p))).toBe(false);
  });
});

describe("authorize(): geographic scope", () => {
  it("allows a district in scope, and districts inside a province scope", () => {
    expect(authorize(actor("author"), "alert.draft", { areas: [CHITWAN] }).allowed).toBe(true);
    const senior = actor("approver", { tierMax: "warning", scopes: ["bagmati"] });
    expect(authorize(senior, "alert.approve", { areas: [CHITWAN, KATHMANDU], tier: "warning", alert: { authorId: "a", approverId: null } }).allowed).toBe(true);
    expect(authorize(senior, "alert.approve", { areas: [KASKI], tier: "advisory", alert: { authorId: "a", approverId: null } })).toMatchObject({ allowed: false, code: "out_of_scope" });
  });

  it("denies when any target is out of scope (no expansion beyond authorisation)", () => {
    expect(authorize(actor("author"), "alert.draft", { areas: [CHITWAN, KATHMANDU] })).toMatchObject({ allowed: false, code: "out_of_scope" });
  });

  it("denies when no area can be established", () => {
    expect(authorize(actor("author"), "alert.draft", { areas: [] })).toMatchObject({ allowed: false, code: "no_area" });
    expect(authorize(actor("verifier"), "report.verify", { report: { reporterId: null } })).toMatchObject({ allowed: false, code: "no_area" });
  });
});

describe("authorize(): tiers and separation of duties", () => {
  const base = { areas: [CHITWAN], alert: { authorId: "author-id", approverId: "approver-id" } };
  it("an approver limited to watch can approve advisory and watch, not warning", () => {
    const a = actor("approver");
    expect(authorize(a, "alert.approve", { ...base, tier: "advisory" }).allowed).toBe(true);
    expect(authorize(a, "alert.approve", { ...base, tier: "watch" }).allowed).toBe(true);
    expect(authorize(a, "alert.approve", { ...base, tier: "warning" })).toMatchObject({ allowed: false, code: "tier_not_permitted" });
    expect(authorize(a, "alert.clear", { ...base, tier: "warning" })).toMatchObject({ allowed: false, code: "tier_not_permitted" });
    expect(authorize(a, "alert.approve", { ...base })).toMatchObject({ allowed: false, code: "tier_not_permitted" });
    expect(authorize(actor("approver", { tierMax: null }), "alert.approve", { ...base, tier: "advisory" })).toMatchObject({ allowed: false });
  });

  it("blocks self-approval and self-rejection", () => {
    const a = actor("approver");
    expect(authorize(a, "alert.approve", { areas: [CHITWAN], tier: "advisory", alert: { authorId: a.id, approverId: null } })).toMatchObject({ allowed: false, code: "self_approval" });
    expect(authorize(a, "alert.reject", { areas: [CHITWAN], tier: "advisory", alert: { authorId: a.id, approverId: null } })).toMatchObject({ allowed: false, code: "self_approval" });
  });

  it("only the alert's author edits or submits; only its approver simulates delivery", () => {
    const au = actor("author");
    expect(authorize(au, "alert.submit", { areas: [CHITWAN], alert: { authorId: "other", approverId: null } })).toMatchObject({ allowed: false, code: "not_author" });
    const ap = actor("approver");
    expect(authorize(ap, "alert.simulate", { areas: [CHITWAN], alert: { authorId: "x", approverId: "other" } })).toMatchObject({ allowed: false, code: "not_approver" });
  });

  it("a reporter role can never verify, and a verifier cannot verify their own report", () => {
    expect(authorize(actor("reporter"), "report.verify", { areas: [CHITWAN], report: { reporterId: "x" } })).toMatchObject({ allowed: false, code: "role_not_permitted" });
    const v = actor("verifier");
    expect(authorize(v, "report.verify", { areas: [CHITWAN], report: { reporterId: v.id } })).toMatchObject({ allowed: false, code: "own_report" });
  });

  it("an operator sees feed health but gains no approval permission", () => {
    const o = actor("operator", { tierMax: "warning", scopes: ["nepal"] });
    expect(authorize(o, "ops.health").allowed).toBe(true);
    expect(authorize(o, "alert.approve", { areas: [CHITWAN], tier: "advisory", alert: { authorId: "a", approverId: null } }).allowed).toBe(false);
  });
});

describe("report visibility for review", () => {
  it("reporters see their own; scoped roles their scope; admins all; operators and viewers none", () => {
    const r = { reporterId: "reporter-id", area: KATHMANDU };
    expect(canViewReport(actor("reporter"), r)).toBe(true);
    expect(canViewReport(actor("reporter", { id: "other" }), r)).toBe(false);
    expect(canViewReport(actor("verifier"), r)).toBe(false);
    expect(canViewReport(actor("verifier"), { reporterId: null, area: CHITWAN })).toBe(true);
    expect(canViewReport(actor("admin", { scopes: [] }), r)).toBe(true);
    expect(canViewReport(actor("operator"), r)).toBe(false);
    expect(canViewReport(actor("viewer"), r)).toBe(false);
    expect(canViewReport(null, r)).toBe(false);
  });
});

describe("session tokens", () => {
  const key = Buffer.from("x".repeat(40));
  const now = 1_800_000_000;
  it("round-trips a signed token and rejects tampering, expiry, a wrong key and junk", () => {
    const tok = signSession({ uid: "u1", iat: now, exp: now + 60 }, key)!;
    expect(verifySession(tok, now, key)?.uid).toBe("u1");
    const [body, sig] = tok.split(".");
    const forged = Buffer.from(JSON.stringify({ uid: "admin", iat: now, exp: now + 60, n: "x" })).toString("base64url");
    expect(verifySession(`${forged}.${sig}`, now, key)).toBeNull();
    expect(verifySession(`${body}.${sig}x`, now, key)).toBeNull();
    expect(verifySession(tok, now + 61, key)).toBeNull();
    expect(verifySession(tok, now, Buffer.from("y".repeat(40)))).toBeNull();
    expect(verifySession("a.b.c", now, key)).toBeNull();
    expect(verifySession("", now, key)).toBeNull();
    expect(verifySession(tok, now, null)).toBeNull();
  });
  it("cannot sign without a key (fail closed)", () => {
    expect(signSession({ uid: "u1", iat: now, exp: now + 60 }, null)).toBeNull();
  });
});
