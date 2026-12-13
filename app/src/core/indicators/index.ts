import type { DataKind } from "../data-kinds";

/**
 * Shared indicator catalogue (docs/architecture.md). Topics reference indicators by code and
 * never redefine them. These are definitions only: no values live here.
 */
export type IndicatorCategory = "temperature" | "precipitation" | "air" | "wind" | "radiation" | "hazard";

export interface IndicatorDefinition {
  code: string;
  name: string;
  /** UCUM unit code */
  unit: string;
  /** Unit as shown to people */
  unitLabel: string;
  category: IndicatorCategory;
  kinds: DataKind[];
  sources: string[];
  explanation: string;
}

export const INDICATOR_CATEGORIES: Record<IndicatorCategory, string> = {
  temperature: "Temperature",
  precipitation: "Precipitation",
  air: "Air quality",
  wind: "Wind",
  radiation: "Solar radiation",
  hazard: "Hazards",
};

export const INDICATORS: IndicatorDefinition[] = [
  {
    code: "temperature_2m",
    name: "Air temperature at 2 m",
    unit: "Cel",
    unitLabel: "°C",
    category: "temperature",
    kinds: ["modelled", "forecast"],
    sources: ["open-meteo", "nasa-power"],
    explanation: "Air temperature two metres above ground. Model grid values, not a thermometer at your address.",
  },
  {
    code: "temperature_anomaly",
    name: "Temperature anomaly vs baseline",
    unit: "K",
    unitLabel: "°C vs baseline",
    category: "temperature",
    kinds: ["modelled", "historical"],
    sources: ["nasa-power", "noaa-ncei"],
    explanation: "Difference from the average of a named baseline period. Meaningless without the baseline shown.",
  },
  {
    code: "precipitation_sum",
    name: "Precipitation total",
    unit: "mm",
    unitLabel: "mm",
    category: "precipitation",
    kinds: ["modelled", "forecast", "historical"],
    sources: ["open-meteo", "nasa-power", "noaa-ncei"],
    explanation: "Rain and melted snow over a period. Model values smooth out local downpours.",
  },
  {
    code: "relative_humidity_2m",
    name: "Relative humidity at 2 m",
    unit: "%",
    unitLabel: "%",
    category: "precipitation",
    kinds: ["modelled", "forecast"],
    sources: ["open-meteo", "nasa-power"],
    explanation: "Water vapour in the air as a share of what the air could hold at that temperature.",
  },
  {
    code: "pm25",
    name: "Fine particulate matter (PM2.5)",
    unit: "ug/m3",
    unitLabel: "µg/m³",
    category: "air",
    kinds: ["observed"],
    sources: ["openaq"],
    explanation: "Particles smaller than 2.5 µm. Station readings; low-cost sensors are flagged.",
  },
  {
    code: "pm10",
    name: "Coarse particulate matter (PM10)",
    unit: "ug/m3",
    unitLabel: "µg/m³",
    category: "air",
    kinds: ["observed"],
    sources: ["openaq"],
    explanation: "Particles smaller than 10 µm, including dust and pollen.",
  },
  {
    code: "no2",
    name: "Nitrogen dioxide",
    unit: "ug/m3",
    unitLabel: "µg/m³",
    category: "air",
    kinds: ["observed"],
    sources: ["openaq"],
    explanation: "A traffic and combustion pollutant. Varies sharply street by street.",
  },
  {
    code: "wind_speed_10m",
    name: "Wind speed at 10 m",
    unit: "m/s",
    unitLabel: "m/s",
    category: "wind",
    kinds: ["modelled", "forecast"],
    sources: ["open-meteo", "nasa-power"],
    explanation: "Wind ten metres above ground. Terrain and buildings change it locally.",
  },
  {
    code: "shortwave_radiation",
    name: "Solar radiation (shortwave)",
    unit: "W/m2",
    unitLabel: "W/m²",
    category: "radiation",
    kinds: ["modelled"],
    sources: ["nasa-power", "open-meteo"],
    explanation: "Sunlight energy reaching the ground. Used for solar and crop planning.",
  },
  {
    code: "active_fire_count",
    name: "Active fire detections",
    unit: "{count}",
    unitLabel: "detections",
    category: "hazard",
    kinds: ["observed"],
    sources: ["nasa-firms"],
    explanation: "Satellite hotspots. A detection is a heat signal, not a confirmed wildfire.",
  },
];

export function getIndicator(code: string): IndicatorDefinition | undefined {
  return INDICATORS.find((i) => i.code === code);
}
