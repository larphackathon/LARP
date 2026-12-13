/** Response types of /api/sachet/*, for client components (type-only: no server code is bundled). */
export type { AlertView, AssessmentView, EvidenceView, IncidentView, SourceView, SummaryView } from "@/services/sachet/records";
export type { AreaDetail, AreaSummary } from "@/services/sachet/areas";
import type { AlertView, AssessmentView, EvidenceView, IncidentView, SourceView } from "@/services/sachet/records";
import type { AreaSummary } from "@/services/sachet/areas";

export interface IncidentsResponse { count: number; incidents: IncidentView[] }
export interface AlertsResponse { notice: string; count: number; alerts: AlertView[] }
export interface SourcesResponse { count: number; sources: SourceView[] }
export interface EvidenceResponse { count: number; evidence: EvidenceView[] }
export interface AssessmentsResponse { notice: string; count: number; assessments: AssessmentView[] }
export interface AreasResponse { count: number; areas: AreaSummary[] }

// Prompt 5: governance responses
export type { AlertDetail, SimulationResult } from "@/services/sachet/alerts/service";
export type { ReviewItem, ReportDetail, DuplicateCandidate } from "@/services/sachet/incidents";
export type { SafetyActionView } from "@/services/sachet/safety-actions";
export type { SystemHealth } from "@/services/sachet/health";
export type { AuditView } from "@/services/sachet/audit";
export type { ValidationIssue } from "@/services/sachet/alerts/validate";
import type { ReviewItem as _ReviewItem } from "@/services/sachet/incidents";
import type { SafetyActionView as _SafetyActionView } from "@/services/sachet/safety-actions";
import type { AuditView as _AuditView } from "@/services/sachet/audit";

export interface SessionResponse {
  notice: string;
  accessCode: "required" | "not_configured_dev" | "disabled";
  actor: { id: string; displayName: string; role: string; roleLabel: string; tierMax: string | null; scopes: { id: string; name: string }[] } | null;
  accounts: { id: string; displayName: string; role: string; roleLabel: string; tierMax: string | null; scopes: string[] }[];
}
export interface GovernedAlertsResponse extends AlertsResponse { demoMode: string; view: "public" | "internal" }
export interface ReportsResponse { count: number; reports: _ReviewItem[] }
export interface SafetyActionsResponse { count: number; actions: _SafetyActionView[]; gaps: { hazardType: string; label: string; message: string }[] }
export interface AuditResponse { count: number; events: _AuditView[] }
