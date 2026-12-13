/**
 * Unit handling. Providers write units in many spellings ("°C", "C", "μg/m³", "m³/s"). Adapters
 * map them to UCUM codes here, and convert only with the documented factors below. An unknown
 * unit is never guessed: toUcum returns null and validation fails the record.
 */

const PROVIDER_UNIT_TO_UCUM: Record<string, string> = {
  "°C": "Cel",
  C: "Cel",
  Cel: "Cel",
  K: "K",
  "%": "%",
  hPa: "hPa",
  "m/s": "m/s",
  "km/h": "km/h",
  "°": "deg",
  mm: "mm",
  "mm/day": "mm/d",
  "μg/m³": "ug/m3",
  "µg/m³": "ug/m3",
  "ug/m3": "ug/m3",
  "m³/s": "m3/s",
  "MJ/m^2/day": "MJ/m2/d",
  "W/m²": "W/m2",
  EAQI: "{EAQI}",
  ppm: "[ppm]",
  t: "t",
  "tonnes per person": "t/{person}",
  "%_share": "%",
  "grams of CO₂ equivalents per kilowatt-hour": "g/(kW.h)",
};

export function toUcum(providerUnit: string): string | null {
  return PROVIDER_UNIT_TO_UCUM[providerUnit] ?? null;
}

interface Conversion {
  from: string;
  to: string;
  convert: (v: number) => number;
  /** Where the factor comes from, recorded in the record's processing steps */
  basis: string;
}

const CONVERSIONS: Conversion[] = [
  { from: "km/h", to: "m/s", convert: (v) => v / 3.6, basis: "1 km/h = 1/3.6 m/s (exact)" },
  { from: "K", to: "Cel", convert: (v) => v - 273.15, basis: "°C = K − 273.15 (exact, absolute temperatures only)" },
  {
    from: "MJ/m2/d",
    to: "W/m2",
    convert: (v) => (v * 1e6) / 86400,
    basis: "daily mean irradiance: 1 MJ/m²/day = 1e6 J / 86,400 s = 11.574 W/m² (exact)",
  },
  { from: "mm/d", to: "mm", convert: (v) => v, basis: "a daily total in mm/day equals mm for that day" },
];

export interface Converted {
  value: number | null;
  unit: string;
  step?: string;
}

/** Converts a value between UCUM units, or returns it unchanged when the units already match. */
export function convert(value: number | null, from: string, to: string): Converted {
  if (from === to) return { value, unit: to };
  const c = CONVERSIONS.find((x) => x.from === from && x.to === to);
  if (!c) throw new Error(`No documented conversion from ${from} to ${to}`);
  return { value: value === null ? null : round(c.convert(value), 4), unit: to, step: `converted ${from} → ${to}: ${c.basis}` };
}

export function round(v: number, digits = 2): number {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}
