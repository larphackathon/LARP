/**
 * Sachet database schema (Drizzle ORM, Postgres). Entities and field meanings are specified in
 * docs/sachet/ARCHITECTURE.md §6. All times are UTC timestamptz. Every table has a uuid `id`
 * (except data_sources, which reuses the registry id) and `created_at`.
 *
 * This file has no imports outside drizzle-orm so the plain Node scripts in app/scripts can load
 * it with type stripping (Node 22.18+), without a TypeScript build step.
 *
 * Changes are additive migrations only (STATE.md): add columns or tables, never repurpose one.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

// Closed value lists. Kept here (not in a Postgres enum) so additive changes need no type migration;
// each column has a CHECK constraint built from the same list.
export const ROLES = ["viewer", "reporter", "verifier", "author", "approver", "operator", "admin"] as const;
export const ALERT_TIERS = ["advisory", "watch", "warning"] as const;
export const AREA_LEVELS = ["country", "province", "district", "local_level", "ward"] as const;
export const CONNECTIONS = ["live", "curated", "placeholder", "demo"] as const;
export const EVIDENCE_KINDS = ["observed", "historical", "modelled", "forecast"] as const;
export const HAZARD_TYPES = ["rain", "flood", "landslide", "air_quality", "fire", "wildlife", "heat", "other_environmental"] as const;
/** Report categories (closed list, ARCHITECTURE §8): hazards only, never people, crowds or unrest. */
export const REPORT_CATEGORIES = ["wildlife", "flood", "landslide", "fire", "smoke", "heavy_rain", "other_environmental"] as const;
export const INCIDENT_ORIGINS = ["historical_dataset", "curated", "community_report", "demo"] as const;
export const VERIFICATION_STATUSES = ["unverified", "under_review", "verified", "rejected", "duplicate"] as const;
export const VERIFICATION_DECISIONS = ["verified", "rejected", "duplicate", "under_review"] as const;
export const RISK_LEVELS = ["insufficient_data", "low", "moderate", "high", "critical"] as const;
export const CONFIDENCE = ["low", "medium", "high"] as const;
export const ALERT_STATES = ["draft", "pending_approval", "approved", "active", "expired", "cleared", "rejected", "cancelled"] as const;
export const DELIVERY_STATUSES = ["queued", "simulated_sent", "simulated_failed"] as const;
export const RUN_STATUSES = ["running", "ok", "partial", "failed"] as const;
export const SEVERITY_REPORTED = ["minor", "moderate", "severe", "unknown"] as const;
/** Prompt 5: how a safety action's wording relates to its source (docs/sachet/ALERT_GOVERNANCE.md §7). */
export const GUIDANCE_KINDS = ["official", "general_preparedness"] as const;
export const CURATION_STATUSES = ["approved", "retired"] as const;
/** Prompt 5: outcome of an audited action. "refused" is a fail-closed safety refusal (e.g. delivery). */
export const AUDIT_OUTCOMES = ["ok", "denied", "failed", "refused"] as const;
/** The only delivery adapter that exists. There is deliberately no other value (NOTIFICATION_SIMULATION.md). */
export const DELIVERY_ADAPTER = "demo" as const;

const inList = (col: string, values: readonly string[]) => sql.raw(`${col} in (${values.map((v) => `'${v}'`).join(", ")})`);
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "string" });
const createdAt = () => ts("created_at").notNull().defaultNow();

