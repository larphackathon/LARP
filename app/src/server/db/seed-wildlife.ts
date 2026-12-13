/**
 * Nepal wildlife conflict status by district, from the uploaded compilation PDF (see
 * src/data/sachet/wildlife-districts.json for the source note). Each row is a district-level
 * classification, not a dated event, so it has no coordinates, no occurrence time and no precision.
 * It is stored as unverified and never as a measured or verified incident.
 */
import wildlife from "../../data/sachet/wildlife-districts.json" with { type: "json" };
import { areaSlug, stableUuid } from "./ids.ts";

export const WILDLIFE_SOURCE_ID = wildlife.source.id;

/** Seed time for these rows: the compilation's own date (the PDF was produced on 13 Dec 2026). */
const COMPILED_AT = "2026-12-13T00:00:00.000Z";

/** Names used in the PDF that differ from the boundary file. */
const NAME_MAP: Record<string, string> = {
  Tanahun: "Tanahu",
  "East Nawalpur": "Nawalparasi East",
  "East Nawalparasi": "Nawalparasi East",
  "West Nawalparasi": "Nawalparasi West",
};

export function wildlifeDistrictName(pdfName: string): string {
  return NAME_MAP[pdfName] ?? pdfName;
}

export const WILDLIFE_RECORDS = wildlife.districts.map((d) => {
  const district = wildlifeDistrictName(d.district);
  return {
    id: stableUuid(`incident:wildlife-district:${areaSlug("district", district)}`),
    areaId: stableUuid(`area:${areaSlug("district", district)}`),
    incidentType: "wildlife" as const,
    title: `Wildlife conflict status, ${district}: ${d.status} (compiled, unverified)`,
    description:
      `Compiled classification from the uploaded PDF "${wildlife.source.title}", section 6. ` +
      `Status class: ${d.status} (the PDF's own label; its method is not stated). ` +
      `Species: ${d.species}. Corridors: ${d.corridors}. Documented damage: ${d.damage} ` +
      `Not a dated event and not a measured value. Not checked against the cited sources.`,
    origin: "historical_dataset" as const,
    verificationStatus: "unverified" as const,
    occurredAt: null,
    reportedAt: COMPILED_AT,
    lat: null,
    lon: null,
    locationPrecisionM: null,
    severityReported: "unknown" as const,
    species: d.species,
  };
});
