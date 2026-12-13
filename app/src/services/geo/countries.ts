import boundaries from "@/data/ne-110m-countries.json";
import { bboxOf, pointInGeometry, type BBox, type Geometry } from "./geometry";

/**
 * Country boundaries: Natural Earth Admin 0, 1:110m (public domain), trimmed to iso3, name and
 * continent with coordinates rounded to 0.01°. Codes are ISO 3166-1 alpha-3, with Natural
 * Earth's ADM0_A3 where ISO is undefined (France, Norway, Kosovo, Somaliland, N. Cyprus).
 * At this scale small island states are missing and borders are generalised by several km:
 * fine for choosing a country, not for exact border questions.
 */
export interface CountryFeature {
  type: "Feature";
  properties: { iso3: string; name: string; continent: string };
  geometry: Geometry;
}

export const COUNTRY_BOUNDARIES = boundaries as unknown as { type: "FeatureCollection"; features: CountryFeature[] };
export const BOUNDARY_SOURCE = {
  name: "Natural Earth Admin 0 countries, 1:110m",
  licence: "Public domain",
  url: "https://www.naturalearthdata.com/downloads/110m-cultural-vectors/",
  note: "Generalised boundaries; small islands are missing and borders can be off by several km.",
};

const index: { f: CountryFeature; bbox: BBox }[] = COUNTRY_BOUNDARIES.features.map((f) => ({ f, bbox: bboxOf(f.geometry) }));

/** The country containing a point, or null (ocean, or a territory too small for 1:110m). */
export function countryAt(p: { lat: number; lon: number }): CountryFeature["properties"] | null {
  for (const { f, bbox } of index) {
    if (p.lon < bbox[0] || p.lon > bbox[2] || p.lat < bbox[1] || p.lat > bbox[3]) continue;
    if (pointInGeometry(p, f.geometry)) return f.properties;
  }
  return null;
}

export function countryByCode(iso3: string): (CountryFeature & { bbox: BBox }) | null {
  const hit = index.find((x) => x.f.properties.iso3 === iso3);
  return hit ? { ...hit.f, bbox: hit.bbox } : null;
}

export function countryList(): { iso3: string; name: string }[] {
  return COUNTRY_BOUNDARIES.features.map((f) => ({ iso3: f.properties.iso3, name: f.properties.name })).sort((a, b) => a.name.localeCompare(b.name));
}
