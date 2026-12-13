import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/server/db";
import * as t from "@/server/db/schema";
import { FIELD_ORDER, FIELD_TEXT, FIELD_TITLE, OUTDOOR_RELEVANCE } from "@/core/sachet-map";
import { ESTIMATE_NOTICE, RISK_LEVEL_META, type RiskLevel } from "@/core/sachet";
import { assessPlace, type PlaceAssessment } from "./assess";
import type { HazardAssessment } from "./risk/engine";

/**
 * Field Safety (Prompt 4 §7, docs/sachet/FIELD_SAFETY.md). Turns a place assessment into short, plain cards
 * for farmers and outdoor workers. Hazard information and precautions are kept apart: precautions come only
 * from the reviewed `safety_actions` library (with its source), and a missing entry is shown as a gap.
 * The cards describe an area or a chosen point; they never say a person is in danger or that a field is safe.
 */

export interface SafetyActionView {
  id: string;
  hazard: string;
  text: string;
  sourceTitle: string;
  sourceUrl: string;
  /** true when the source is a Government of Nepal site (*.gov.np); otherwise general preparedness advice */
  official: boolean;
  reviewedAt: string | null;
}

export interface FieldCard {
  hazard: string;
  title: string;
  level: RiskLevel;
  status: string;
  meaning: string;
  whatWeKnow: string;
  where: string;
  when: { label: string; iso: string } | null;
  evidenceType: string;
  why: { text: string; source: { title: string; url: string } | null };
  uncertainty: string[];
  validUntil: string;
  expired: boolean;
  isDemo: boolean;
  guidance: SafetyActionView[];
  guidanceGap: string | null;
}

export interface FieldView {
  place: { areaId: string; areaName: string; pointKind: "area" | "point"; description: string; approximate: boolean };
  assessedAt: string;
  summary: string;
  cards: FieldCard[];
  notCovered: { hazard: string; title: string; reason: string }[];
  limitations: string[];
  notice: string;
  hasDemo: boolean;
}

const isOfficial = (url: string) => {
  try {
    return /(^|\.)gov\.np$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
};

export async function listSafetyActions(hazards: string[]): Promise<SafetyActionView[]> {
  if (!hazards.length) return [];
  const db = await getDb();
  const rows = await db
    .select()
    .from(t.safetyActions)
    .where(and(eq(t.safetyActions.active, true), inArray(t.safetyActions.hazardType, hazards)));
  return rows.map((r) => ({
    id: r.id,
    hazard: r.hazardType,
    text: r.text,
    sourceTitle: r.sourceTitle,
    sourceUrl: r.sourceUrl,
    official: isOfficial(r.sourceUrl),
    reviewedAt: r.reviewedAt ? new Date(r.reviewedAt).toISOString() : null,
  }));
}

function evidenceType(a: HazardAssessment): string {
  const kinds = new Set(a.factors.map((f) => f.kind).filter(Boolean));
  if (a.hazard === "wildlife") {
    if (!a.factors.length) return "No records in Sachet's sources nearby";
    return a.isDemo ? "Includes DEMO records, not real incidents" : "Verified or documented records (past events, not live sightings)";
  }
  if (!kinds.size) return "No input available";
  if (kinds.has("observed")) return "Includes measurements";
  if (kinds.has("forecast")) return "Model forecast, not a measurement";
  return "Model estimate, not a measurement";
}

/** Pure: builds the field view from an assessment and the guidance library. Unit-tested. */
export function buildFieldView(pa: PlaceAssessment, actions: SafetyActionView[], now = Date.now()): FieldView {
  const { place } = pa;
  const where =
    place.pointKind === "point"
      ? `Near the point you chose in ${place.areaName} (approximate: model data covers a grid cell several kilometres wide).`
      : `${place.areaName}, estimated from one representative point in the district. Conditions differ across a district.`;
  const by = new Map(pa.assessments.map((a) => [a.hazard, a]));
  const cards: FieldCard[] = [];
  const notCovered: FieldView["notCovered"] = [];
  for (const h of FIELD_ORDER) {
    const a = by.get(h);
    if (!a) continue;
    // Fire has no input in this build: listed as not covered instead of a card full of nothing
    if (h === "fire" && !a.factors.length) {
      notCovered.push({ hazard: h, title: FIELD_TITLE[h], reason: a.reason });
      continue;
    }
    const mine = actions.filter((x) => x.hazard === h);
    const first = a.factors.find((f) => f.time);
    cards.push({
      hazard: h,
      title: FIELD_TITLE[h],
      level: a.level,
      status: a.level === "insufficient_data" ? "Not enough data to give a level" : RISK_LEVEL_META[a.level].label,
      meaning: RISK_LEVEL_META[a.level].meaning,
      whatWeKnow: a.reason,
      where,
      when: first?.time ? { label: a.hazard === "wildlife" ? "Most recent record" : first.kind === "forecast" ? "Forecast for" : "Valid", iso: first.time } : { label: "Checked", iso: a.assessedAt },
      evidenceType: evidenceType(a),
      why: { text: OUTDOOR_RELEVANCE[h]?.text ?? "", source: OUTDOOR_RELEVANCE[h]?.source ?? null },
      uncertainty: [`Confidence ${a.confidenceReason}`, ...a.missing.map((m) => `Missing: ${m}`), ...a.limitations],
      validUntil: a.validUntil,
      expired: Date.parse(a.validUntil) < now,
      isDemo: a.isDemo,
      guidance: mine,
      guidanceGap: mine.length ? null : FIELD_TEXT.guidanceGap,
    });
  }
  notCovered.push({ hazard: "heat", title: "Heat", reason: "Sachet has no heat rule yet, so heat is not assessed here." });
  const leveled = cards.filter((c) => c.level !== "insufficient_data");
  const summary = leveled.length
    ? `${leveled.length} of ${cards.length} hazards have a level for this ${place.pointKind === "point" ? "point" : "district"}. ${pa.summary.text}`
    : "No hazard could be given a level with the data available. That is not the same as low concern.";
  return {
    place: { areaId: place.areaId, areaName: place.areaName, pointKind: place.pointKind, description: where, approximate: true },
    assessedAt: pa.assessments[0]?.assessedAt ?? new Date(now).toISOString(),
    summary,
    cards,
    notCovered,
    limitations: [FIELD_TEXT.scope, FIELD_TEXT.notPersonal, FIELD_TEXT.wildlife, "Sachet cannot guarantee that a field or work site is safe.", FIELD_TEXT.authorities],
    notice: ESTIMATE_NOTICE,
    hasDemo: cards.some((c) => c.isDemo),
  };
}

/**
 * Field check for a district or a point. A point is never stored (store: false): it may be the person's own
 * position, and Sachet keeps no movement history. District checks follow the assess route's storage policy.
 */
export async function fieldCheck(q: { area?: string; lat?: number; lon?: number }, opts: { store?: boolean; now?: number } = {}): Promise<FieldView> {
  const now = opts.now ?? Date.now();
  const pa = await assessPlace(q, { now, store: q.area ? (opts.store ?? false) : false });
  const actions = await listSafetyActions([...FIELD_ORDER]);
  return buildFieldView(pa, actions, now);
}
