import type { DataKind } from "@/core/data-kinds";

/**
 * Map layer registry (Prompt 05). One entry per switchable layer on the Geospatial page. Every
 * entry says what the layer shows, what kind of data it is, where it comes from, at what
 * resolution and time, and what it cannot tell you. The tile proxy (/api/tiles) only serves the
 * raster layers listed here, so this file is also the allowlist of upstream tile URLs.
 *
 * Layer facts were checked on 13 Dec 2026: GIBS layers against the GIBS WMTS GetCapabilities
 * document (epsg3857/best), Hansen and JRC tiles by requesting real tiles from their public
 * Google Cloud Storage buckets. See docs/geospatial.md.
 */

export type LayerGroup = "atmosphere" | "climate" | "land" | "water" | "risk";

export const LAYER_GROUPS: { id: LayerGroup; label: string; description: string }[] = [
  { id: "atmosphere", label: "Atmosphere and weather", description: "Temperature, rain, wind, humidity and air quality" },
  { id: "climate", label: "Climate change", description: "Long-term change, emissions and energy" },
  { id: "land", label: "Forest and land", description: "Vegetation, forest loss and land cover" },
  { id: "water", label: "Water", description: "Surface water, soil moisture and floods" },
  { id: "risk", label: "Environmental risk", description: "Screening flags and detections, never confirmed events" },
];

/** How a value was produced. Shown next to the data-kind badge. */
export type ProductType = "satellite_derived" | "model" | "forecast" | "national_statistics" | "satellite_imagery";

export const PRODUCT_LABEL: Record<ProductType, string> = {
  satellite_derived: "Satellite-derived product",
  model: "Model estimate",
  forecast: "Forecast",
  national_statistics: "National statistics",
  satellite_imagery: "Satellite image",
};

export type LegendSpec =
  | { type: "ramp"; stops: { value: number; color: string }[]; unitLabel: string; note?: string }
  | { type: "classes"; items: { label: string; color: string }[]; note?: string }
  /** The provider publishes the legend (GIBS SVG), served through /api/tiles/legend/<id> */
  | { type: "provider"; note?: string }
  | { type: "none"; note: string };

export type Temporal =
  /** One image per day; `lagDays` is how far behind today the newest complete day usually is */
  | { type: "daily"; earliest: string; lagDays: number }
  | { type: "annual"; firstYear: number; lastYear: number }
  | { type: "static"; period: string }
  | { type: "snapshot"; note: string };

interface BaseLayer {
  id: string;
  group: LayerGroup;
  name: string;
  /** One sentence: what the layer shows */
  description: string;
  kind: DataKind;
  product: ProductType;
  /** Registry id in src/core/sources.ts */
  sourceId: string;
  dataset: string;
  attribution: string;
  licence: string;
  resolution: string;
  coverage: string;
  temporal: Temporal;
  legend: LegendSpec;
  /** Always shown in the layer's information panel */
  limitations: string[];
  /** Colour meaning, written so that red never reads as "disaster" or green as "healthy" */
  colourNote?: string;
  defaultOpacity: number;
}

export interface RasterLayer extends BaseLayer {
  render: "raster";
  /** Upstream template with {z}/{x}/{y} and optionally {date}. Only used server-side by /api/tiles. */
  upstream: string;
  /** Highest zoom the provider serves; the map over-zooms beyond it */
  maxNativeZoom: number;
  format: "png" | "jpeg";
  /** Provider legend image (GIBS), proxied */
  legendUpstream?: string;
}

export interface CountryLayer extends BaseLayer {
  render: "country";
  /** Catalogue indicator served by /api/map/countries */
  indicator: string;
}

export interface GridLayer extends BaseLayer {
  render: "grid";
  /** Catalogue indicator served by /api/map/grid */
  indicator: string;
}

export interface PlaceholderLayer extends BaseLayer {
  render: "placeholder";
  /** Why the layer cannot be shown, in plain words */
  reason: string;
}

export type MapLayer = RasterLayer | CountryLayer | GridLayer | PlaceholderLayer;

const GIBS = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best";
const GIBS_ATTR = "Imagery: NASA GIBS / EOSDIS";
const GIBS_LICENCE = "NASA open data (no restrictions on use; credit requested)";
const GRID_RES = "Sample points every 15° of latitude and longitude, each value for one model grid cell (about 1 to 25 km)";
const GRID_LIMIT = [
  "Values exist only at the sample points. Nothing between points is interpolated, so local extremes between points are invisible.",
  "Each point is a model grid cell, not a station reading.",
];

