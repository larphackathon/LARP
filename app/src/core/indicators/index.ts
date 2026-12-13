import type { DataKind } from "../data-kinds";

/**
 * Shared indicator catalogue (docs/architecture.md). Topics reference indicators by code and
 * never redefine them. Definitions only: no values live here.
 *
 * `status` says whether at least one operational adapter supplies the indicator today.
 * `availability` says what kind of time series it is, so nothing is presented as real-time
 * when it is a yearly dataset or a model output.
 */
export type IndicatorFamily = "atmospheric" | "climate_change" | "environmental" | "energy";
export type IndicatorCategory =
  | "temperature"
  | "precipitation"
  | "humidity"
  | "pressure"
  | "air"
  | "wind"
  | "radiation"
  | "greenhouse"
  | "emissions"
  | "water"
  | "land"
  | "hazard"
  | "biodiversity"
  | "energy";

export type Availability =
  /** model output refreshed several times a day (Open-Meteo "current", CAMS) */
  | "near_real_time_model"
  /** station or satellite observations within hours */
  | "near_real_time_observation"
  /** dataset republished on a schedule: monthly, yearly */
  | "periodic"
  /** archived record of the past */
  | "historical_record"
  /** model prediction of the future */
  | "forecast";

export interface IndicatorDefinition {
  code: string;
  name: string;
  /** UCUM unit code */
  unit: string;
  /** Unit as shown to people */
  unitLabel: string;
  family: IndicatorFamily;
  category: IndicatorCategory;
  kinds: DataKind[];
  /** Source ids from core/sources.ts, preferred first */
  sources: string[];
  availability: Availability[];
  status: "operational" | "pending";
  /** Physically plausible bounds used by validation. Outside = fail, never silently clipped */
  plausibleRange?: [number, number];
  explanation: string;
  /** Why it is pending, when it is */
  pendingReason?: string;
}

export const INDICATOR_FAMILIES: Record<IndicatorFamily, string> = {
  atmospheric: "Atmospheric",
  climate_change: "Climate change",
  environmental: "Environmental",
  energy: "Energy and sustainability",
};

export const INDICATOR_CATEGORIES: Record<IndicatorCategory, string> = {
  temperature: "Temperature",
  precipitation: "Precipitation",
  humidity: "Humidity",
  pressure: "Pressure",
  air: "Air quality",
  wind: "Wind",
  radiation: "Solar radiation",
  greenhouse: "Greenhouse gases",
  emissions: "Emissions",
  water: "Water",
  land: "Land and forests",
  hazard: "Hazards",
  biodiversity: "Biodiversity",
  energy: "Energy",
};

