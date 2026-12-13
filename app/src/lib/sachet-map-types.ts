/** Response types of the Prompt 4 /api/sachet/* routes, for client components (type-only imports). */
export type { FeatureSet, MapFeature, MapFeatureProps, Unmapped } from "@/services/sachet/map-features";
export type { DistrictRisk, DistrictRiskLayer } from "@/services/sachet/map";
export type { TimelineItem, TimelineFamily } from "@/services/sachet/timeline";
export type { RouteAssessment, RouteHazardSection, RouteRecord } from "@/services/sachet/route";
export type { FieldView, FieldCard, SafetyActionView } from "@/services/sachet/field";
export type { PlaceAssessment, SourceOutcome } from "@/services/sachet/assess";
export type { HazardAssessment, PlaceSummary } from "@/services/sachet/risk/engine";
import type { FeatureSet } from "@/services/sachet/map-features";
import type { TimelineFamily, TimelineItem } from "@/services/sachet/timeline";
import type { PlaceAssessment } from "@/services/sachet/assess";

export interface FeaturesResponse extends FeatureSet {
  total: number;
  truncated: boolean;
}
export interface TimelineResponse {
  total: number;
  items: TimelineItem[];
  counts: Record<TimelineFamily, number>;
  offset: number;
  limit: number;
}
export interface AssessResponse extends PlaceAssessment {
  stored: boolean;
}
