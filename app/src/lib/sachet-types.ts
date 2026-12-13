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
