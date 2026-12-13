ALTER TABLE "alerts" ADD COLUMN "submitted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "alerts" ADD COLUMN "rejected_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "alerts" ADD COLUMN "rejected_by" uuid;--> statement-breakpoint
ALTER TABLE "alerts" ADD COLUMN "decision_reason" text;--> statement-breakpoint
ALTER TABLE "alerts" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "alerts" ADD COLUMN "cancelled_by" uuid;--> statement-breakpoint
ALTER TABLE "alerts" ADD COLUMN "cleared_reason" text;--> statement-breakpoint
ALTER TABLE "alerts" ADD COLUMN "expired_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "audit_events" ADD COLUMN "outcome" text DEFAULT 'ok' NOT NULL;--> statement-breakpoint
ALTER TABLE "audit_events" ADD COLUMN "request_id" text;--> statement-breakpoint
ALTER TABLE "demo_deliveries" ADD COLUMN "run_id" uuid;--> statement-breakpoint
ALTER TABLE "demo_deliveries" ADD COLUMN "adapter" text DEFAULT 'demo' NOT NULL;--> statement-breakpoint
ALTER TABLE "demo_deliveries" ADD COLUMN "audience_label" text;--> statement-breakpoint
ALTER TABLE "demo_deliveries" ADD COLUMN "attempted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "demo_deliveries" ADD COLUMN "completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "demo_deliveries" ADD COLUMN "requested_by" uuid;--> statement-breakpoint
ALTER TABLE "safety_actions" ADD COLUMN "title" text;--> statement-breakpoint
ALTER TABLE "safety_actions" ADD COLUMN "audience" text;--> statement-breakpoint
ALTER TABLE "safety_actions" ADD COLUMN "context" text;--> statement-breakpoint
ALTER TABLE "safety_actions" ADD COLUMN "authority" text;--> statement-breakpoint
ALTER TABLE "safety_actions" ADD COLUMN "language" text DEFAULT 'en' NOT NULL;--> statement-breakpoint
ALTER TABLE "safety_actions" ADD COLUMN "guidance_kind" text DEFAULT 'general_preparedness' NOT NULL;--> statement-breakpoint
ALTER TABLE "safety_actions" ADD COLUMN "curation_status" text DEFAULT 'approved' NOT NULL;--> statement-breakpoint
ALTER TABLE "safety_actions" ADD COLUMN "created_by" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_rejected_by_users_id_fk" FOREIGN KEY ("rejected_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_cancelled_by_users_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demo_deliveries" ADD CONSTRAINT "demo_deliveries_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "safety_actions" ADD CONSTRAINT "safety_actions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_outcome_ck" CHECK (outcome in ('ok', 'denied', 'failed', 'refused'));--> statement-breakpoint
ALTER TABLE "demo_deliveries" ADD CONSTRAINT "demo_adapter_ck" CHECK (adapter = 'demo');--> statement-breakpoint
ALTER TABLE "safety_actions" ADD CONSTRAINT "safety_guidance_kind_ck" CHECK (guidance_kind in ('official', 'general_preparedness'));--> statement-breakpoint
ALTER TABLE "safety_actions" ADD CONSTRAINT "safety_curation_ck" CHECK (curation_status in ('approved', 'retired'));--> statement-breakpoint
-- Prompt 5, hand-written below this line (drizzle-kit does not generate triggers). Additive only: no table,
-- column or row is dropped or rewritten. See docs/sachet/SECURITY_REVIEW.md §4.
-- 1. Append-only records: audit_events, verification_records and demo_deliveries reject UPDATE, DELETE and TRUNCATE.
CREATE OR REPLACE FUNCTION sachet_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Sachet: % is append-only; % is not allowed', TG_TABLE_NAME, TG_OP USING ERRCODE = '42501';
END;
$$;--> statement-breakpoint
CREATE TRIGGER audit_events_append_only BEFORE UPDATE OR DELETE ON audit_events FOR EACH ROW EXECUTE FUNCTION sachet_append_only();--> statement-breakpoint
CREATE TRIGGER audit_events_no_truncate BEFORE TRUNCATE ON audit_events FOR EACH STATEMENT EXECUTE FUNCTION sachet_append_only();--> statement-breakpoint
CREATE TRIGGER verification_records_append_only BEFORE UPDATE OR DELETE ON verification_records FOR EACH ROW EXECUTE FUNCTION sachet_append_only();--> statement-breakpoint
CREATE TRIGGER verification_records_no_truncate BEFORE TRUNCATE ON verification_records FOR EACH STATEMENT EXECUTE FUNCTION sachet_append_only();--> statement-breakpoint
CREATE TRIGGER demo_deliveries_append_only BEFORE UPDATE OR DELETE ON demo_deliveries FOR EACH ROW EXECUTE FUNCTION sachet_append_only();--> statement-breakpoint
CREATE TRIGGER demo_deliveries_no_truncate BEFORE TRUNCATE ON demo_deliveries FOR EACH STATEMENT EXECUTE FUNCTION sachet_append_only();--> statement-breakpoint
-- 2. Alerts are never deleted, and their content is locked once they leave the draft state.
CREATE TRIGGER alerts_no_delete BEFORE DELETE ON alerts FOR EACH ROW EXECUTE FUNCTION sachet_append_only();--> statement-breakpoint
CREATE OR REPLACE FUNCTION sachet_alert_content_lock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.state <> 'draft' AND (
    NEW.title IS DISTINCT FROM OLD.title OR NEW.message IS DISTINCT FROM OLD.message OR
    NEW.tier IS DISTINCT FROM OLD.tier OR NEW.hazard_type IS DISTINCT FROM OLD.hazard_type OR
    NEW.effective_at IS DISTINCT FROM OLD.effective_at OR NEW.expires_at IS DISTINCT FROM OLD.expires_at OR
    NEW.author_id IS DISTINCT FROM OLD.author_id OR NEW.supersedes_id IS DISTINCT FROM OLD.supersedes_id OR
    NEW.is_demo IS DISTINCT FROM OLD.is_demo
  ) THEN
    RAISE EXCEPTION 'Sachet: alert % is %, so its content is locked', OLD.id, OLD.state USING ERRCODE = '42501';
  END IF;
  IF OLD.state IN ('approved', 'active', 'expired', 'cleared') AND NEW.content_hash IS DISTINCT FROM OLD.content_hash THEN
    RAISE EXCEPTION 'Sachet: the approved content hash of alert % cannot change', OLD.id USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER alerts_content_lock BEFORE UPDATE ON alerts FOR EACH ROW EXECUTE FUNCTION sachet_alert_content_lock();--> statement-breakpoint
