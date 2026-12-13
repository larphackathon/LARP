CREATE TABLE "alert_actions" (
	"alert_id" uuid NOT NULL,
	"safety_action_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "alert_actions_alert_id_safety_action_id_pk" PRIMARY KEY("alert_id","safety_action_id")
);
--> statement-breakpoint
CREATE TABLE "alert_evidence" (
	"id" uuid PRIMARY KEY NOT NULL,
	"alert_id" uuid NOT NULL,
	"incident_id" uuid,
	"risk_assessment_id" uuid,
	"evidence_record_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "alert_evidence_one_ck" CHECK (num_nonnulls(incident_id, risk_assessment_id, evidence_record_id) = 1)
);
--> statement-breakpoint
CREATE TABLE "alert_targets" (
	"alert_id" uuid NOT NULL,
	"area_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "alert_targets_alert_id_area_id_pk" PRIMARY KEY("alert_id","area_id")
);
--> statement-breakpoint
CREATE TABLE "alerts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"hazard_type" text NOT NULL,
	"tier" text NOT NULL,
	"title" text NOT NULL,
	"message" text NOT NULL,
	"state" text DEFAULT 'draft' NOT NULL,
	"author_id" uuid NOT NULL,
	"approver_id" uuid,
	"approved_at" timestamp with time zone,
	"effective_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"cleared_at" timestamp with time zone,
	"cleared_by" uuid,
	"supersedes_id" uuid,
	"content_hash" text,
	"is_demo" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "alerts_tier_ck" CHECK (tier in ('advisory', 'watch', 'warning')),
	CONSTRAINT "alerts_state_ck" CHECK (state in ('draft', 'pending_approval', 'approved', 'active', 'expired', 'cleared', 'rejected', 'cancelled')),
	CONSTRAINT "alerts_hazard_ck" CHECK (hazard_type in ('rain', 'flood', 'landslide', 'air_quality', 'fire', 'wildlife', 'heat', 'other_environmental')),
	CONSTRAINT "alerts_demo_ck" CHECK (is_demo = true)
);
--> statement-breakpoint
CREATE TABLE "areas" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"name_ne" text,
	"level" text NOT NULL,
	"parent_id" uuid,
	"pcode" text,
	"geometry" jsonb,
	"min_lon" double precision,
	"min_lat" double precision,
	"max_lon" double precision,
	"max_lat" double precision,
	"boundary_source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "areas_level_ck" CHECK (level in ('country', 'province', 'district', 'local_level', 'ward'))
);
--> statement-breakpoint
CREATE TABLE "audit_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"actor_id" uuid,
	"action" text NOT NULL,
	"entity" text NOT NULL,
	"entity_id" text,
	"before_hash" text,
	"after_hash" text,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "data_sources" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"provider" text NOT NULL,
	"source_type" text NOT NULL,
	"source_url" text,
	"description" text NOT NULL,
	"licence" text NOT NULL,
	"attribution" text NOT NULL,
	"update_frequency" text,
	"enabled" boolean DEFAULT true NOT NULL,
	"connection" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "data_sources_connection_ck" CHECK (connection in ('live', 'curated', 'placeholder', 'demo'))
);
--> statement-breakpoint
CREATE TABLE "demo_deliveries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"alert_id" uuid NOT NULL,
	"area_id" uuid NOT NULL,
	"channel" text DEFAULT 'demo' NOT NULL,
	"status" text NOT NULL,
	"simulated_at" timestamp with time zone,
	"failure_reason" text,
	"note" text DEFAULT 'DEMO – no message sent' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "demo_channel_ck" CHECK (channel = 'demo'),
	CONSTRAINT "demo_status_ck" CHECK (status in ('queued', 'simulated_sent', 'simulated_failed'))
);
--> statement-breakpoint
CREATE TABLE "evidence_records" (
	"id" uuid PRIMARY KEY NOT NULL,
	"record_id" text NOT NULL,
	"kind" text NOT NULL,
	"hazard_type" text NOT NULL,
	"indicator" text NOT NULL,
	"value" double precision,
	"unit" text NOT NULL,
	"area_id" uuid,
	"lat" double precision,
	"lon" double precision,
	"valid_from" timestamp with time zone NOT NULL,
	"valid_to" timestamp with time zone,
	"issued_at" timestamp with time zone,
	"retrieved_at" timestamp with time zone NOT NULL,
	"source_id" text NOT NULL,
	"is_official_warning" boolean DEFAULT false NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"record" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "evidence_kind_ck" CHECK (kind in ('observed', 'historical', 'modelled', 'forecast')),
	CONSTRAINT "evidence_hazard_ck" CHECK (hazard_type in ('rain', 'flood', 'landslide', 'air_quality', 'fire', 'wildlife', 'heat', 'other_environmental'))
);
--> statement-breakpoint
CREATE TABLE "incidents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"incident_type" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"origin" text NOT NULL,
	"verification_status" text DEFAULT 'unverified' NOT NULL,
	"duplicate_of" uuid,
	"occurred_at" timestamp with time zone,
	"reported_at" timestamp with time zone NOT NULL,
	"lat" double precision,
	"lon" double precision,
	"location_precision_m" integer,
	"area_id" uuid,
	"species" text,
	"severity_reported" text DEFAULT 'unknown' NOT NULL,
	"source_id" text NOT NULL,
	"source_ref" text,
	"reporter_id" uuid,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "incidents_type_ck" CHECK (incident_type in ('wildlife', 'flood', 'landslide', 'fire', 'smoke', 'heavy_rain', 'other_environmental')),
	CONSTRAINT "incidents_origin_ck" CHECK (origin in ('historical_dataset', 'curated', 'community_report', 'demo')),
	CONSTRAINT "incidents_status_ck" CHECK (verification_status in ('unverified', 'under_review', 'verified', 'rejected', 'duplicate')),
	CONSTRAINT "incidents_severity_ck" CHECK (severity_reported in ('minor', 'moderate', 'severe', 'unknown'))
);
--> statement-breakpoint
CREATE TABLE "ingestion_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"source_id" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"status" text NOT NULL,
	"records" integer DEFAULT 0 NOT NULL,
	"error_summary" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ingestion_status_ck" CHECK (status in ('running', 'ok', 'partial', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "risk_assessments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"area_id" uuid,
	"route_geom" jsonb,
	"hazard_type" text NOT NULL,
	"level" text NOT NULL,
	"rule_set" text NOT NULL,
	"rule_version" text NOT NULL,
	"contributing_factors" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"evidence_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"missing_inputs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"confidence" text NOT NULL,
	"confidence_reason" text NOT NULL,
	"explanation" text NOT NULL,
	"assessed_at" timestamp with time zone NOT NULL,
	"valid_until" timestamp with time zone NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "risk_level_ck" CHECK (level in ('insufficient_data', 'low', 'moderate', 'high', 'critical')),
	CONSTRAINT "risk_confidence_ck" CHECK (confidence in ('low', 'medium', 'high')),
	CONSTRAINT "risk_hazard_ck" CHECK (hazard_type in ('rain', 'flood', 'landslide', 'air_quality', 'fire', 'wildlife', 'heat', 'other_environmental')),
	CONSTRAINT "risk_target_ck" CHECK (area_id is not null or route_geom is not null)
);
--> statement-breakpoint
CREATE TABLE "safety_actions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"hazard_type" text NOT NULL,
	"text" text NOT NULL,
	"text_ne" text,
	"source_title" text NOT NULL,
	"source_url" text NOT NULL,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "safety_hazard_ck" CHECK (hazard_type in ('rain', 'flood', 'landslide', 'air_quality', 'fire', 'wildlife', 'heat', 'other_environmental'))
);
--> statement-breakpoint
CREATE TABLE "user_area_scopes" (
	"user_id" uuid NOT NULL,
	"area_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_area_scopes_user_id_area_id_pk" PRIMARY KEY("user_id","area_id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"display_name" text NOT NULL,
	"role" text NOT NULL,
	"approval_tier_max" text,
	"is_demo" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_role_ck" CHECK (role in ('viewer', 'reporter', 'verifier', 'author', 'approver', 'operator', 'admin')),
	CONSTRAINT "users_tier_ck" CHECK (approval_tier_max is null or approval_tier_max in ('advisory', 'watch', 'warning'))
);
--> statement-breakpoint
CREATE TABLE "verification_records" (
	"id" uuid PRIMARY KEY NOT NULL,
	"incident_id" uuid NOT NULL,
	"verifier_id" uuid NOT NULL,
	"decision" text NOT NULL,
	"reason" text NOT NULL,
	"evidence_refs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"decided_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "verification_decision_ck" CHECK (decision in ('verified', 'rejected', 'duplicate', 'under_review'))
);
--> statement-breakpoint
ALTER TABLE "alert_actions" ADD CONSTRAINT "alert_actions_alert_id_alerts_id_fk" FOREIGN KEY ("alert_id") REFERENCES "public"."alerts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_actions" ADD CONSTRAINT "alert_actions_safety_action_id_safety_actions_id_fk" FOREIGN KEY ("safety_action_id") REFERENCES "public"."safety_actions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_evidence" ADD CONSTRAINT "alert_evidence_alert_id_alerts_id_fk" FOREIGN KEY ("alert_id") REFERENCES "public"."alerts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_evidence" ADD CONSTRAINT "alert_evidence_incident_id_incidents_id_fk" FOREIGN KEY ("incident_id") REFERENCES "public"."incidents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_evidence" ADD CONSTRAINT "alert_evidence_risk_assessment_id_risk_assessments_id_fk" FOREIGN KEY ("risk_assessment_id") REFERENCES "public"."risk_assessments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_evidence" ADD CONSTRAINT "alert_evidence_evidence_record_id_evidence_records_id_fk" FOREIGN KEY ("evidence_record_id") REFERENCES "public"."evidence_records"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_targets" ADD CONSTRAINT "alert_targets_alert_id_alerts_id_fk" FOREIGN KEY ("alert_id") REFERENCES "public"."alerts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_targets" ADD CONSTRAINT "alert_targets_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_approver_id_users_id_fk" FOREIGN KEY ("approver_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_cleared_by_users_id_fk" FOREIGN KEY ("cleared_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_supersedes_id_alerts_id_fk" FOREIGN KEY ("supersedes_id") REFERENCES "public"."alerts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "areas" ADD CONSTRAINT "areas_parent_id_areas_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demo_deliveries" ADD CONSTRAINT "demo_deliveries_alert_id_alerts_id_fk" FOREIGN KEY ("alert_id") REFERENCES "public"."alerts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demo_deliveries" ADD CONSTRAINT "demo_deliveries_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_records" ADD CONSTRAINT "evidence_records_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_records" ADD CONSTRAINT "evidence_records_source_id_data_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."data_sources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_duplicate_of_incidents_id_fk" FOREIGN KEY ("duplicate_of") REFERENCES "public"."incidents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_source_id_data_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."data_sources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_reporter_id_users_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ingestion_runs" ADD CONSTRAINT "ingestion_runs_source_id_data_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."data_sources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_assessments" ADD CONSTRAINT "risk_assessments_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_area_scopes" ADD CONSTRAINT "user_area_scopes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_area_scopes" ADD CONSTRAINT "user_area_scopes_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_records" ADD CONSTRAINT "verification_records_incident_id_incidents_id_fk" FOREIGN KEY ("incident_id") REFERENCES "public"."incidents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_records" ADD CONSTRAINT "verification_records_verifier_id_users_id_fk" FOREIGN KEY ("verifier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "alert_evidence_alert_idx" ON "alert_evidence" USING btree ("alert_id");--> statement-breakpoint
CREATE INDEX "alerts_state_idx" ON "alerts" USING btree ("state");--> statement-breakpoint
CREATE UNIQUE INDEX "areas_slug_uq" ON "areas" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "areas_parent_idx" ON "areas" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "areas_level_idx" ON "areas" USING btree ("level");--> statement-breakpoint
CREATE INDEX "audit_entity_idx" ON "audit_events" USING btree ("entity","entity_id");--> statement-breakpoint
CREATE INDEX "audit_at_idx" ON "audit_events" USING btree ("at");--> statement-breakpoint
CREATE UNIQUE INDEX "evidence_record_id_uq" ON "evidence_records" USING btree ("record_id");--> statement-breakpoint
CREATE INDEX "evidence_area_hazard_idx" ON "evidence_records" USING btree ("area_id","hazard_type","valid_from");--> statement-breakpoint
CREATE INDEX "incidents_area_idx" ON "incidents" USING btree ("area_id","occurred_at");--> statement-breakpoint
CREATE INDEX "incidents_status_idx" ON "incidents" USING btree ("verification_status");--> statement-breakpoint
CREATE INDEX "ingestion_source_idx" ON "ingestion_runs" USING btree ("source_id","started_at");--> statement-breakpoint
CREATE INDEX "risk_area_hazard_idx" ON "risk_assessments" USING btree ("area_id","hazard_type","assessed_at");--> statement-breakpoint
CREATE INDEX "verification_incident_idx" ON "verification_records" USING btree ("incident_id");