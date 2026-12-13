/**
 * Sachet map, place, route and field wording (Prompt 4). Kept apart from core/sachet.ts so the alert and
 * verification work of Prompt 5 can change that file independently. No imports: safe for client and server.
 *
 * The words are part of the safety design. Every record type has a different symbol AND a different label,
 * so colour is never the only signal (WCAG 1.4.1). Nothing here may call a place or route safe.
 */

/** How a mapped record was produced. A forecast never looks like an incident; an estimate never looks official. */
export const MAP_RECORD_TYPES = {
  verified_report: {
    label: "Verified incident",
    legend: "A report a verifier checked and confirmed",
    shape: "circle-filled",
  },
  unverified_report: {
    label: "Unverified report",
    legend: "A report nobody has checked yet. It may be wrong",
    shape: "circle-hollow",
  },
  historical_record: {
    label: "Historical record",
    legend: "A documented past event. Context, not a current event",
    shape: "square",
  },
  observation: {
    label: "Observation",
    legend: "A measurement at a station or sensor",
    shape: "triangle-filled",
  },
  model_estimate: {
    label: "Model estimate",
    legend: "A model value for a grid cell, not a measurement",
    shape: "diamond",
  },
  forecast: {
    label: "Forecast",
    legend: "A model forecast for a future time. Not an observation",
    shape: "triangle-hollow",
  },
  official_warning: {
    label: "Official warning",
    legend: "Issued by a government authority. None are connected in this build",
    shape: "pentagon",
  },
} as const;
export type MapRecordType = keyof typeof MAP_RECORD_TYPES;

/** Incident type from origin and verification status. Rejected and duplicate rows are never mapped. */
export function incidentRecordType(i: { origin: string; verificationStatus: string }): MapRecordType | null {
  if (i.verificationStatus === "rejected" || i.verificationStatus === "duplicate") return null;
  if (i.origin === "historical_dataset" || i.origin === "curated") return "historical_record";
  return i.verificationStatus === "verified" ? "verified_report" : "unverified_report";
}

export function evidenceRecordType(e: { kind: string; isOfficialWarning: boolean }): MapRecordType {
  if (e.isOfficialWarning) return "official_warning";
  if (e.kind === "forecast") return "forecast";
  if (e.kind === "observed") return "observation";
  if (e.kind === "historical") return "historical_record";
  return "model_estimate";
}

/**
 * Freshness words. There is deliberately no "Live" label: a value is described by its age against its own
 * source's update cycle, and stale or expired data is always called that.
 */
export const FRESHNESS_LABEL: Record<string, string> = {
  fresh: "Fresh",
  aging: "Ageing",
  stale: "Stale: older than its update cycle",
  expired: "Expired forecast: its period has ended",
  unavailable: "Unavailable",
  unknown: "Age unknown",
};

/** How an incident's date should be read. A publication or report date is never shown as the event date. */
export function incidentDate(i: { occurredAt: string | null; reportedAt: string }): { iso: string; label: string; eventDateKnown: boolean } {
  return i.occurredAt
    ? { iso: i.occurredAt, label: "Event date", eventDateKnown: true }
    : { iso: i.reportedAt, label: "Reported (event date not recorded)", eventDateKnown: false };
}

/** Report category → hazard family used by the map filter and the route and field checks. */
export const CATEGORY_HAZARD: Record<string, string> = {
  wildlife: "wildlife",
  flood: "flood",
  heavy_rain: "rain",
  landslide: "landslide",
  fire: "fire",
  smoke: "fire",
  other_environmental: "other_environmental",
};

/** Categories that belong to a hazard family (inverse of CATEGORY_HAZARD). */
export function categoriesFor(hazard: string): string[] {
  return Object.entries(CATEGORY_HAZARD)
    .filter(([, h]) => h === hazard)
    .map(([c]) => c);
}

/** Location precision above which a point is drawn and described as approximate. */
export const APPROXIMATE_AFTER_M = 1000;

export const ROUTE_TEXT = {
  method: "Manual route: straight lines between the points you placed. This is not road-network routing.",
  noGuarantee:
    "Sachet cannot tell you that a route is safe or free of hazards. It lists the records it holds near the line you drew. Conditions can change faster than the data, and many events are never recorded.",
  roads: "Road status is unknown: Sachet has no live road or closure source.",
  comparison:
    "Route comparison is not offered. Sachet has no road-network routing that would give genuine alternative routes, and no comparable hazard data along them, so any ranking would be invented.",
  exposure: "Potential hazard exposure identified along part of this route.",
  noneInBuffer: "No records in Sachet's sources fall within the buffer of this route. That is not the same as no hazard.",
  insufficient: "There is not enough data to evaluate this route.",
} as const;

export const FIELD_TEXT = {
  scope:
    "This page describes hazard information for an area. It does not know where you are unless you choose to share your location, and it does not track you.",
  notPersonal: "A district-wide estimate is not a statement about your field or your personal safety.",
  authorities: "Always follow instructions from local authorities. This page does not replace them, or local agronomists and extension workers.",
  wildlife: "Sachet cannot detect animals. Wildlife information comes only from records in its sources.",
  guidanceGap:
    "Sachet's reviewed safety guidance library has no entry for this hazard yet, so no precaution is suggested here. Follow instructions from local authorities.",
} as const;

/**
 * Why a hazard is shown to people working outdoors. Deliberately narrow: each line says why Sachet includes
 * the hazard and what its evidence is, without mechanisms, thresholds, medical or agronomic advice. The one
 * health statement is quoted from its cited source (WHO 2021 guidelines page, read 13 Dec 2026). Specific
 * precautions only ever come from the cited safety-action library.
 */
export const OUTDOOR_RELEVANCE: Record<string, { text: string; source?: { title: string; url: string } }> = {
  rain: {
    text: "Rain forecasts matter when planning outdoor work and travel. Sachet grades forecast daily rain with the Department of Hydrology and Meteorology's intensity terms.",
    source: { title: "DHM Nepal forecast terminology", url: "https://dhm.gov.np/mfd/api/image/forecast-terminology/" },
  },
  flood: { text: "Shown because unusually high modelled river flow is context for work near rivers and low fields. It is not a flood forecast or a water level." },
  landslide: { text: "Shown as rainfall context only. Sachet has no landslide susceptibility, slope or soil data, so it gives no landslide level." },
  air_quality: {
    text: "The WHO recognises air pollution as a risk factor for diseases such as ischaemic heart disease and stroke. Outdoor work means long hours of breathing outdoor air.",
    source: { title: "WHO global air quality guidelines (2021)", url: "https://www.who.int/publications/i/item/9789240034228" },
  },
  fire: { text: "Fire detection is not connected in this build, so Sachet cannot say whether there are fires nearby." },
  wildlife: { text: "Shown when wildlife-conflict records in Sachet's sources lie near the place. Sachet cannot detect animals or predict where they will go." },
};

/** Plain titles for the field page (shorter than HAZARD_LABEL). */
export const FIELD_TITLE: Record<string, string> = {
  rain: "Rain",
  flood: "Rivers and flooding",
  landslide: "Landslides",
  air_quality: "Air quality",
  fire: "Fire and smoke",
  wildlife: "Wildlife",
};

/** Order of hazards on the field page: the ones that most often affect outdoor work first. */
export const FIELD_ORDER = ["rain", "flood", "landslide", "wildlife", "air_quality", "fire"] as const;
