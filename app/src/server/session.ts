import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import * as t from "@/server/db/schema";
import { serverEnv } from "./env";

/**
 * Demo sessions (ARCHITECTURE D7, decision 029). A signed-in person is one of the seeded, fictional demo
 * accounts. The cookie holds only the account id and times, signed with HMAC-SHA256 under SESSION_SECRET
 * (Node crypto, no package). The role, tier, scopes and `active` flag are read from the database on every
 * request, never from the cookie or the client, so revoking an account takes effect at once.
 *
 * NOT production authentication: there are no passwords and no identity provider (SECURITY_REVIEW.md §1).
 */

export const SESSION_COOKIE = "sachet_session";
export const SESSION_TTL_S = 8 * 60 * 60;

const g = globalThis as unknown as { __sachetDevSecret?: Buffer };

/**
 * The signing key. Fails closed in production: without SESSION_SECRET nobody can sign in. In development and
 * tests a random per-process key is used, so sessions end when the server restarts.
 */
export function sessionKey(): Buffer | null {
  const s = serverEnv().SESSION_SECRET;
  if (s) return Buffer.from(s, "utf8");
  if (process.env.NODE_ENV === "production") return null;
  if (!g.__sachetDevSecret) g.__sachetDevSecret = randomBytes(32);
  return g.__sachetDevSecret;
}

export interface SessionPayload {
  /** Demo account id */
  uid: string;
  /** Issued and expiry times, seconds since the epoch */
  iat: number;
  exp: number;
  /** Random, so two sign-ins never produce the same token */
  n: string;
}

const b64 = (b: Buffer) => b.toString("base64url");
const mac = (key: Buffer, data: string) => createHmac("sha256", key).update(data).digest();

export function signSession(p: Omit<SessionPayload, "n">, key = sessionKey()): string | null {
  if (!key) return null;
  const body = b64(Buffer.from(JSON.stringify({ ...p, n: b64(randomBytes(9)) })));
  return `${body}.${b64(mac(key, body))}`;
}

/** Returns the payload only when the signature matches (constant-time) and the session has not expired. */
export function verifySession(token: string | null | undefined, nowS = Math.floor(Date.now() / 1000), key = sessionKey()): SessionPayload | null {
  if (!key || !token || token.length > 512) return null;
  const [body, sig, extra] = token.split(".");
  if (!body || !sig || extra !== undefined) return null;
  const want = mac(key, body);
  const got = Buffer.from(sig, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SessionPayload;
    if (typeof p.uid !== "string" || typeof p.exp !== "number" || typeof p.iat !== "number") return null;
    if (p.exp <= nowS || p.iat > nowS + 60) return null;
    return p;
  } catch {
    return null;
  }
}

export function readCookie(req: Request, name: string): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

const secureFor = (req: Request) => new URL(req.url).protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";

/** HttpOnly, SameSite=Strict (also the CSRF defence, with the Origin check on writes), Secure over HTTPS. */
export function sessionCookie(token: string, req: Request): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_TTL_S}${secureFor(req) ? "; Secure" : ""}`;
}

export function clearSessionCookie(req: Request): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secureFor(req) ? "; Secure" : ""}`;
}

// ---------- access code ----------

export type AccessCodeMode = "required" | "not_configured_dev" | "disabled";

/**
 * DEMO_ACCESS_CODE gates every demo sign-in. Unset in production: sign-in is disabled (fail closed). Unset in
 * development: allowed, and the sign-in page says so.
 */
export function accessCodeMode(): AccessCodeMode {
  if (serverEnv().DEMO_ACCESS_CODE) return "required";
  return process.env.NODE_ENV === "production" ? "disabled" : "not_configured_dev";
}

/** Constant-time comparison: both sides are hashed to the same length first. */
export function accessCodeMatches(given: string | undefined): boolean {
  const code = serverEnv().DEMO_ACCESS_CODE;
  if (!code) return accessCodeMode() === "not_configured_dev";
  const k = randomBytes(16);
  const a = mac(k, given ?? "");
  const b = mac(k, code);
  return timingSafeEqual(a, b) && (given ?? "").length > 0;
}

// ---------- actor ----------

export interface Actor {
  id: string;
  displayName: string;
  role: (typeof t.ROLES)[number];
  /** Approvers only */
  tierMax: (typeof t.ALERT_TIERS)[number] | null;
  /** Area ids the account may act in. A scope on a province or the country covers the areas inside it */
  scopes: string[];
}

export async function loadActor(uid: string): Promise<Actor | null> {
  const db = await getDb();
  const [u] = await db.select().from(t.users).where(eq(t.users.id, uid)).limit(1);
  if (!u || !u.active || !u.isDemo) return null;
  const scopes = await db.select({ areaId: t.userAreaScopes.areaId }).from(t.userAreaScopes).where(eq(t.userAreaScopes.userId, uid));
  return {
    id: u.id,
    displayName: u.displayName,
    role: u.role as Actor["role"],
    tierMax: (u.approvalTierMax as Actor["tierMax"]) ?? null,
    scopes: scopes.map((s) => s.areaId),
  };
}

/** The signed-in actor for this request, or null (signed out, bad or expired cookie, or a revoked account). */
export async function getActor(req: Request): Promise<Actor | null> {
  const p = verifySession(readCookie(req, SESSION_COOKIE));
  if (!p) return null;
  if (!/^[0-9a-f-]{36}$/i.test(p.uid)) return null;
  return loadActor(p.uid);
}

// ---------- access-code guessing ----------

const FAIL_WINDOW_MS = 10 * 60_000;
const MAX_FAILURES = 5;
const failures = new Map<string, number[]>();

/**
 * After 5 wrong access codes from one address in 10 minutes, every sign-in from it is refused (even with the
 * right code) until the window passes. Successful sign-ins are not counted, so a presenter switching between
 * demo roles is not locked out. In-process, like the other rate limits.
 */
export function signInLocked(key: string, now = Date.now()): boolean {
  const recent = (failures.get(key) ?? []).filter((t) => now - t < FAIL_WINDOW_MS);
  if (recent.length) failures.set(key, recent);
  else failures.delete(key);
  return recent.length >= MAX_FAILURES;
}

export function recordSignInFailure(key: string, now = Date.now()): void {
  if (failures.size > 10_000) failures.clear();
  failures.set(key, [...(failures.get(key) ?? []), now]);
}