-- 3. Targets, safety actions and evidence links of an alert can change only while it is a draft.
CREATE OR REPLACE FUNCTION sachet_alert_children_lock() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  aid uuid;
  st text;
BEGIN
  IF TG_OP = 'DELETE' THEN aid := OLD.alert_id; ELSE aid := NEW.alert_id; END IF;
  SELECT state INTO st FROM alerts WHERE id = aid;
  IF st IS NOT NULL AND st <> 'draft' THEN
    RAISE EXCEPTION 'Sachet: alert % is %, so its % are locked', aid, st, TG_TABLE_NAME USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.alert_id IS DISTINCT FROM NEW.alert_id THEN
    RAISE EXCEPTION 'Sachet: % rows cannot move to another alert', TG_TABLE_NAME USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER alert_targets_lock BEFORE INSERT OR UPDATE OR DELETE ON alert_targets FOR EACH ROW EXECUTE FUNCTION sachet_alert_children_lock();--> statement-breakpoint
CREATE TRIGGER alert_actions_lock BEFORE INSERT OR UPDATE OR DELETE ON alert_actions FOR EACH ROW EXECUTE FUNCTION sachet_alert_children_lock();--> statement-breakpoint
CREATE TRIGGER alert_evidence_lock BEFORE INSERT OR UPDATE OR DELETE ON alert_evidence FOR EACH ROW EXECUTE FUNCTION sachet_alert_children_lock();
--> statement-breakpoint
-- 4. Source row for reports typed into this prototype's report form (insert-only, like the seed).
INSERT INTO "data_sources" ("id", "name", "provider", "source_type", "source_url", "description", "licence", "attribution", "update_frequency", "enabled", "connection")
VALUES ('sachet-reports', 'Sachet prototype reports', 'Sachet (this project)', 'community_reports', NULL,
  'Reports typed into this prototype''s report form by the public or demo accounts. Unverified until a demo verifier decides. Demonstration data, not an operational reporting channel.',
  'Submitted to this prototype; no reuse licence', 'Report submitted to the Sachet prototype (DEMO)', NULL, true, 'demo')
ON CONFLICT ("id") DO NOTHING;