export const INDICATORS: IndicatorDefinition[] = [
  // ── Atmospheric ────────────────────────────────────────────────────────────
  {
    code: "temperature_2m",
    name: "Air temperature at 2 m",
    unit: "Cel",
    unitLabel: "°C",
    family: "atmospheric",
    category: "temperature",
    kinds: ["modelled", "forecast"],
    sources: ["open-meteo", "open-meteo-archive", "nasa-power"],
    availability: ["near_real_time_model", "historical_record", "forecast"],
    status: "operational",
    plausibleRange: [-90, 60],
    explanation: "Air temperature two metres above ground. Model grid values, not a thermometer at your address.",
  },
  {
    code: "temperature_2m_max",
    name: "Daily maximum temperature",
    unit: "Cel",
    unitLabel: "°C",
    family: "atmospheric",
    category: "temperature",
    kinds: ["forecast"],
    sources: ["open-meteo"],
    availability: ["forecast"],
    status: "operational",
    plausibleRange: [-90, 60],
    explanation: "Highest 2 m temperature of the day in the forecast model.",
  },
  {
    code: "temperature_2m_min",
    name: "Daily minimum temperature",
    unit: "Cel",
    unitLabel: "°C",
    family: "atmospheric",
    category: "temperature",
    kinds: ["forecast"],
    sources: ["open-meteo"],
    availability: ["forecast"],
    status: "operational",
    plausibleRange: [-90, 60],
    explanation: "Lowest 2 m temperature of the day in the forecast model.",
  },
  {
    code: "relative_humidity_2m",
    name: "Relative humidity at 2 m",
    unit: "%",
    unitLabel: "%",
    family: "atmospheric",
    category: "humidity",
    kinds: ["modelled"],
    sources: ["open-meteo", "nasa-power"],
    availability: ["near_real_time_model", "historical_record"],
    status: "operational",
    plausibleRange: [0, 100],
    explanation: "Water vapour in the air as a share of what the air could hold at that temperature.",
  },
  {
    code: "surface_pressure",
    name: "Surface air pressure",
    unit: "hPa",
    unitLabel: "hPa",
    family: "atmospheric",
    category: "pressure",
    kinds: ["modelled"],
    sources: ["open-meteo"],
    availability: ["near_real_time_model"],
    status: "operational",
    plausibleRange: [300, 1100],
    explanation: "Pressure at the ground, not reduced to sea level, so it falls with altitude.",
  },
  {
    code: "wind_speed_10m",
    name: "Wind speed at 10 m",
    unit: "m/s",
    unitLabel: "m/s",
    family: "atmospheric",
    category: "wind",
    kinds: ["modelled"],
    sources: ["open-meteo"],
    availability: ["near_real_time_model"],
    status: "operational",
    plausibleRange: [0, 120],
    explanation: "Wind ten metres above ground. Terrain and buildings change it locally.",
  },
  {
    code: "wind_speed_2m",
    name: "Wind speed at 2 m",
    unit: "m/s",
    unitLabel: "m/s",
    family: "atmospheric",
    category: "wind",
    kinds: ["modelled"],
    sources: ["nasa-power"],
    availability: ["historical_record"],
    status: "operational",
    plausibleRange: [0, 120],
    explanation:
      "Wind two metres above ground (NASA POWER). Not comparable with 10 m wind: wind is slower near the ground.",
  },
  {
    code: "wind_direction_10m",
    name: "Wind direction at 10 m",
    unit: "deg",
    unitLabel: "°",
    family: "atmospheric",
    category: "wind",
    kinds: ["modelled"],
    sources: ["open-meteo"],
    availability: ["near_real_time_model"],
    status: "operational",
    plausibleRange: [0, 360],
    explanation: "Direction the wind blows from, in degrees clockwise from north.",
  },
  {
    code: "precipitation_sum",
    name: "Precipitation total",
    unit: "mm",
    unitLabel: "mm",
    family: "atmospheric",
    category: "precipitation",
    kinds: ["modelled", "forecast"],
    sources: ["open-meteo", "open-meteo-archive", "nasa-power"],
    availability: ["near_real_time_model", "historical_record", "forecast"],
    status: "operational",
    plausibleRange: [0, 2000],
    explanation: "Rain and melted snow over a period. Model values smooth out local downpours.",
  },
  {
    code: "pm25",
    name: "Fine particulate matter (PM2.5)",
    unit: "ug/m3",
    unitLabel: "µg/m³",
    family: "atmospheric",
    category: "air",
    kinds: ["observed", "modelled"],
    sources: ["openaq", "open-meteo-air-quality"],
    availability: ["near_real_time_observation", "near_real_time_model"],
    status: "operational",
    plausibleRange: [0, 2000],
    explanation:
      "Particles smaller than 2.5 µm. OpenAQ gives station readings (observed); CAMS via Open-Meteo gives a ~45 km model estimate (modelled). They are never mixed.",
  },
  {
    code: "pm10",
    name: "Coarse particulate matter (PM10)",
    unit: "ug/m3",
    unitLabel: "µg/m³",
    family: "atmospheric",
    category: "air",
    kinds: ["observed", "modelled"],
    sources: ["openaq", "open-meteo-air-quality"],
    availability: ["near_real_time_observation", "near_real_time_model"],
    status: "operational",
    plausibleRange: [0, 5000],
    explanation: "Particles smaller than 10 µm, including dust and pollen.",
  },
  {
    code: "no2",
    name: "Nitrogen dioxide",
    unit: "ug/m3",
    unitLabel: "µg/m³",
    family: "atmospheric",
    category: "air",
    kinds: ["observed", "modelled"],
    sources: ["openaq", "open-meteo-air-quality"],
    availability: ["near_real_time_observation", "near_real_time_model"],
    status: "operational",
    plausibleRange: [0, 2000],
    explanation: "A traffic and combustion pollutant. Varies sharply street by street, which a 45 km model cannot show.",
  },
  {
    code: "o3",
    name: "Ozone (ground level)",
    unit: "ug/m3",
    unitLabel: "µg/m³",
    family: "atmospheric",
    category: "air",
    kinds: ["observed", "modelled"],
    sources: ["openaq", "open-meteo-air-quality"],
    availability: ["near_real_time_observation", "near_real_time_model"],
    status: "operational",
    plausibleRange: [0, 1000],
    explanation: "Ground-level ozone forms from other pollutants in sunlight.",
  },
  {
    code: "european_aqi",
    name: "European Air Quality Index",
    unit: "{EAQI}",
    unitLabel: "EAQI",
    family: "atmospheric",
    category: "air",
    kinds: ["modelled"],
    sources: ["open-meteo-air-quality"],
    availability: ["near_real_time_model"],
    status: "operational",
    plausibleRange: [0, 500],
    explanation:
      "Index computed by Open-Meteo from CAMS model concentrations using the European scale. Not an official national index.",
  },
  {
    code: "shortwave_radiation",
    name: "Solar radiation (daily mean)",
    unit: "W/m2",
    unitLabel: "W/m²",
    family: "atmospheric",
    category: "radiation",
    kinds: ["modelled"],
    sources: ["nasa-power"],
    availability: ["historical_record"],
    status: "operational",
    plausibleRange: [0, 500],
    explanation: "All-sky sunlight reaching the ground, averaged over the day. Arrives about a week later than temperature.",
  },

  // ── Climate change ─────────────────────────────────────────────────────────
  {
    code: "global_temperature_anomaly",
    name: "Global surface temperature anomaly",
    unit: "K",
    unitLabel: "°C vs 1951–1980",
    family: "climate_change",
    category: "temperature",
    kinds: ["historical"],
    sources: ["nasa-gistemp"],
    availability: ["periodic", "historical_record"],
    status: "operational",
    plausibleRange: [-3, 5],
    explanation:
      "Global land-ocean mean difference from the 1951–1980 average (GISTEMP v4). Not comparable with anomalies on a pre-industrial baseline.",
  },
  {
    code: "temperature_anomaly",
    name: "Local temperature anomaly vs baseline",
    unit: "K",
    unitLabel: "°C vs baseline",
    family: "climate_change",
    category: "temperature",
    kinds: ["modelled"],
    sources: ["nasa-power"],
    availability: ["historical_record"],
    status: "pending",
    pendingReason: "Needs a reviewed baseline method (period, gap handling) before we compute it.",
    explanation: "Difference from the average of a named baseline period. Meaningless without the baseline shown.",
  },
  {
    code: "co2_concentration",
    name: "Atmospheric CO₂ (Mauna Loa)",
    unit: "[ppm]",
    unitLabel: "ppm",
    family: "climate_change",
    category: "greenhouse",
    kinds: ["observed"],
    sources: ["noaa-gml-co2"],
    availability: ["periodic", "historical_record"],
    status: "operational",
    plausibleRange: [250, 600],
    explanation: "Monthly mean CO₂ mole fraction in dry air at Mauna Loa, Hawaii. One remote site that tracks the global background.",
  },
  {
    code: "co2_emissions_total",
    name: "Annual fossil CO₂ emissions",
    unit: "t",
    unitLabel: "t CO₂",
    family: "climate_change",
    category: "emissions",
    kinds: ["historical"],
    sources: ["owid"],
    availability: ["periodic", "historical_record"],
    status: "operational",
    plausibleRange: [0, 5e10],
    explanation:
      "Territorial CO₂ from fossil fuels and industry, excluding land-use change (Global Carbon Budget via Our World in Data). Estimated from energy statistics, not measured.",
  },
  {
    code: "co2_emissions_per_capita",
    name: "Fossil CO₂ emissions per person",
    unit: "t/{person}",
    unitLabel: "t CO₂ per person",
    family: "climate_change",
    category: "emissions",
    kinds: ["historical"],
    sources: ["owid"],
    availability: ["periodic", "historical_record"],
    status: "operational",
    plausibleRange: [0, 100],
    explanation: "Annual territorial fossil CO₂ divided by population (Global Carbon Budget and population estimates via OWID).",
  },
  {
    code: "extreme_heat_days",
    name: "Extreme heat days",
    unit: "d",
    unitLabel: "days",
    family: "climate_change",
    category: "hazard",
    kinds: ["modelled"],
    sources: ["nasa-power", "open-meteo-archive"],
    availability: ["historical_record"],
    status: "pending",
    pendingReason: "Needs an agreed threshold definition (absolute or percentile) and review.",
    explanation: "Days above a heat threshold. The threshold must be stated with the value.",
  },

  // ── Environmental ──────────────────────────────────────────────────────────
  {
    code: "river_discharge",
    name: "River discharge (simulated)",
    unit: "m3/s",
    unitLabel: "m³/s",
    family: "environmental",
    category: "water",
    kinds: ["modelled", "forecast"],
    sources: ["open-meteo-flood"],
    availability: ["historical_record", "forecast"],
    status: "operational",
    plausibleRange: [0, 400000],
    explanation:
      "GloFAS hydrological model at ~5 km. The nearest modelled river cell may not be the river you mean; it is a simulation, not a gauge.",
  },
  {
    code: "terrestrial_water_storage_anomaly",
    name: "Terrestrial water storage anomaly",
    unit: "cm",
    unitLabel: "cm water equivalent",
    family: "environmental",
    category: "water",
    kinds: ["observed"],
    sources: ["nasa-grace"],
    availability: ["periodic"],
    status: "pending",
    pendingReason: "GRACE-FO grids are netCDF files behind Earthdata Login; needs a batch job (Phase 7).",
    explanation: "Monthly change in all water stored on and under land, at about 300 km effective resolution.",
  },
  {
    code: "surface_water_extent",
    name: "Surface water extent",
    unit: "km2",
    unitLabel: "km²",
    family: "environmental",
    category: "water",
    kinds: ["observed"],
    sources: ["earth-engine"],
    availability: ["periodic"],
    status: "pending",
    pendingReason: "JRC Global Surface Water is served through Earth Engine; batch job only (decision 011).",
    explanation: "Area covered by open water, mapped from Landsat imagery.",
  },
  {
    code: "tree_cover_loss",
    name: "Tree cover loss",
    unit: "har",
    unitLabel: "ha",
    family: "environmental",
    category: "land",
    kinds: ["observed"],
    sources: ["global-forest-watch"],
    availability: ["periodic"],
    status: "pending",
    pendingReason: "Global Forest Watch Data API needs an account and API key.",
    explanation: "Annual stand-replacing loss of tree cover from Landsat (UMD/Hansen). Loss is not the same as deforestation.",
  },
  {
    code: "land_cover_change",
    name: "Land-use and land-cover change",
    unit: "%",
    unitLabel: "% of area",
    family: "environmental",
    category: "land",
    kinds: ["observed"],
    sources: ["copernicus-cds", "earth-engine"],
    availability: ["periodic"],
    status: "pending",
    pendingReason: "Land-cover maps are large rasters; batch job only (Phase 7).",
    explanation: "Change in land-cover classes between two maps. Classification errors matter as much as the change.",
  },
  {
    code: "active_fire_count",
    name: "Active fire detections",
    unit: "{count}",
    unitLabel: "detections",
    family: "environmental",
    category: "hazard",
    kinds: ["observed"],
    sources: ["nasa-firms"],
    availability: ["near_real_time_observation"],
    status: "pending",
    pendingReason: "NASA FIRMS needs a free MAP_KEY, requested by email; not configured.",
    explanation: "Satellite hotspots. A detection is a heat signal, not a confirmed wildfire.",
  },
  {
    code: "drought_index",
    name: "Drought index (SPEI)",
    unit: "1",
    unitLabel: "index",
    family: "environmental",
    category: "hazard",
    kinds: ["modelled"],
    sources: ["copernicus-cds"],
    availability: ["periodic"],
    status: "pending",
    pendingReason: "Copernicus CDS drought indicators need an account, a key and a batch job.",
    explanation: "Standardised precipitation-evapotranspiration index. Negative values mean drier than usual.",
  },
  {
    code: "biodiversity_observations",
    name: "Biodiversity observations",
    unit: "{count}",
    unitLabel: "records",
    family: "environmental",
    category: "biodiversity",
    kinds: ["observed"],
    sources: [],
    availability: ["periodic"],
    status: "pending",
    pendingReason: "No biodiversity dataset has been researched or approved yet.",
    explanation: "Species occurrence records. Counts reflect where people look as much as what lives there.",
  },

  // ── Energy and sustainability ──────────────────────────────────────────────
  {
    code: "renewable_share_electricity",
    name: "Renewable share of electricity",
    unit: "%",
    unitLabel: "% of generation",
    family: "energy",
    category: "energy",
    kinds: ["historical"],
    sources: ["owid"],
    availability: ["periodic", "historical_record"],
    status: "operational",
    plausibleRange: [0, 100],
    explanation:
      "Share of electricity generation from solar, wind, hydro, bioenergy, geothermal, wave and tidal (Ember via Our World in Data). Generation, not consumption.",
  },
  {
    code: "carbon_intensity_electricity",
    name: "Carbon intensity of electricity",
    unit: "g/(kW.h)",
    unitLabel: "g CO₂e/kWh",
    family: "energy",
    category: "energy",
    kinds: ["historical"],
    sources: ["owid"],
    availability: ["periodic", "historical_record"],
    status: "operational",
    plausibleRange: [0, 1500],
    explanation: "Lifecycle greenhouse gases per kWh generated (Ember via OWID). Lifecycle, so not comparable with direct-emission factors.",
  },
  {
    code: "primary_energy_per_capita",
    name: "Primary energy consumption per person",
    unit: "kW.h/{person}",
    unitLabel: "kWh per person",
    family: "energy",
    category: "energy",
    kinds: ["historical"],
    sources: ["owid"],
    availability: ["periodic"],
    status: "pending",
    pendingReason: "OWID energy chart not yet tested with a real request.",
    explanation: "Total primary energy used per person per year.",
  },
];

export function getIndicator(code: string): IndicatorDefinition | undefined {
  return INDICATORS.find((i) => i.code === code);
}

export const INDICATOR_CODES = INDICATORS.map((i) => i.code);
