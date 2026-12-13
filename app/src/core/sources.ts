import type { DataKind } from "./data-kinds";
import { INDICATORS } from "./indicators";

/**
 * Data source registry. Static facts were checked on each provider's own pages on 12 and 13 Dec
 * 2026 (docs/data-sources.md), and every source marked "operational" answered one real request on
 * 13 Dec 2026 (test/fixtures/README.md). Runtime health (last successful retrieval, failures,
 * circuit state) is not stored here: /api/sources joins it in from the server's health monitor.
 *
 * This registry is what the AI assistant will later read to know which sources exist and how far
 * to trust them, so every field says what is true today, not what is planned.
 */
export type SourceCategory =
  | "weather"
  | "climate_reanalysis"
  | "climate_record"
  | "air_quality"
  | "greenhouse_gases"
  | "emissions_energy"
  | "hydrology"
  | "land_forest"
  | "fire"
  | "earth_observation"
  | "geocoding";

export type IntegrationStatus =
  /** adapter built, tested against a recorded real response, live request succeeded */
  | "operational"
  /** adapter placeholder: needs a key or account the project does not have */
  | "credentials_required"
  /** heavy source: will run as a scheduled batch job, never in a page request (decision 011) */
  | "batch_only"
  /** researched, not integrated (regional only, licence or scope reasons) */
  | "not_integrated";

/** Legacy alias kept for components written in Prompt 02. Runtime state comes from /api/sources. */
export type ConnectionState = "not_connected" | "connected" | "degraded" | "down";

export interface SourceInfo {
  id: string;
  name: string;
  provider: string;
  category: SourceCategory;
  gives: string;
  kinds: DataKind[];
  /** Human description of authentication */
  auth: string;
  /** Server env var holding the credential, if any. Never NEXT_PUBLIC_ */
  authEnvVar?: string;
  limits: string;
  licence: string;
  /** Text shown wherever the source's values appear */
  attribution: string;
  attributionUrl: string;
  coverage: string;
  /** Human-readable update cadence */
  updateFrequency: string;
  /** Cache TTL in seconds, set from the update frequency (CLAUDE.md data-adapter rules) */
  cacheTtlSeconds: number;
  docsUrl: string;
  termsUrl: string;
  plannedPhase: number;
  mode: "live" | "batch";
  integration: IntegrationStatus;
  limitations: string[];
  /** What was checked and when */
  verification: { docsCheckedOn: string; liveRequest?: { on: string; result: string } };
}

const OPEN_METEO_ATTRIBUTION = "Weather data by Open-Meteo.com (CC BY 4.0)";
const OPEN_METEO_LIMITS =
  "Free tier, non-commercial: 600/min, 5,000/hour, 10,000/day per IP; shared hosts (Vercel and similar) may hit limits earlier";