export const areas = pgTable(
  "areas",
  {
    id: uuid("id").primaryKey(),
    /** Stable, human-readable key, e.g. "np-district-chitwan" */
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    /** Nepali name, only when verified from a cited source */
    nameNe: text("name_ne"),
    level: text("level").notNull(),
    parentId: uuid("parent_id").references((): AnyPgColumn => areas.id),
    /** Official place code (OCHA COD p-code) when a licensed source supplies one */
    pcode: text("pcode"),
    /** GeoJSON Polygon or MultiPolygon, WGS84 */
    geometry: jsonb("geometry"),
    minLon: doublePrecision("min_lon"),
    minLat: doublePrecision("min_lat"),
    maxLon: doublePrecision("max_lon"),
    maxLat: doublePrecision("max_lat"),
    /** Where the boundary came from, with its licence */
    boundarySource: text("boundary_source").notNull(),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("areas_slug_uq").on(t.slug),
    index("areas_parent_idx").on(t.parentId),
    index("areas_level_idx").on(t.level),
    check("areas_level_ck", inList("level", AREA_LEVELS)),
  ],
);

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey(),
    displayName: text("display_name").notNull(),
    role: text("role").notNull(),
    /** Approvers only: the highest alert tier they may approve */
    approvalTierMax: text("approval_tier_max"),
    /** Always true in the MVP: there are no real accounts. No email, phone or password is stored. */
    isDemo: boolean("is_demo").notNull().default(true),
    /** Prompt 5: false revokes every permission at the next request (role and scopes are read from here, never the cookie) */
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  () => [
    check("users_role_ck", inList("role", ROLES)),
    check("users_tier_ck", sql.raw(`approval_tier_max is null or approval_tier_max in (${ALERT_TIERS.map((v) => `'${v}'`).join(", ")})`)),
  ],
);

export const userAreaScopes = pgTable(
  "user_area_scopes",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    areaId: uuid("area_id")
      .notNull()
      .references(() => areas.id),
    createdAt: createdAt(),
  },
  (tb) => [primaryKey({ columns: [tb.userId, tb.areaId] })],
);

export const dataSources = pgTable(
  "data_sources",
  {
    /** Same id as src/core/sources.ts where the source is in the registry */
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    provider: text("provider").notNull(),
    sourceType: text("source_type").notNull(),
    sourceUrl: text("source_url"),
    description: text("description").notNull(),
    licence: text("licence").notNull(),
    attribution: text("attribution").notNull(),
    updateFrequency: text("update_frequency"),
    enabled: boolean("enabled").notNull().default(true),
    /** live: an adapter fetches it; curated: a reviewed file in the repo; placeholder: not connected; demo: fictional */
    connection: text("connection").notNull(),
    createdAt: createdAt(),
  },
  () => [check("data_sources_connection_ck", inList("connection", CONNECTIONS))],
);

/**
 * Observations, model estimates and forecasts in one table, told apart by `kind` (ARCHITECTURE §6:
 * the prompt's separate "observation" and "forecast" entities map here). `record` keeps the full
 * ProvenanceRecord so nothing about the value's origin is lost.
 */
export const evidenceRecords = pgTable(
  "evidence_records",
  {
    id: uuid("id").primaryKey(),
    /** ProvenanceRecord id (stable hash) */
    recordId: text("record_id").notNull(),
    kind: text("kind").notNull(),
    hazardType: text("hazard_type").notNull(),
    indicator: text("indicator").notNull(),
    value: doublePrecision("value"),
    /** UCUM code */
    unit: text("unit").notNull(),
    areaId: uuid("area_id").references(() => areas.id),
    lat: doublePrecision("lat"),
    lon: doublePrecision("lon"),
    validFrom: ts("valid_from").notNull(),
    validTo: ts("valid_to"),
    issuedAt: ts("issued_at"),
    retrievedAt: ts("retrieved_at").notNull(),
    sourceId: text("source_id")
      .notNull()
      .references(() => dataSources.id),
    /** Only true for a warning issued by a verified official authority (none connected in the MVP) */
    isOfficialWarning: boolean("is_official_warning").notNull().default(false),
    isDemo: boolean("is_demo").notNull().default(false),
    record: jsonb("record").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("evidence_record_id_uq").on(t.recordId),
    index("evidence_area_hazard_idx").on(t.areaId, t.hazardType, t.validFrom),
    check("evidence_kind_ck", inList("kind", EVIDENCE_KINDS)),
    check("evidence_hazard_ck", inList("hazard_type", HAZARD_TYPES)),
  ],
);

