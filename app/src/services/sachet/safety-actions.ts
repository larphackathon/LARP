import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { HAZARD_LABEL, NO_APPROVED_ACTION_TEXT } from "@/core/sachet";
import { getDb } from "@/server/db";
import * as t from "@/server/db/schema";
import { recordAudit, requirePermission, type ActionCtx } from "./audit";
import { iso } from "./records";

/**
 * The curated safety-action library (P5 §8, docs/sachet/ALERT_GOVERNANCE.md §7). Sachet ships it EMPTY: no
 * guidance source could be opened and checked while it was built (provider and agency hosts are blocked from
 * the build environment, and no curated content was supplied), and Sachet never writes its own instructions.
 * Every hazard therefore shows the gap. An administrator can add an action only with its source title, an https
 * source URL, the publishing authority, the language and a review date; each addition is audited.
 */

export interface SafetyActionView {
  id: string;
  hazardType: string;
  title: string | null;
  text: string;
  textNe: string | null;
  language: string;
  audience: string | null;
  context: string | null;
  authority: string | null;
  guidanceKind: "official" | "general_preparedness";
  source: { title: string; url: string };
  reviewedBy: string | null;
  reviewedAt: string | null;
  curationStatus: string;
  active: boolean;
  endorsementNote: string;
}

type Row = typeof t.safetyActions.$inferSelect;

function view(r: Row): SafetyActionView {
  const kind = r.guidanceKind as SafetyActionView["guidanceKind"];
  return {
    id: r.id,
    hazardType: r.hazardType,
    title: r.title,
    text: r.text,
    textNe: r.textNe,
    language: r.language,
    audience: r.audience,
    context: r.context,
    authority: r.authority,
    guidanceKind: kind,
    source: { title: r.sourceTitle, url: r.sourceUrl },
    reviewedBy: r.reviewedBy,
    reviewedAt: iso(r.reviewedAt),
    curationStatus: r.curationStatus,
    active: r.active,
    endorsementNote:
      kind === "official"
        ? `Wording from ${r.authority ?? "the named authority"}, quoted from the cited source. Sachet's use of it is not an endorsement by that authority.`
        : "General preparedness information from the cited source. Not an official instruction, and not endorsed by any authority.",
  };
}

export async function listSafetyActions(q: { hazard?: string; includeRetired?: boolean } = {}): Promise<SafetyActionView[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(t.safetyActions)
    .where(and(q.hazard ? eq(t.safetyActions.hazardType, q.hazard) : undefined, q.includeRetired ? undefined : and(eq(t.safetyActions.active, true), eq(t.safetyActions.curationStatus, "approved"))))
    .orderBy(asc(t.safetyActions.hazardType), asc(t.safetyActions.createdAt));
  return rows.map(view);
}

export async function safetyActionsByIds(ids: string[]): Promise<Row[]> {
  if (!ids.length) return [];
  const db = await getDb();
  return db.select().from(t.safetyActions).where(inArray(t.safetyActions.id, ids));
}

/** Hazards with no approved action: shown explicitly instead of improvising guidance. */
export function libraryGaps(actions: SafetyActionView[]): { hazardType: string; label: string; message: string }[] {
  const have = new Set(actions.filter((a) => a.active && a.curationStatus === "approved").map((a) => a.hazardType));
  return t.HAZARD_TYPES.filter((h) => !have.has(h)).map((h) => ({ hazardType: h, label: HAZARD_LABEL[h] ?? h, message: NO_APPROVED_ACTION_TEXT }));
}

export const SafetyActionInput = z
  .object({
    hazardType: z.enum(t.HAZARD_TYPES),
    title: z.string().trim().min(3).max(120),
    /** The source's own wording (quoted or closely paraphrased, as the curator states in `context`) */
    text: z.string().trim().min(10).max(600),
    textNe: z.string().trim().min(5).max(600).optional(),
    language: z.string().trim().regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/, "BCP 47 language tag, e.g. en or ne").default("en"),
    audience: z.string().trim().max(200).optional(),
    context: z.string().trim().max(400).optional(),
    authority: z.string().trim().min(2).max(200),
    guidanceKind: z.enum(t.GUIDANCE_KINDS),
    sourceTitle: z.string().trim().min(3).max(300),
    sourceUrl: z
      .string()
      .trim()
      .url()
      .max(500)
      .refine((u) => u.startsWith("https://"), "The source must be an https URL."),
    reviewedAt: z.string().datetime({ offset: true }),
  })
  .strict();
export type SafetyActionInput = z.infer<typeof SafetyActionInput>;

export async function addSafetyAction(input: SafetyActionInput, ctx: ActionCtx): Promise<SafetyActionView> {
  await requirePermission(ctx, "safety.manage", {}, "safety_action", null);
  const db = await getDb();
  const id = randomUUID();
  const [row] = await db.transaction(async (tx) => {
    const r = await tx
      .insert(t.safetyActions)
      .values({ id, ...input, textNe: input.textNe ?? null, reviewedBy: ctx.actor!.displayName, createdBy: ctx.actor!.id, curationStatus: "approved", active: true })
      .returning();
    await recordAudit(tx, ctx, { action: "safety_action.added", entity: "safety_action", entityId: id, detail: { hazardType: input.hazardType, guidanceKind: input.guidanceKind, sourceUrl: input.sourceUrl } });
    return r;
  });
  return view(row);
}