export const MAP_LAYERS: MapLayer[] = [
  // ── Atmosphere and weather ────────────────────────────────────────────────
  {
    id: "grid-temperature",
    group: "atmosphere",
    render: "grid",
    indicator: "temperature_2m",
    name: "Air temperature now",
    description: "Modelled 2 m air temperature at 216 sample points around the globe.",
    kind: "modelled",
    product: "model",
    sourceId: "open-meteo",
    dataset: "Open-Meteo Forecast API, best-match models",
    attribution: "Weather data by Open-Meteo.com (CC BY 4.0)",
    licence: "CC BY 4.0",
    resolution: GRID_RES,
    coverage: "Global, latitudes 52.5° S to 67.5° N",
    temporal: { type: "snapshot", note: "Current value on the model's 15-minute step" },
    legend: {
      type: "ramp",
      unitLabel: "°C",
      stops: [
        { value: -30, color: "#2f4b9a" },
        { value: -10, color: "#4f86c6" },
        { value: 0, color: "#cfe3ef" },
        { value: 15, color: "#f3d9a4" },
        { value: 25, color: "#e8954f" },
        { value: 35, color: "#c4532a" },
        { value: 45, color: "#7a1f12" },
      ],
    },
    colourNote: "Colour shows temperature only. Warm colours do not mean danger.",
    limitations: GRID_LIMIT,
    defaultOpacity: 0.9,
  },
  {
    id: "grid-humidity",
    group: "atmosphere",
    render: "grid",
    indicator: "relative_humidity_2m",
    name: "Relative humidity now",
    description: "Modelled 2 m relative humidity at the same sample points.",
    kind: "modelled",
    product: "model",
    sourceId: "open-meteo",
    dataset: "Open-Meteo Forecast API, best-match models",
    attribution: "Weather data by Open-Meteo.com (CC BY 4.0)",
    licence: "CC BY 4.0",
    resolution: GRID_RES,
    coverage: "Global, latitudes 52.5° S to 67.5° N",
    temporal: { type: "snapshot", note: "Current value on the model's 15-minute step" },
    legend: {
      type: "ramp",
      unitLabel: "%",
      stops: [
        { value: 0, color: "#e8d9b5" },
        { value: 50, color: "#8fc1c9" },
        { value: 100, color: "#1d5c75" },
      ],
    },
    limitations: GRID_LIMIT,
    defaultOpacity: 0.9,
  },
  {
    id: "grid-wind",
    group: "atmosphere",
    render: "grid",
    indicator: "wind_speed_10m",
    name: "Wind speed now",
    description: "Modelled 10 m wind speed at the sample points; the direction is listed for each point.",
    kind: "modelled",
    product: "model",
    sourceId: "open-meteo",
    dataset: "Open-Meteo Forecast API, best-match models",
    attribution: "Weather data by Open-Meteo.com (CC BY 4.0)",
    licence: "CC BY 4.0",
    resolution: GRID_RES,
    coverage: "Global, latitudes 52.5° S to 67.5° N",
    temporal: { type: "snapshot", note: "Current value on the model's 15-minute step" },
    legend: {
      type: "ramp",
      unitLabel: "m/s",
      stops: [
        { value: 0, color: "#e9eeed" },
        { value: 5, color: "#9cc5d6" },
        { value: 10, color: "#3f86a8" },
        { value: 20, color: "#1b3f63" },
      ],
    },
    limitations: [...GRID_LIMIT, "Wind direction is the model's 10 m direction at the same moment."],
    defaultOpacity: 0.9,
  },
  {
    id: "grid-precipitation",
    group: "atmosphere",
    render: "grid",
    indicator: "precipitation_sum",
    name: "Rain today (forecast)",
    description: "Forecast precipitation total for today (UTC day) at the sample points.",
    kind: "forecast",
    product: "forecast",
    sourceId: "open-meteo",
    dataset: "Open-Meteo Forecast API, best-match models",
    attribution: "Weather data by Open-Meteo.com (CC BY 4.0)",
    licence: "CC BY 4.0",
    resolution: GRID_RES,
    coverage: "Global, latitudes 52.5° S to 67.5° N",
    temporal: { type: "snapshot", note: "Today's UTC day total; part of the day may already have passed" },
    legend: {
      type: "ramp",
      unitLabel: "mm",
      stops: [
        { value: 0, color: "#f1f4f3" },
        { value: 5, color: "#a9cbe6" },
        { value: 20, color: "#2f6db0" },
        { value: 50, color: "#1b2f6b" },
      ],
    },
    limitations: [...GRID_LIMIT, "A forecast total, not measured rainfall."],
    defaultOpacity: 0.9,
  },
  {
    id: "grid-pm25",
    group: "atmosphere",
    render: "grid",
    indicator: "pm25",
    name: "Fine particles (PM2.5) today",
    description: "Mean of today's 24 hourly modelled PM2.5 concentrations (CAMS) at the sample points.",
    kind: "modelled",
    product: "model",
    sourceId: "open-meteo-air-quality",
    dataset: "Open-Meteo Air Quality API, CAMS global",
    attribution: "Air quality data by Open-Meteo.com, Copernicus Atmosphere Monitoring Service (CC BY 4.0)",
    licence: "CC BY 4.0",
    resolution: "Sample points every 15°; CAMS global grid about 45 km",
    coverage: "Global, latitudes 52.5° S to 67.5° N",
    temporal: { type: "snapshot", note: "Today's UTC day, mixing analysis hours and forecast hours" },
    legend: {
      type: "ramp",
      unitLabel: "µg/m³",
      stops: [
        { value: 0, color: "#e9eeed" },
        { value: 15, color: "#d9c27a" },
        { value: 37.5, color: "#c8812f" },
        { value: 75, color: "#8e3b2a" },
        { value: 150, color: "#4a1c33" },
      ],
      note: "Ticks at 15, 37.5 and 75 µg/m³ are the WHO 2021 24-hour guideline and interim targets 3 and 1.",
    },
    limitations: [...GRID_LIMIT, "CAMS is a global model at about 45 km; it misses street-level and city-scale peaks."],
    defaultOpacity: 0.9,
  },
  {
    id: "gibs-aod",
    group: "atmosphere",
    render: "raster",
    name: "Aerosol optical depth",
    description: "Haze, smoke and dust in the air column, retrieved from MODIS on Terra and Aqua.",
    kind: "observed",
    product: "satellite_derived",
    sourceId: "nasa-gibs",
    dataset: "MODIS Combined Value-Added Aerosol Optical Depth (MODIS_Combined_Value_Added_AOD)",
    attribution: GIBS_ATTR,
    licence: GIBS_LICENCE,
    resolution: "About 2 km display tiles (GIBS level 6); retrieval grid 10 km",
    coverage: "Global, daytime overpasses, cloud-free areas only",
    temporal: { type: "daily", earliest: "2017-04-19", lagDays: 1 },
    upstream: `${GIBS}/MODIS_Combined_Value_Added_AOD/default/{date}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png`,
    legendUpstream: "https://gibs.earthdata.nasa.gov/legends/MODIS_Combined_Value_Added_AOD_H.svg",
    maxNativeZoom: 6,
    format: "png",
    legend: { type: "provider" },
    limitations: ["Column total, not ground-level concentration.", "Gaps where clouds, bright surfaces or night hide the ground."],
    defaultOpacity: 0.75,
  },
  {
    id: "gibs-imerg",
    group: "atmosphere",
    render: "raster",
    name: "Precipitation rate (IMERG)",
    description: "Satellite precipitation estimate from the GPM constellation (IMERG).",
    kind: "observed",
    product: "satellite_derived",
    sourceId: "nasa-gibs",
    dataset: "GPM IMERG Precipitation Rate (IMERG_Precipitation_Rate)",
    attribution: GIBS_ATTR,
    licence: GIBS_LICENCE,
    resolution: "0.1° (about 10 km), GIBS level 6",
    coverage: "Global, 60° S to 60° N fully",
    temporal: { type: "daily", earliest: "2000-06-01", lagDays: 2 },
    upstream: `${GIBS}/IMERG_Precipitation_Rate/default/{date}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png`,
    legendUpstream: "https://gibs.earthdata.nasa.gov/legends/GPM_Precipitation_Rate_H.svg",
    maxNativeZoom: 6,
    format: "png",
    legend: { type: "provider" },
    limitations: ["An estimate from microwave and infrared sensors, calibrated with gauges later; not a rain-gauge reading.", "Days may have gaps in the GIBS archive."],
    defaultOpacity: 0.75,
  },
  {
    id: "gibs-truecolor",
    group: "atmosphere",
    render: "raster",
    name: "Satellite image (true colour)",
    description: "What the VIIRS sensor on NOAA-20 saw on the chosen day: clouds, smoke, snow and land.",
    kind: "observed",
    product: "satellite_imagery",
    sourceId: "nasa-gibs",
    dataset: "VIIRS NOAA-20 Corrected Reflectance, true colour",
    attribution: GIBS_ATTR,
    licence: GIBS_LICENCE,
    resolution: "250 m (GIBS level 9)",
    coverage: "Global, daytime swaths; gaps between swaths near the equator",
    temporal: { type: "daily", earliest: "2018-01-05", lagDays: 0 },
    upstream: `${GIBS}/VIIRS_NOAA20_CorrectedReflectance_TrueColor/default/{date}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpeg`,
    maxNativeZoom: 9,
    format: "jpeg",
    legend: { type: "none", note: "A picture, not a measurement: colours are what the sensor saw." },
    limitations: ["An image, not a measured value.", "Today's image fills in during the day as passes arrive."],
    defaultOpacity: 1,
  },

  // ── Climate change ────────────────────────────────────────────────────────
  {
    id: "country-co2-per-capita",
    group: "climate",
    render: "country",
    indicator: "co2_emissions_per_capita",
    name: "CO₂ emissions per person",
    description: "Annual fossil CO₂ emissions per person by country.",
    kind: "historical",
    product: "national_statistics",
    sourceId: "owid",
    dataset: "Global Carbon Budget via Our World in Data",
    attribution: "Our World in Data; Global Carbon Budget (CC BY 4.0)",
    licence: "CC BY 4.0",
    resolution: "Country totals (Natural Earth 1:110m boundaries)",
    coverage: "Countries with data; small countries may be invisible at this scale",
    temporal: { type: "annual", firstYear: 1990, lastYear: 2025 },
    legend: {
      type: "ramp",
      unitLabel: "t per person",
      stops: [
        { value: 0, color: "#eef2f0" },
        { value: 2, color: "#cfd9c8" },
        { value: 5, color: "#9fb09a" },
        { value: 10, color: "#5f6f66" },
        { value: 20, color: "#2c3a36" },
      ],
    },
    colourNote: "Darker means more emissions per person; it says nothing about a country's total.",
    limitations: ["Territorial emissions: trade and consumption are not counted.", "Countries without data are hatched grey, not zero."],
    defaultOpacity: 0.8,
  },
  {
    id: "country-renewables",
    group: "climate",
    render: "country",
    indicator: "renewable_share_electricity",
    name: "Renewable share of electricity",
    description: "Share of electricity generated from renewable sources, by country.",
    kind: "historical",
    product: "national_statistics",
    sourceId: "owid",
    dataset: "Ember and Energy Institute via Our World in Data",
    attribution: "Our World in Data; Ember; Energy Institute (CC BY 4.0)",
    licence: "CC BY 4.0",
    resolution: "Country totals (Natural Earth 1:110m boundaries)",
    coverage: "Countries with data",
    temporal: { type: "annual", firstYear: 2000, lastYear: 2025 },
    legend: {
      type: "ramp",
      unitLabel: "%",
      stops: [
        { value: 0, color: "#f2efe6" },
        { value: 25, color: "#c9d9b6" },
        { value: 50, color: "#86b38e" },
        { value: 100, color: "#2b6a5b" },
      ],
    },
    colourNote: "Greener means a larger renewable share of electricity, not a healthier environment overall.",
    limitations: ["Electricity only, not all energy use.", "Large hydropower counts as renewable."],
    defaultOpacity: 0.8,
  },
  {
    id: "country-carbon-intensity",
    group: "climate",
    render: "country",
    indicator: "carbon_intensity_electricity",
    name: "Carbon intensity of electricity",
    description: "Lifecycle grams of CO₂-equivalent per kWh generated, by country.",
    kind: "historical",
    product: "national_statistics",
    sourceId: "owid",
    dataset: "Ember via Our World in Data",
    attribution: "Our World in Data; Ember (CC BY 4.0)",
    licence: "CC BY 4.0",
    resolution: "Country totals (Natural Earth 1:110m boundaries)",
    coverage: "Countries with data",
    temporal: { type: "annual", firstYear: 2000, lastYear: 2025 },
    legend: {
      type: "ramp",
      unitLabel: "g CO₂e/kWh",
      stops: [
        { value: 0, color: "#eef2f0" },
        { value: 200, color: "#d6cdb4" },
        { value: 500, color: "#a88a5c" },
        { value: 900, color: "#5b3b22" },
      ],
    },
    limitations: ["Lifecycle factors are averages per technology.", "Imports and exports of electricity are not counted."],
    defaultOpacity: 0.8,
  },
  {
    id: "gibs-merra2-temp",
    group: "climate",
    render: "raster",
    name: "Monthly air temperature (MERRA-2)",
    description: "Monthly mean 2 m air temperature from NASA's MERRA-2 reanalysis, for comparing months and years.",
    kind: "modelled",
    product: "model",
    sourceId: "nasa-gibs",
    dataset: "MERRA-2 2 m Air Temperature, monthly (MERRA2_2m_Air_Temperature_Monthly)",
    attribution: `${GIBS_ATTR}; MERRA-2, NASA GMAO`,
    licence: GIBS_LICENCE,
    resolution: "0.5° × 0.625° reanalysis grid (about 50 km)",
    coverage: "Global",
    temporal: { type: "daily", earliest: "1980-01-01", lagDays: 60 },
    upstream: `${GIBS}/MERRA2_2m_Air_Temperature_Monthly/default/{month}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png`,
    legendUpstream: "https://gibs.earthdata.nasa.gov/legends/MERRA2_2m_Air_Temperature_Monthly_H.svg",
    maxNativeZoom: 6,
    format: "png",
    legend: { type: "provider", note: "The map shows the month that contains the chosen date." },
    limitations: ["Reanalysis: a model constrained by observations, not a measurement.", "Absolute temperature, not an anomaly; compare the same month across years."],
    defaultOpacity: 0.75,
  },

  // ── Forest and land ───────────────────────────────────────────────────────
  {
    id: "hansen-loss",
    group: "land",
    render: "raster",
    name: "Tree cover loss 2001–2025",
    description: "Where Landsat detected stand-replacing loss of tree cover between 2001 and 2025.",
    kind: "observed",
    product: "satellite_derived",
    sourceId: "hansen-gfc",
    dataset: "Hansen/UMD/Google/USGS/NASA Global Forest Change 2000–2025 v1.13, loss layer",
    attribution: "Hansen/UMD/Google/USGS/NASA Global Forest Change (CC BY 4.0), shown on Global Forest Watch",
    licence: "CC BY 4.0",
    resolution: "30 m Landsat pixels; display tiles to zoom 12",
    coverage: "Global land, 80° N to 60° S",
    temporal: { type: "static", period: "2001–2025 (cumulative)" },
    upstream: "https://storage.googleapis.com/earthenginepartners-hansen/tiles/gfc_v1.13/loss_alpha/{z}/{x}/{y}.png",
    maxNativeZoom: 12,
    format: "png",
    legend: { type: "classes", items: [{ label: "Tree cover loss detected (stronger red = more of the pixel lost)", color: "#ff0000" }] },
    colourNote: "Loss includes harvest in managed plantations, fire and storms, not only deforestation.",
    limitations: [
      "Tree cover loss is not deforestation: it includes plantation harvest, fire and storm damage.",
      "Gain is not shown, so regrowth after loss is invisible.",
      "Method changes over the years make early and late years not strictly comparable.",
    ],
    defaultOpacity: 0.85,
  },
  {
    id: "gibs-ndvi",
    group: "land",
    render: "raster",
    name: "Vegetation greenness (NDVI)",
    description: "Rolling 8-day Normalized Difference Vegetation Index from VIIRS on NOAA-20.",
    kind: "observed",
    product: "satellite_derived",
    sourceId: "nasa-gibs",
    dataset: "VIIRS NOAA-20 NDVI, rolling 8-day (VIIRS_NOAA20_NDVI_8Day)",
    attribution: GIBS_ATTR,
    licence: GIBS_LICENCE,
    resolution: "About 500 m (GIBS level 8)",
    coverage: "Global land",
    temporal: { type: "daily", earliest: "2025-09-22", lagDays: 2 },
    upstream: `${GIBS}/VIIRS_NOAA20_NDVI_8Day/default/{date}/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png`,
    legendUpstream: "https://gibs.earthdata.nasa.gov/legends/MODIS_NDVI_H.svg",
    maxNativeZoom: 8,
    format: "png",
    legend: { type: "provider" },
    colourNote: "Greener means more photosynthetically active vegetation, not a healthier ecosystem.",
    limitations: ["Season drives most change: compare the same time of year.", "Clouds and snow leave gaps."],
    defaultOpacity: 0.8,
  },
  {
    id: "gibs-landcover",
    group: "land",
    render: "raster",
    name: "Land cover type (yearly)",
    description: "Annual MODIS land cover classification (IGBP classes), 2001 to 2024.",
    kind: "observed",
    product: "satellite_derived",
    sourceId: "nasa-gibs",
    dataset: "MODIS Combined L3 IGBP Land Cover Type, annual (MCD12Q1)",
    attribution: GIBS_ATTR,
    licence: GIBS_LICENCE,
    resolution: "500 m",
    coverage: "Global land",
    temporal: { type: "annual", firstYear: 2001, lastYear: 2024 },
    upstream: `${GIBS}/MODIS_Combined_L3_IGBP_Land_Cover_Type_Annual/default/{year}-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png`,
    legendUpstream: "https://gibs.earthdata.nasa.gov/legends/MODIS_IGBP_Land_Cover_Type_H.svg",
    maxNativeZoom: 8,
    format: "png",
    legend: { type: "provider" },
    limitations: ["A classification with known confusion between similar classes (e.g. savannas and grasslands).", "Year-to-year class flips can be classification noise, not real change."],
    defaultOpacity: 0.75,
  },
  {
    id: "gibs-lst",
    group: "land",
    render: "raster",
    name: "Land surface temperature (day)",
    description: "Daytime land surface temperature from MODIS on Aqua: how hot the ground is, not the air.",
    kind: "observed",
    product: "satellite_derived",
    sourceId: "nasa-gibs",
    dataset: "MODIS Aqua Land Surface Temperature, day (MODIS_Aqua_Land_Surface_Temp_Day)",
    attribution: GIBS_ATTR,
    licence: GIBS_LICENCE,
    resolution: "1 km (GIBS level 7)",
    coverage: "Global land, cloud-free areas",
    temporal: { type: "daily", earliest: "2002-07-03", lagDays: 1 },
    upstream: `${GIBS}/MODIS_Aqua_Land_Surface_Temp_Day/default/{date}/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png`,
    legendUpstream: "https://gibs.earthdata.nasa.gov/legends/MODIS_Land_Surface_Temp_H.svg",
    maxNativeZoom: 7,
    format: "png",
    legend: { type: "provider" },
    limitations: ["Surface skin temperature is often much hotter than air temperature in sun.", "Cloudy pixels are empty."],
    defaultOpacity: 0.75,
  },
  {
    id: "fire-firms",
    group: "land",
    render: "placeholder",
    name: "Active fire detections (FIRMS)",
    description: "VIIRS and MODIS thermal anomaly points from NASA FIRMS.",
    kind: "observed",
    product: "satellite_derived",
    sourceId: "nasa-firms",
    dataset: "NASA FIRMS VIIRS/MODIS active fire",
    attribution: "NASA FIRMS",
    licence: "Not verified",
    resolution: "375 m (VIIRS), 1 km (MODIS)",
    coverage: "Global",
    temporal: { type: "daily", earliest: "2012-01-20", lagDays: 0 },
    legend: { type: "none", note: "Not available until a FIRMS MAP_KEY is configured." },
    reason:
      "Needs a free NASA FIRMS MAP_KEY (NASA_FIRMS_MAP_KEY), which is not configured. The GIBS vector fire tiles answered 404 for every tile we tried on 13 Dec 2026, so we do not show them.",
    limitations: ["A thermal anomaly is a heat signal, not a confirmed fire."],
    defaultOpacity: 1,
  },

  // ── Water ─────────────────────────────────────────────────────────────────
  {
    id: "jrc-water-occurrence",
    group: "water",
    render: "raster",
    name: "Surface water occurrence 1984–2021",
    description: "How often each 30 m pixel was water across 38 years of Landsat images.",
    kind: "historical",
    product: "satellite_derived",
    sourceId: "jrc-gsw",
    dataset: "JRC Global Surface Water v1.4 (1984–2021), occurrence",
    attribution: "EC JRC / Google, Global Surface Water (Pekel et al. 2016, Nature)",
    licence: "Free to use with attribution (Copernicus programme data policy)",
    resolution: "30 m Landsat pixels",
    coverage: "Global land and coasts",
    temporal: { type: "static", period: "March 1984 to December 2021" },
    upstream: "https://storage.googleapis.com/global-surface-water/tiles2021/occurrence/{z}/{x}/{y}.png",
    maxNativeZoom: 13,
    format: "png",
    legend: {
      type: "classes",
      items: [
        { label: "Rarely water (a few % of observations)", color: "#f4000a" },
        { label: "Sometimes water", color: "#80007f" },
        { label: "Always water (100%)", color: "#0000ff" },
      ],
      note: "Red to blue: share of valid Landsat observations in which the pixel was water.",
    },
    colourNote: "Red here means rarely wet, not danger.",
    limitations: ["Percent of valid observations; cloud-heavy regions have fewer observations.", "Ends in 2021.", "Oceans and large lakes show as always water; zoom in to see rivers, wetlands and reservoirs."],
    defaultOpacity: 0.85,
  },
  {
    id: "jrc-water-change",
    group: "water",
    render: "raster",
    name: "Surface water change (1984–99 vs 2000–21)",
    description: "Change in water occurrence intensity between the two epochs.",
    kind: "historical",
    product: "satellite_derived",
    sourceId: "jrc-gsw",
    dataset: "JRC Global Surface Water v1.4, occurrence change intensity",
    attribution: "EC JRC / Google, Global Surface Water (Pekel et al. 2016, Nature)",
    licence: "Free to use with attribution (Copernicus programme data policy)",
    resolution: "30 m Landsat pixels",
    coverage: "Global land and coasts",
    temporal: { type: "static", period: "1984–1999 compared with 2000–2021" },
    upstream: "https://storage.googleapis.com/global-surface-water/tiles2021/change/{z}/{x}/{y}.png",
    maxNativeZoom: 13,
    format: "png",
    legend: {
      type: "classes",
      items: [
        { label: "Water occurrence increased", color: "#00ff00" },
        { label: "Water occurrence decreased", color: "#ff0000" },
        { label: "No change or no comparison (dark/none)", color: "#000000" },
      ],
      note: "Stronger colour = larger change.",
    },
    colourNote: "A decrease can be a drained marsh, a new dam's downstream reach, or a drier period; the layer does not say why.",
    limitations: ["Compares two long epochs; it does not show single years.", "Cause of change is not identified."],
    defaultOpacity: 0.85,
  },
  {
    id: "gibs-soil-moisture",
    group: "water",
    render: "raster",
    name: "Root-zone soil moisture (drought signal)",
    description: "SMAP Level 4 root-zone soil moisture: satellite observations merged into a land model.",
    kind: "modelled",
    product: "model",
    sourceId: "nasa-gibs",
    dataset: "SMAP L4 Analyzed Root Zone Soil Moisture (SMAP_L4_Analyzed_Root_Zone_Soil_Moisture)",
    attribution: GIBS_ATTR,
    licence: GIBS_LICENCE,
    resolution: "9 km",
    coverage: "Global land (no frozen soils)",
    temporal: { type: "daily", earliest: "2015-03-31", lagDays: 3 },
    upstream: `${GIBS}/SMAP_L4_Analyzed_Root_Zone_Soil_Moisture/default/{date}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png`,
    legendUpstream: "https://gibs.earthdata.nasa.gov/legends/SMAP_Analyzed_Soil_Moisture_H.svg",
    maxNativeZoom: 6,
    format: "png",
    legend: { type: "provider" },
    limitations: ["Absolute moisture, not an anomaly: dry colours in deserts are normal.", "Model value-added product, not a direct measurement."],
    defaultOpacity: 0.75,
  },
  {
    id: "gibs-flood",
    group: "risk",
    render: "raster",
    name: "Flood water detected (3-day)",
    description: "MODIS near-real-time flood product: water seen where there is usually none, over a 3-day window.",
    kind: "observed",
    product: "satellite_derived",
    sourceId: "nasa-gibs",
    dataset: "MODIS Combined Flood, 3-day composite (MCDWD)",
    attribution: GIBS_ATTR,
    licence: GIBS_LICENCE,
    resolution: "250 m (GIBS level 9)",
    coverage: "Global land, cloud-free days",
    temporal: { type: "daily", earliest: "2021-01-01", lagDays: 0 },
    upstream: `${GIBS}/MODIS_Combined_Flood_3-Day/default/{date}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.png`,
    legendUpstream: "https://gibs.earthdata.nasa.gov/legends/MODIS_Flood_H.svg",
    maxNativeZoom: 9,
    format: "png",
    legend: { type: "provider" },
    colourNote: "An algorithmic detection of unusual surface water; it is not a confirmed flood report.",
    limitations: ["Cloud and terrain shadows cause false detections and gaps.", "Not a flood warning or a damage assessment."],
    defaultOpacity: 0.9,
  },
  {
    id: "deforestation-alerts",
    group: "risk",
    render: "placeholder",
    name: "Deforestation alerts (GLAD/RADD)",
    description: "Weekly forest disturbance alerts from Global Forest Watch.",
    kind: "observed",
    product: "satellite_derived",
    sourceId: "global-forest-watch",
    dataset: "GFW integrated deforestation alerts",
    attribution: "Global Forest Watch, World Resources Institute",
    licence: "CC BY 4.0",
    resolution: "10 to 30 m",
    coverage: "Tropics",
    temporal: { type: "daily", earliest: "2019-01-01", lagDays: 7 },
    legend: { type: "none", note: "Not available without a GFW API key." },
    reason: "The Global Forest Watch Data API needs an account and API key (GFW_API_KEY), which is not configured.",
    limitations: ["Alerts are unconfirmed detections."],
    defaultOpacity: 1,
  },
  {
    id: "sentinel-imagery",
    group: "land",
    render: "placeholder",
    name: "Sentinel-2 imagery (Copernicus)",
    description: "10 m Sentinel-2 imagery through the Copernicus Data Space Ecosystem.",
    kind: "observed",
    product: "satellite_imagery",
    sourceId: "copernicus-cds",
    dataset: "Copernicus Sentinel-2 L2A",
    attribution: "Contains modified Copernicus Sentinel data",
    licence: "Free and open (Copernicus data policy)",
    resolution: "10 m",
    coverage: "Global land, every 5 days",
    temporal: { type: "daily", earliest: "2015-06-23", lagDays: 1 },
    legend: { type: "none", note: "Not available without a Copernicus account." },
    reason: "Copernicus Data Space tile services need an account and OAuth client, which this project does not have yet. Landsat-based layers (Hansen, JRC) cover 30 m detail instead.",
    limitations: [],
    defaultOpacity: 1,
  },
];