export const incidents = pgTable(
  "incidents",
  {
    id: uuid("id").primaryKey(),
    incidentType: text("incident_type").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    origin: text("origin").notNull(),
    verificationStatus: text("verification_status").notNull().default("unverified"),
    duplicateOf: uuid("duplicate_of").references((): AnyPgColumn => incidents.id),
    occurredAt: ts("occurred_at"),
    reportedAt: ts("reported_at").notNull(),
    lat: doublePrecision("lat"),
    lon: doublePrecision("lon"),
    /** How precise the location is, in metres. Public views round to about 100 m */
    locationPrecisionM: integer("location_precision_m"),
    areaId: uuid("area_id").references(() => areas.id),
    /** Only when the source states it */
    species: text("species"),
    severityReported: text("severity_reported").notNull().default("unknown"),
    sourceId: text("source_id")
      .notNull()
      .references(() => dataSources.id),
    sourceRef: text("source_ref"),
    reporterId: uuid("reporter_id").references(() => users.id),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    index("incidents_area_idx").on(t.areaId, t.occurredAt),
    index("incidents_status_idx").on(t.verificationStatus),
    check("incidents_type_ck", inList("incident_type", REPORT_CATEGORIES)),
    check("incidents_origin_ck", inList("origin", INCIDENT_ORIGINS)),
    check("incidents_status_ck", inList("verification_status", VERIFICATION_STATUSES)),
    check("incidents_severity_ck", inList("severity_reported", SEVERITY_REPORTED)),
  ],
);

export const verificationRecords = pgTable(
  "verification_records",
  {
    id: uuid("id").primaryKey(),
    incidentId: uuid("incident_id")
      .notNull()
      .references(() => incidents.id),
    verifierId: uuid("verifier_id")
      .notNull()
      .references(() => users.id),
    decision: text("decision").notNull(),
    reason: text("reason").notNull(),
    evidenceRefs: jsonb("evidence_refs").notNull().default(sql`'[]'::jsonb`),
    decidedAt: ts("decided_at").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("verification_incident_idx").on(t.incidentId), check("verification_decision_ck", inList("decision", VERIFICATION_DECISIONS))],
);

/** Sachet's own estimate, always shown as "Sachet estimate, not an official warning". */
export const riskAssessments = pgTable(
  "risk_assessments",
  {
    id: uuid("id").primaryKey(),
    areaId: uuid("area_id").references(() => areas.id),
    /** GeoJSON LineString for a route check, instead of an area */
    routeGeom: jsonb("route_geom"),
    /** The point the inputs were fetched for (Prompt 3). For an area, a representative point inside it */
    lat: doublePrecision("lat"),
    lon: doublePrecision("lon"),
    hazardType: text("hazard_type").notNull(),
    level: text("level").notNull(),
    ruleSet: text("rule_set").notNull(),
    ruleVersion: text("rule_version").notNull(),
    contributingFactors: jsonb("contributing_factors").notNull().default(sql`'[]'::jsonb`),
    evidenceIds: jsonb("evidence_ids").notNull().default(sql`'[]'::jsonb`),
    missingInputs: jsonb("missing_inputs").notNull().default(sql`'[]'::jsonb`),
    confidence: text("confidence").notNull(),
    confidenceReason: text("confidence_reason").notNull(),
    explanation: text("explanation").notNull(),
    assessedAt: ts("assessed_at").notNull(),
    validUntil: ts("valid_until").notNull(),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    index("risk_area_hazard_idx").on(t.areaId, t.hazardType, t.assessedAt),
    check("risk_level_ck", inList("level", RISK_LEVELS)),
    check("risk_confidence_ck", inList("confidence", CONFIDENCE)),
    check("risk_hazard_ck", inList("hazard_type", HAZARD_TYPES)),
    check("risk_target_ck", sql`area_id is not null or route_geom is not null`),
  ],
);

