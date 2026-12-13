/**
 * Datasets offered in the historical analytics workspace, with the resolutions each source
 * really supports and the context a reader needs (baseline, method, what the value is).
 * Only operational sources appear; pending indicators are listed on the command center.
 */
export type DatasetScope = "global" | "country" | "point";
export type AnalysisResolution = "daily" | "monthly" | "seasonal" | "annual";

export interface AnalyticsDataset {
  id: string;
  indicator: string;
  scope: DatasetScope;
  label: string;
  /** Resolutions available, the first is the default; "native" means as published */
  resolutions: AnalysisResolution[];
  /** Resolution the provider publishes */
  native: AnalysisResolution;
  /** What the reader is looking at, including baseline and method differences */
  context: string;
  /** Baseline comparisons are offered only where values are not already anomalies */
  allowBaseline: boolean;
}

export const ANALYTICS_DATASETS: AnalyticsDataset[] = [
  {
    id: "gistemp",
    indicator: "global_temperature_anomaly",
    scope: "global",
    label: "Global surface temperature anomaly (NASA GISTEMP v4)",
    resolutions: ["monthly", "annual"],
    native: "monthly",
    context:
      "Monthly global land-ocean mean temperature, expressed as the difference from the 1951–1980 average. Values are anomalies already, so no second baseline is applied. Reports quoting warming 'above pre-industrial' use 1850–1900 and give larger numbers; the two are not interchangeable. The annual view uses NASA's own January–December means.",
    allowBaseline: false,
  },
  {
    id: "co2",
    indicator: "co2_concentration",
    scope: "global",
    label: "Atmospheric CO₂ at Mauna Loa (NOAA GML)",
    resolutions: ["monthly", "seasonal", "annual"],
    native: "monthly",
    context:
      "Monthly mean CO₂ mole fraction in dry air at Mauna Loa, Hawaii, observed since 1958. It follows the global background well, but it is one site. The seasonal cycle (peak in May, low in September–October) is real, so compare the same month across years or use annual means. Annual and seasonal means are computed only from complete sets of months.",
    allowBaseline: true,
  },
  {
    id: "emissions-pc",
    indicator: "co2_emissions_per_capita",
    scope: "country",
    label: "Fossil CO₂ emissions per person (Global Carbon Budget via OWID)",
    resolutions: ["annual"],
    native: "annual",
    context:
      "Annual territorial CO₂ from fossil fuels and industry divided by population. Estimated from energy statistics, not measured. Excludes land-use change and emissions embodied in imports. Per-person values make countries of different sizes comparable.",
    allowBaseline: true,
  },
  {
    id: "emissions-total",
    indicator: "co2_emissions_total",
    scope: "country",
    label: "Annual fossil CO₂ emissions, total (Global Carbon Budget via OWID)",
    resolutions: ["annual"],
    native: "annual",
    context:
      "National totals in tonnes of CO₂ per year. Totals scale with population and economy size, so large countries dominate; use the per-person dataset to compare countries fairly.",
    allowBaseline: true,
  },
  {
    id: "renewables",
    indicator: "renewable_share_electricity",
    scope: "country",
    label: "Renewable share of electricity generation (Ember via OWID)",
    resolutions: ["annual"],
    native: "annual",
    context:
      "Share of electricity generation from solar, wind, hydro, bioenergy, geothermal, wave and tidal. Generation, not consumption; imports and exports are not counted. Ember data from 2000 (1990 for Europe), Energy Institute before.",
    allowBaseline: true,
  },
  {
    id: "intensity",
    indicator: "carbon_intensity_electricity",
    scope: "country",
    label: "Carbon intensity of electricity (Ember via OWID)",
    resolutions: ["annual"],
    native: "annual",
    context: "Lifecycle greenhouse gas emissions per kWh generated, in grams of CO₂-equivalent. Lifecycle values are not comparable with direct-combustion emission factors.",
    allowBaseline: true,
  },
  {
    id: "place-temperature",
    indicator: "temperature_2m",
    scope: "point",
    label: "Daily mean air temperature at the selected place (reanalysis)",
    resolutions: ["daily", "monthly", "seasonal", "annual"],
    native: "daily",
    context:
      "Daily mean 2 m air temperature for the grid cell nearest the place, from the Open-Meteo historical archive (ERA5 family), with NASA POWER (MERRA-2) as the reviewed fallback. Reanalysis is a model reconstruction of past weather constrained by observations, not a station record. Requests are limited to about 3 years.",
    allowBaseline: true,
  },
  {
    id: "place-precipitation",
    indicator: "precipitation_sum",
    scope: "point",
    label: "Daily precipitation at the selected place (reanalysis)",
    resolutions: ["daily", "monthly", "seasonal", "annual"],
    native: "daily",
    context:
      "Daily precipitation totals for the grid cell nearest the place (Open-Meteo archive, NASA POWER fallback). Model precipitation smooths local downpours; monthly and annual values are sums, computed only when at least 80% of days exist.",
    allowBaseline: true,
  },
];

export const RESOLUTION_TO_AGGREGATE: Record<AnalysisResolution, "none" | "monthly" | "seasonal" | "annual"> = {
  daily: "none",
  monthly: "monthly",
  seasonal: "seasonal",
  annual: "annual",
};