export const SOURCES: SourceInfo[] = [
  {
    id: "open-meteo",
    name: "Open-Meteo Forecast",
    provider: "Open-Meteo.com",
    category: "weather",
    gives: "Current model conditions and daily forecasts",
    kinds: ["modelled", "forecast"],
    auth: "None",
    limits: OPEN_METEO_LIMITS,
    licence: "CC BY 4.0; free tier is non-commercial only",
    attribution: OPEN_METEO_ATTRIBUTION,
    attributionUrl: "https://open-meteo.com/",
    coverage: "Global; best-match blend of national weather models (1 to 25 km)",
    updateFrequency: "Hourly model updates; current values on a 15-minute step",
    cacheTtlSeconds: 15 * 60,
    docsUrl: "https://open-meteo.com/en/docs",
    termsUrl: "https://open-meteo.com/en/terms",
    plannedPhase: 2,
    mode: "live",
    integration: "operational",
    limitations: [
      "\"Current\" values are model output for a grid cell, not a weather-station reading.",
      "The grid cell can be several kilometres from the requested point; the record keeps both coordinates.",
    ],
    verification: { docsCheckedOn: "2026-12-13", liveRequest: { on: "2026-12-13", result: "200, real values for Kathmandu" } },
  },
  {
    id: "open-meteo-archive",
    name: "Open-Meteo Historical Weather",
    provider: "Open-Meteo.com (ERA5, ERA5-Land, ECMWF IFS)",
    category: "climate_reanalysis",
    gives: "Daily reanalysis of past weather from 1940",
    kinds: ["modelled"],
    auth: "None",
    limits: OPEN_METEO_LIMITS,
    licence: "CC BY 4.0 (Open-Meteo); ERA5 is Copernicus CC BY 4.0",
    attribution: `${OPEN_METEO_ATTRIBUTION}; contains modified Copernicus Climate Change Service information`,
    attributionUrl: "https://open-meteo.com/en/docs/historical-weather-api",
    coverage: "Global; ERA5 0.25° from 1940, ERA5-Land 0.1° from 1950, ECMWF IFS 9 km from 2017",
    updateFrequency: "Daily; recent days come from ECMWF IFS analysis until ERA5 catches up (about 5 days)",
    cacheTtlSeconds: 24 * 3600,
    docsUrl: "https://open-meteo.com/en/docs/historical-weather-api",
    termsUrl: "https://open-meteo.com/en/terms",
    plannedPhase: 2,
    mode: "live",
    integration: "operational",
    limitations: [
      "Reanalysis is a model reconstruction, not station measurements.",
      "The default best-match blend changes model for recent days; long trends should request a single model.",
    ],
    verification: {
      docsCheckedOn: "2026-12-13",
      liveRequest: { on: "2026-12-13", result: "First request 429 (hourly limit, shared IP); retry 200" },
    },
  },
  {
    id: "open-meteo-air-quality",
    name: "Open-Meteo Air Quality (CAMS)",
    provider: "Open-Meteo.com with Copernicus Atmosphere Monitoring Service",
    category: "air_quality",
    gives: "Modelled pollutant concentrations and European AQI",
    kinds: ["modelled", "forecast"],
    auth: "None",
    limits: OPEN_METEO_LIMITS,
    licence: "CC BY 4.0 (Open-Meteo); CAMS data under the Copernicus licence",
    attribution: `${OPEN_METEO_ATTRIBUTION}; generated using Copernicus Atmosphere Monitoring Service (CAMS) information`,
    attributionUrl: "https://open-meteo.com/en/docs/air-quality-api",
    coverage: "Global 0.4° (~45 km, 3-hourly, every 12 h); Europe 0.1° (~11 km, every 24 h)",
    updateFrequency: "Global domain every 12 hours, European domain every 24 hours",
    cacheTtlSeconds: 60 * 60,
    docsUrl: "https://open-meteo.com/en/docs/air-quality-api",
    termsUrl: "https://open-meteo.com/en/terms",
    plannedPhase: 2,
    mode: "live",
    integration: "operational",
    limitations: [
      "Model estimate on a ~45 km grid outside Europe: it cannot show street-level pollution.",
      "The European AQI is computed by Open-Meteo; it is not an official index for countries outside Europe.",
      "Not a substitute for station observations (OpenAQ); shown with the Modelled label.",
    ],
    verification: { docsCheckedOn: "2026-12-13", liveRequest: { on: "2026-12-13", result: "200, real values" } },
  },
  {
    id: "open-meteo-flood",
    name: "Open-Meteo Flood (GloFAS)",
    provider: "Open-Meteo.com with Copernicus Emergency Management Service (GloFAS)",
    category: "hydrology",
    gives: "Simulated daily river discharge, past and forecast",
    kinds: ["modelled", "forecast"],
    auth: "None",
    limits: OPEN_METEO_LIMITS,
    licence: "CC BY 4.0 (Open-Meteo); GloFAS under the Copernicus licence",
    attribution: `${OPEN_METEO_ATTRIBUTION}; generated using Copernicus Emergency Management Service (GloFAS) information`,
    attributionUrl: "https://open-meteo.com/en/docs/flood-api",
    coverage: "Global rivers at 5 km; 1984 to 7 months ahead (GloFAS v4)",
    updateFrequency: "Daily",
    cacheTtlSeconds: 6 * 3600,
    docsUrl: "https://open-meteo.com/en/docs/flood-api",
    termsUrl: "https://open-meteo.com/en/terms",
    plannedPhase: 2,
    mode: "live",
    integration: "operational",
    limitations: [
      "At 5 km the nearest modelled river may not be the one you mean (provider note).",
      "Simulated discharge, not a river gauge.",
    ],
    verification: { docsCheckedOn: "2026-12-13", liveRequest: { on: "2026-12-13", result: "200, real values" } },
  },
  {
    id: "open-meteo-geocoding",
    name: "Open-Meteo Geocoding",
    provider: "Open-Meteo.com with GeoNames",
    category: "geocoding",
    gives: "Place-name search to coordinates",
    kinds: [],
    auth: "None",
    limits: OPEN_METEO_LIMITS,
    licence: "Location database from GeoNames (CC BY)",
    attribution: "Place search by Open-Meteo.com, location data © GeoNames (CC BY 4.0)",
    attributionUrl: "https://open-meteo.com/en/docs/geocoding-api",
    coverage: "Global populated places and admin areas",
    updateFrequency: "Irregular (GeoNames dumps); provider sets max-age 86400",
    cacheTtlSeconds: 24 * 3600,
    docsUrl: "https://open-meteo.com/en/docs/geocoding-api",
    termsUrl: "https://open-meteo.com/en/terms",
    plannedPhase: 2,
    mode: "live",
    integration: "operational",
    limitations: ["Returns gazetteer points, not boundaries."],
    verification: { docsCheckedOn: "2026-12-13", liveRequest: { on: "2026-12-13", result: "200, Kathmandu found" } },
  },
  {
    id: "nasa-power",
    name: "NASA POWER",
    provider: "NASA Langley Research Center",
    category: "climate_reanalysis",
    gives: "Daily meteorology and solar radiation from MERRA-2 / GEOS-IT and CERES",
    kinds: ["modelled"],
    auth: "None",
    limits: "None published; requests are kept small and cached",
    licence: "CC BY 4.0",
    attribution: "Data from the NASA Langley Research Center POWER Project, funded through the NASA Earth Science Directorate",
    attributionUrl: "https://power.larc.nasa.gov/",
    coverage: "Global; meteorology from 1981, radiation from 1984; 0.5° × 0.625° meteorology, 1° radiation",
    updateFrequency: "Daily; latency about 2 to 7 days (radiation longer)",
    cacheTtlSeconds: 12 * 3600,
    docsUrl: "https://power.larc.nasa.gov/docs/services/api/",
    termsUrl: "https://power.larc.nasa.gov/llms.txt",
    plannedPhase: 2,
    mode: "live",
    integration: "operational",
    limitations: [
      "Coarse grid (about 50 km): values describe a large area, not a town.",
      "Recent days come back as the fill value -999 until processed; we store them as null.",
      "Wind is at 2 m, not 10 m.",
    ],
    verification: {
      docsCheckedOn: "2026-12-13",
      liveRequest: { on: "2026-12-13", result: "200; 12 Dec still -999 (fill), radiation fill from 5 Dec" },
    },
  },
  {
    id: "nasa-gistemp",
    name: "NASA GISTEMP v4",
    provider: "NASA Goddard Institute for Space Studies",
    category: "climate_record",
    gives: "Monthly and annual global surface temperature anomalies since 1880",
    kinds: ["historical"],
    auth: "None",
    limits: "None published; one small CSV, cached for a day",
    licence: "NASA open data; cite the GISTEMP Team and Lenssen et al. (2024)",
    attribution:
      "GISTEMP Team, 2026: GISS Surface Temperature Analysis (GISTEMP), version 4. NASA GISS. Lenssen et al. (2024), doi:10.1029/2023JD040179",
    attributionUrl: "https://data.giss.nasa.gov/gistemp/",
    coverage: "Global land-ocean mean, 1880 to last month; base period 1951–1980",
    updateFrequency: "Monthly, about the 10th of each month",
    cacheTtlSeconds: 24 * 3600,
    docsUrl: "https://data.giss.nasa.gov/gistemp/",
    termsUrl: "https://data.giss.nasa.gov/gistemp/",
    plannedPhase: 2,
    mode: "live",
    integration: "operational",
    limitations: [
      "Anomalies are relative to 1951–1980, not to pre-industrial levels.",
      "Recent months can be revised as late station reports arrive.",
      "A global mean says nothing direct about any one place.",
    ],
    verification: { docsCheckedOn: "2026-12-13", liveRequest: { on: "2026-12-13", result: "200, data to Nov 2026" } },
  },
  {
    id: "noaa-gml-co2",
    name: "NOAA GML Mauna Loa CO₂",
    provider: "NOAA Global Monitoring Laboratory and Scripps Institution of Oceanography",
    category: "greenhouse_gases",
    gives: "Monthly mean atmospheric CO₂ at Mauna Loa since 1958",
    kinds: ["observed"],
    auth: "None",
    limits: "None published; one small CSV, cached for a day",
    licence: "Freely available; NOAA asks for citation",
    attribution: "Dr. Xin Lan, NOAA/GML (gml.noaa.gov/ccgg/trends/) and Dr. Ralph Keeling, Scripps Institution of Oceanography",
    attributionUrl: "https://gml.noaa.gov/ccgg/trends/data.html",
    coverage: "One station (Mauna Loa, Hawaii; Maunakea Dec 2022 to Jul 2023 after the eruption)",
    updateFrequency: "Monthly",
    cacheTtlSeconds: 24 * 3600,
    docsUrl: "https://gml.noaa.gov/ccgg/trends/data.html",
    termsUrl: "https://gml.noaa.gov/ccgg/trends/data.html",
    plannedPhase: 2,
    mode: "live",
    integration: "operational",
    limitations: [
      "One remote site: it shows the background trend, not local concentrations.",
      "Interpolated months (negative uncertainty in the file) are flagged.",
      "Values may be revised slightly after quality control.",
    ],
    verification: { docsCheckedOn: "2026-12-13", liveRequest: { on: "2026-12-13", result: "200, data to Oct 2026" } },
  },
  {
    id: "owid",
    name: "Our World in Data",
    provider: "Our World in Data (Global Carbon Project, Ember)",
    category: "emissions_energy",
    gives: "Country emissions and electricity indicators from the Global Carbon Budget and Ember",
    kinds: ["historical"],
    auth: "None",
    limits: "None published; large CSVs, cached for a day",
    licence: "CC BY 4.0 (OWID); upstream Global Carbon Budget CC BY 4.0, Ember CC BY 4.0",
    attribution: "Our World in Data, with data from the Global Carbon Budget (2026) and Ember (2026), CC BY 4.0",
    attributionUrl: "https://ourworldindata.org/",
    coverage: "Countries and world aggregates; emissions 1750–2025, electricity 1990/2000–2025",
    updateFrequency: "Yearly (emissions updated 10 Nov 2026, electricity 30 Jun 2026)",
    cacheTtlSeconds: 24 * 3600,
    docsUrl: "https://docs.owid.io/projects/etl/api/",
    termsUrl: "https://ourworldindata.org/about",
    plannedPhase: 2,
    mode: "live",
    integration: "operational",
    limitations: [
      "Emissions are estimates from energy statistics, not measurements.",
      "Territorial emissions only: imported goods and international transport are excluded.",
      "OWID's filtered export carries old values forward to the latest year; we use the full export so each value keeps its true year.",
    ],
    verification: { docsCheckedOn: "2026-12-13", liveRequest: { on: "2026-12-13", result: "200 for all three charts" } },
  },
  {
    id: "openaq",
    name: "OpenAQ v3",
    provider: "OpenAQ",
    category: "air_quality",
    gives: "Air-quality station measurements",
    kinds: ["observed"],
    auth: "API key in the X-API-Key header (server-side only)",
    authEnvVar: "OPENAQ_API_KEY",
    limits: "60/min, 2,000/hour per key; HTTP 429 when exceeded",
    licence: "Each upstream provider's licence applies; attribution to OpenAQ required",
    attribution: "Air-quality data from OpenAQ and its upstream providers",
    attributionUrl: "https://openaq.org/",
    coverage: "Wherever stations exist; check per region",
    updateFrequency: "Hourly for most reference stations",
    cacheTtlSeconds: 30 * 60,
    docsUrl: "https://docs.openaq.org/",
    termsUrl: "https://docs.openaq.org/about/terms",
    plannedPhase: 2,
    mode: "live",
    integration: "credentials_required",
    limitations: ["Not connected: no API key is configured, so no request is made."],
    verification: { docsCheckedOn: "2026-12-12" },
  },
  {
    id: "nasa-firms",
    name: "NASA FIRMS",
    provider: "NASA",
    category: "fire",
    gives: "Active fire detections (MODIS, VIIRS)",
    kinds: ["observed"],
    auth: "Free MAP_KEY requested by email (server-side only)",
    authEnvVar: "NASA_FIRMS_MAP_KEY",
    limits: "5,000 transactions per 10 min",
    licence: "Not verified",
    attribution: "NASA FIRMS",
    attributionUrl: "https://firms.modaps.eosdis.nasa.gov/",
    coverage: "Global",
    updateFrequency: "Near real time (within about 3 hours of overpass)",
    cacheTtlSeconds: 30 * 60,
    docsUrl: "https://firms.modaps.eosdis.nasa.gov/api/",
    termsUrl: "https://firms.modaps.eosdis.nasa.gov/api/map_key",
    plannedPhase: 3,
    mode: "live",
    integration: "credentials_required",
    limitations: ["Not connected: no MAP_KEY is configured.", "Licence terms not verified yet."],
    verification: { docsCheckedOn: "2026-12-12" },
  },
  {
    id: "noaa-ncei",
    name: "NOAA NCEI CDO v2",
    provider: "NOAA National Centers for Environmental Information",
    category: "climate_record",
    gives: "Station climate records",
    kinds: ["historical"],
    auth: "Token in a token header (server-side only)",
    authEnvVar: "NOAA_NCEI_TOKEN",
    limits: "5 requests/s, 10,000/day per token",
    licence: "Not verified (confirm per dataset)",
    attribution: "NOAA National Centers for Environmental Information",
    attributionUrl: "https://www.ncei.noaa.gov/",
    coverage: "Global stations; density varies",
    updateFrequency: "Daily to monthly by dataset",
    cacheTtlSeconds: 24 * 3600,
    docsUrl: "https://www.ncei.noaa.gov/cdo-web/webservices/v2",
    termsUrl: "https://www.ncei.noaa.gov/cdo-web/webservices/v2",
    plannedPhase: 3,
    mode: "live",
    integration: "credentials_required",
    limitations: ["Not connected: no token is configured."],
    verification: { docsCheckedOn: "2026-12-12" },
  },
  {
    id: "global-forest-watch",
    name: "Global Forest Watch Data API",
    provider: "World Resources Institute",
    category: "land_forest",
    gives: "Tree cover loss and forest datasets",
    kinds: ["observed"],
    auth: "Account, then an API key (expires after one year) sent with an allowed Origin",
    authEnvVar: "GFW_API_KEY",
    limits: "Not published; keys without domains get the lowest tier",
    licence: "Per dataset (most CC BY 4.0); check each dataset page",
    attribution: "Global Forest Watch, World Resources Institute",
    attributionUrl: "https://www.globalforestwatch.org/",
    coverage: "Global, 30 m Landsat-based layers",
    updateFrequency: "Yearly for tree cover loss",
    cacheTtlSeconds: 7 * 24 * 3600,
    docsUrl: "https://data-api.globalforestwatch.org/",
    termsUrl: "https://www.globalforestwatch.org/terms/",
    plannedPhase: 7,
    mode: "batch",
    integration: "credentials_required",
    limitations: ["Not connected: needs an account and API key."],
    verification: { docsCheckedOn: "2026-12-13" },
  },
  {
    id: "nasa-grace",
    name: "NASA GRACE / GRACE-FO (TELLUS)",
    provider: "NASA JPL PO.DAAC",
    category: "hydrology",
    gives: "Monthly land water-equivalent thickness anomalies",
    kinds: ["observed"],
    auth: "NASA Earthdata Login for file downloads",
    authEnvVar: "EARTHDATA_TOKEN",
    limits: "Bulk file access; no per-request API",
    licence: "NASA open data",
    attribution: "GRACE/GRACE-FO data from NASA JPL PO.DAAC",
    attributionUrl: "https://podaac.jpl.nasa.gov/",
    coverage: "Global 1° grid, monthly, GRACE-FO from June 2018",
    updateFrequency: "Monthly, with a lag of weeks to months",
    cacheTtlSeconds: 30 * 24 * 3600,
    docsUrl: "https://podaac.jpl.nasa.gov/dataset/TELLUS_GRFO_L3_CSR_RL06.3_LND_v04",
    termsUrl: "https://www.earthdata.nasa.gov/engage/open-data-services-software-policies",
    plannedPhase: 7,
    mode: "batch",
    integration: "batch_only",
    limitations: ["netCDF grids: needs a batch job.", "Effective resolution about 300 km despite the 1° grid."],
    verification: { docsCheckedOn: "2026-12-13" },
  },
  {
    id: "copernicus-cds",
    name: "Copernicus CDS / ADS",
    provider: "ECMWF / Copernicus",
    category: "climate_reanalysis",
    gives: "Reanalysis (ERA5), atmospheric composition (CAMS), drought and land-cover products",
    kinds: ["modelled"],
    auth: "Account + API key (batch jobs only)",
    authEnvVar: "CDS_API_KEY",
    limits: "Asynchronous queue; per-dataset item limits",
    licence: "CC BY 4.0 since 2 July 2025",
    attribution: "Contains modified Copernicus Climate Change Service information",
    attributionUrl: "https://cds.climate.copernicus.eu/",
    coverage: "Global",
    updateFrequency: "Daily to monthly by dataset",
    cacheTtlSeconds: 24 * 3600,
    docsUrl: "https://cds.climate.copernicus.eu/how-to-api",
    termsUrl:
      "https://forum.ecmwf.int/t/cc-by-licence-to-replace-licence-to-use-copernicus-products-on-02-july-2025/13464",
    plannedPhase: 7,
    mode: "batch",
    integration: "batch_only",
    limitations: ["Queued requests take minutes to hours; never inside a page request."],
    verification: { docsCheckedOn: "2026-12-12" },
  },
  {
    id: "earth-engine",
    name: "Google Earth Engine",
    provider: "Google",
    category: "earth_observation",
    gives: "Planetary-scale raster analysis (land cover, surface water)",
    kinds: ["observed", "modelled"],
    auth: "Cloud project + service account (batch jobs only)",
    authEnvVar: "EE_SERVICE_ACCOUNT_KEY",
    limits: "Noncommercial Community tier: 150 EECU-hours/month",
    licence: "Each dataset has its own terms; commercial use is paid",
    attribution: "Per dataset (for example EC JRC/Google for Global Surface Water)",
    attributionUrl: "https://earthengine.google.com/",
    coverage: "Global",
    updateFrequency: "By dataset",
    cacheTtlSeconds: 7 * 24 * 3600,
    docsUrl: "https://developers.google.com/earth-engine",
    termsUrl: "https://developers.google.com/earth-engine/guides/noncommercial_tiers",
    plannedPhase: 7,
    mode: "batch",
    integration: "batch_only",
    limitations: ["Monthly compute quota; batch jobs only."],
    verification: { docsCheckedOn: "2026-12-12" },
  },
  {
    id: "ember-api",
    name: "Ember API (direct)",
    provider: "Ember",
    category: "emissions_energy",
    gives: "Monthly and yearly electricity generation and emissions",
    kinds: ["historical"],
    auth: "Free API key on request",
    authEnvVar: "EMBER_API_KEY",
    limits: "Not published on the API page",
    licence: "CC BY 4.0",
    attribution: "Ember",
    attributionUrl: "https://ember-energy.org/",
    coverage: "Global, country level",
    updateFrequency: "Monthly and yearly",
    cacheTtlSeconds: 24 * 3600,
    docsUrl: "https://ember-energy.org/data/api",
    termsUrl: "https://ember-energy.org/creative-commons/",
    plannedPhase: 3,
    mode: "live",
    integration: "credentials_required",
    limitations: ["Yearly Ember data already arrives through Our World in Data; the direct API would add monthly data."],
    verification: { docsCheckedOn: "2026-12-13" },
  },
  {
    id: "noaa-nws",
    name: "NOAA NWS API",
    provider: "US National Weather Service",
    category: "weather",
    gives: "US forecasts and alerts",
    kinds: ["forecast"],
    auth: "User-Agent header",
    limits: "Not published; retry after about 5 s",
    licence: "US public domain",
    attribution: "NOAA National Weather Service",
    attributionUrl: "https://www.weather.gov/",
    coverage: "United States only",
    updateFrequency: "Hourly",
    cacheTtlSeconds: 15 * 60,
    docsUrl: "https://weather.gov/documentation/services-web-api",
    termsUrl: "https://weather.gov/documentation/services-web-api",
    plannedPhase: 3,
    mode: "live",
    integration: "not_integrated",
    limitations: ["United States only; added only if a US region is chosen."],
    verification: { docsCheckedOn: "2026-12-12" },
  },
  {
    id: "iea",
    name: "International Energy Agency",
    provider: "IEA",
    category: "emissions_energy",
    gives: "Energy balances and statistics",
    kinds: ["historical"],
    auth: "Most detailed datasets are paid or need a licence",
    limits: "Not applicable",
    licence: "Not verified; detailed datasets are sold under IEA terms",
    attribution: "IEA",
    attributionUrl: "https://www.iea.org/",
    coverage: "Global, country level",
    updateFrequency: "Yearly",
    cacheTtlSeconds: 7 * 24 * 3600,
    docsUrl: "https://www.iea.org/data-and-statistics",
    termsUrl: "https://www.iea.org/terms",
    plannedPhase: 0,
    mode: "batch",
    integration: "not_integrated",
    limitations: ["Not integrated: access and redistribution terms not verified. Ember via OWID covers electricity."],
    verification: { docsCheckedOn: "2026-12-13" },
  },
];

export const OPERATIONAL_SOURCES = SOURCES.filter((s) => s.integration === "operational");

export function getSource(id: string): SourceInfo | undefined {
  return SOURCES.find((s) => s.id === id);
}

/** Indicators each source supplies, read from the indicator catalogue so the two cannot drift. */
export function indicatorsForSource(id: string): string[] {
  return INDICATORS.filter((i) => i.sources.includes(id)).map((i) => i.code);
}

export const INTEGRATION_LABEL: Record<IntegrationStatus, string> = {
  operational: "Operational",
  credentials_required: "Needs credentials",
  batch_only: "Batch job (later)",
  not_integrated: "Not integrated",
};