export const safetyActions = pgTable(
  "safety_actions",
  {
    id: uuid("id").primaryKey(),
    hazardType: text("hazard_type").notNull(),
    text: text("text").notNull(),
    textNe: text("text_ne"),
    sourceTitle: text("source_title").notNull(),
    sourceUrl: text("source_url").notNull(),
    reviewedBy: text("reviewed_by"),
    reviewedAt: ts("reviewed_at"),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
    // Prompt 5 (additive): provenance and curation fields for the cited library
    title: text("title"),
    audience: text("audience"),
    context: text("context"),
    /** The body that published the source wording */
    authority: text("authority"),
    /** BCP 47 tag of `text`. Nepali wording goes in text_ne only when it is the source's own wording */
    language: text("language").notNull().default("en"),
    /** official: the issuing authority's own wording; general_preparedness: other cited guidance */
    guidanceKind: text("guidance_kind").notNull().default("general_preparedness"),
    curationStatus: text("curation_status").notNull().default("approved"),
    createdBy: uuid("created_by").references(() => users.id),
  },
  () => [
    check("safety_hazard_ck", inList("hazard_type", HAZARD_TYPES)),
    check("safety_guidance_kind_ck", inList("guidance_kind", GUIDANCE_KINDS)),
    check("safety_curation_ck", inList("curation_status", CURATION_STATUSES)),
  ],
);

export const alerts = pgTable(
  "alerts",
  {
    id: uuid("id").primaryKey(),
    hazardType: text("hazard_type").notNull(),
    tier: text("tier").notNull(),
    title: text("title").notNull(),
    message: text("message").notNull(),
    state: text("state").notNull().default("draft"),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id),
    approverId: uuid("approver_id").references(() => users.id),
    approvedAt: ts("approved_at"),
    effectiveAt: ts("effective_at"),
    expiresAt: ts("expires_at").notNull(),
    clearedAt: ts("cleared_at"),
    clearedBy: uuid("cleared_by").references(() => users.id),
    supersedesId: uuid("supersedes_id").references((): AnyPgColumn => alerts.id),
    /** Hash of the reviewed content: set when submitted for approval, checked at approval and at simulated delivery */
    contentHash: text("content_hash"),
    // Prompt 5 (additive): who decided what, and why. The full history is in audit_events.
    submittedAt: ts("submitted_at"),
    rejectedAt: ts("rejected_at"),
    rejectedBy: uuid("rejected_by").references(() => users.id),
    /** Reason given with the latest approval, rejection or cancellation */
    decisionReason: text("decision_reason"),
    cancelledAt: ts("cancelled_at"),
    cancelledBy: uuid("cancelled_by").references(() => users.id),
    clearedReason: text("cleared_reason"),
    expiredAt: ts("expired_at"),
    /** Always true in the MVP. There is no path that sends a real message. */
    isDemo: boolean("is_demo").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("alerts_state_idx").on(t.state),
    check("alerts_tier_ck", inList("tier", ALERT_TIERS)),
    check("alerts_state_ck", inList("state", ALERT_STATES)),
    check("alerts_hazard_ck", inList("hazard_type", HAZARD_TYPES)),
    check("alerts_demo_ck", sql`is_demo = true`),
  ],
);

export const alertTargets = pgTable(
  "alert_targets",
  {
    alertId: uuid("alert_id")
      .notNull()
      .references(() => alerts.id),
    areaId: uuid("area_id")
      .notNull()
      .references(() => areas.id),
    createdAt: createdAt(),
  },
  (tb) => [primaryKey({ columns: [tb.alertId, tb.areaId] })],
);

export const alertActions = pgTable(
  "alert_actions",
  {
    alertId: uuid("alert_id")
      .notNull()
      .references(() => alerts.id),
    safetyActionId: uuid("safety_action_id")
      .notNull()
      .references(() => safetyActions.id),
    position: integer("position").notNull(),
    createdAt: createdAt(),
  },
  (tb) => [primaryKey({ columns: [tb.alertId, tb.safetyActionId] })],
);