export function getMapLayer(id: string): MapLayer | undefined {
  return MAP_LAYERS.find((l) => l.id === id);
}

/** Layers for an indicator, so a dashboard indicator can open its map view. */
export function layersForIndicator(code: string): MapLayer[] {
  return MAP_LAYERS.filter((l) => (l.render === "country" || l.render === "grid") && l.indicator === code);
}

const pad = (n: number) => String(n).padStart(2, "0");
export function ymd(d: Date): string {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Newest date we expect the layer to have, given its typical lag. */
export function latestDate(layer: MapLayer, now = new Date()): string | null {
  const t = layer.temporal;
  if (t.type === "daily") {
    const d = new Date(now);
    d.setUTCDate(d.getUTCDate() - Math.max(t.lagDays, 1));
    if (layer.id === "gibs-merra2-temp") d.setUTCDate(1);
    return ymd(d);
  }
  if (t.type === "annual") return String(t.lastYear);
  return null;
}

/** Fills the upstream template for one tile. Returns null if the date does not fit the layer. */
export function upstreamTileUrl(layer: RasterLayer, z: number, x: number, y: number, date?: string): string | null {
  let url = layer.upstream.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y));
  const t = layer.temporal;
  if (url.includes("{date}") || url.includes("{month}")) {
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || t.type !== "daily") return null;
    if (date < t.earliest) return null;
    url = url.replace("{date}", date).replace("{month}", `${date.slice(0, 7)}-01`);
  } else if (url.includes("{year}")) {
    if (!date || t.type !== "annual") return null;
    const yr = Number(date.slice(0, 4));
    if (!Number.isInteger(yr) || yr < t.firstYear || yr > t.lastYear) return null;
    url = url.replace("{year}", String(yr));
  }
  return url;
}