export const alertEvidence = pgTable(
  "alert_evidence",
  {
    id: uuid("id").primaryKey(),
    alertId: uuid("alert_id")
      .notNull()
      .references(() => alerts.id),
    incidentId: uuid("incident_id").references(() => incidents.id),
    riskAssessmentId: uuid("risk_assessment_id").references(() => riskAssessments.id),
    evidenceRecordId: uuid("evidence_record_id").references(() => evidenceRecords.id),
    createdAt: createdAt(),
  },
  (t) => [
    index("alert_evidence_alert_idx").on(t.alertId),
    check(
      "alert_evidence_one_ck",
      sql`num_nonnulls(incident_id, risk_assessment_id, evidence_record_id) = 1`,
    ),
  ],
);

export const demoDeliveries = pgTable(
  "demo_deliveries",
  {
    id: uuid("id").primaryKey(),
    alertId: uuid("alert_id")
      .notNull()
      .references(() => alerts.id),
    areaId: uuid("area_id")
      .notNull()
      .references(() => areas.id),
    channel: text("channel").notNull().default("demo"),
    status: text("status").notNull(),
    simulatedAt: ts("simulated_at"),
    failureReason: text("failure_reason"),
    note: text("note").notNull().default("DEMO – no message sent"),
    createdAt: createdAt(),
    // Prompt 5 (additive)
    /** One simulation run groups one row per target area */
    runId: uuid("run_id"),
    adapter: text("adapter").notNull().default(DELIVERY_ADAPTER),
    /** Aggregate demonstration audience, e.g. "Demonstration audience: Chitwan District (area target, no recipients)" */
    audienceLabel: text("audience_label"),
    attemptedAt: ts("attempted_at"),
    completedAt: ts("completed_at"),
    requestedBy: uuid("requested_by").references(() => users.id),
  },
  () => [
    check("demo_channel_ck", sql`channel = 'demo'`),
    check("demo_status_ck", inList("status", DELIVERY_STATUSES)),
    check("demo_adapter_ck", sql`adapter = 'demo'`),
  ],
);

/** Feed heartbeat and history (the prompt's "system health / feed status" entity). */
export const ingestionRuns = pgTable(
  "ingestion_runs",
  {
    id: uuid("id").primaryKey(),
    sourceId: text("source_id")
      .notNull()
      .references(() => dataSources.id),
    startedAt: ts("started_at").notNull(),
    finishedAt: ts("finished_at"),
    status: text("status").notNull(),
    records: integer("records").notNull().default(0),
    /** Keys and tokens stripped */
    errorSummary: text("error_summary"),
    createdAt: createdAt(),
  },
  (t) => [index("ingestion_source_idx").on(t.sourceId, t.startedAt), check("ingestion_status_ck", inList("status", RUN_STATUSES))],
);

/** Append-only. No update or delete path in code, and migration 0002 adds triggers that reject UPDATE, DELETE and TRUNCATE. */
export const auditEvents = pgTable(
  "audit_events",
  {
    id: uuid("id").primaryKey(),
    actorId: uuid("actor_id").references(() => users.id),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: text("entity_id"),
    beforeHash: text("before_hash"),
    afterHash: text("after_hash"),
    detail: jsonb("detail").notNull().default(sql`'{}'::jsonb`),
    at: ts("at").notNull().defaultNow(),
    createdAt: createdAt(),
    // Prompt 5 (additive)
    outcome: text("outcome").notNull().default("ok"),
    /** Correlates the events of one request */
    requestId: text("request_id"),
  },
  (t) => [index("audit_entity_idx").on(t.entity, t.entityId), index("audit_at_idx").on(t.at), check("audit_outcome_ck", inList("outcome", AUDIT_OUTCOMES))],
);
