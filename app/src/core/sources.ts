import type { DataKind } from "./data-kinds";

/**
 * Source catalogue. Facts are copied from docs/data-sources.md (checked on providers' own pages,
 * 12 and 13 Dec 2026). `connection` reports what this build actually does: no source is
 * connected until its Phase 2 or 3 adapter exists.
 */
export type ConnectionState = "not_connected" | "connected" | "degraded" | "down";

export interface SourceInfo {
  id: string;
  name: string;
  provider: string;
  gives: string;
  kinds: DataKind[];
  auth: string;
  limits: string;
  licence: string;
  coverage: string;
  termsUrl: string;
  plannedPhase: number;
  mode: "live" | "batch";
  connection: ConnectionState;
}

export const SOURCES: SourceInfo[] = [
  {
    id: "open-meteo",
    name: "Open-Meteo",
    provider: "Open-Meteo.com",
    gives: "Forecast and current model conditions",
    kinds: ["forecast", "modelled"],
    auth: "None",
    limits: "Free tier: 600/min, 5,000/hour, 10,000/day, 300,000/month",
    licence: "CC BY 4.0. Free tier is non-commercial only",
    coverage: "Global",
    termsUrl: "https://open-meteo.com/en/terms",
    plannedPhase: 2,
    mode: "live",
    connection: "not_connected",
  },
  {
    id: "nasa-power",
    name: "NASA POWER",
    provider: "NASA Langley Research Center",
    gives: "Meteorology and solar data: daily, monthly, climatology",
    kinds: ["modelled"],
    auth: "None",
    limits: "None published",
    licence: "CC BY 4.0",
    coverage: "Global; meteorology from 1981, radiation from 1984; latency 2 to 7 days",
    termsUrl: "https://power.larc.nasa.gov/llms.txt",
    plannedPhase: 2,
    mode: "live",
    connection: "not_connected",
  },
  {
    id: "openaq",
    name: "OpenAQ v3",
    provider: "OpenAQ",
    gives: "Air-quality station measurements",
    kinds: ["observed"],
    auth: "API key (server-side only)",
    limits: "60/min, 2,000/hour; HTTP 429 when exceeded",
    licence: "Each upstream provider's licence applies; attribution to OpenAQ required",
    coverage: "Wherever stations exist; check per region",
    termsUrl: "https://docs.openaq.org/using-the-api/rate-limits",
    plannedPhase: 2,
    mode: "live",
    connection: "not_connected",
  },
  {
    id: "nasa-firms",
    name: "NASA FIRMS",
    provider: "NASA",
    gives: "Active fire detections",
    kinds: ["observed"],
    auth: "Free MAP_KEY (server-side only)",
    limits: "5,000 transactions per 10 min",
    licence: "Not verified",
    coverage: "Global",
    termsUrl: "https://firms.modaps.eosdis.nasa.gov/api/map_key",
    plannedPhase: 3,
    mode: "live",
    connection: "not_connected",
  },
  {
    id: "noaa-ncei",
    name: "NOAA NCEI CDO v2",
    provider: "NOAA National Centers for Environmental Information",
    gives: "Station climate records",
    kinds: ["historical"],
    auth: "Token header (server-side only)",
    limits: "5 requests/s, 10,000/day per token",
    licence: "Not verified (confirm per dataset)",
    coverage: "Global stations; density varies",
    termsUrl: "https://www.ncei.noaa.gov/cdo-web/webservices/v2",
    plannedPhase: 3,
    mode: "live",
    connection: "not_connected",
  },
  {
    id: "copernicus-cds",
    name: "Copernicus CDS / ADS",
    provider: "ECMWF / Copernicus",
    gives: "Reanalysis (ERA5) and atmospheric composition (CAMS)",
    kinds: ["modelled"],
    auth: "Account + API key (batch jobs only)",
    limits: "Asynchronous queue; per-dataset item limits",
    licence: "CC BY 4.0 since 2 July 2025",
    coverage: "Global",
    termsUrl:
      "https://forum.ecmwf.int/t/cc-by-licence-to-replace-licence-to-use-copernicus-products-on-02-july-2025/13464",
    plannedPhase: 7,
    mode: "batch",
    connection: "not_connected",
  },
  {
    id: "earth-engine",
    name: "Google Earth Engine",
    provider: "Google",
    gives: "Planetary-scale raster analysis",
    kinds: ["observed", "modelled"],
    auth: "Cloud project + service account (batch jobs only)",
    limits: "Noncommercial Community tier: 150 EECU-hours/month",
    licence: "Each dataset has its own terms; commercial use is paid",
    coverage: "Global",
    termsUrl: "https://developers.google.com/earth-engine/guides/noncommercial_tiers",
    plannedPhase: 7,
    mode: "batch",
    connection: "not_connected",
  },
];

export const LIVE_SOURCES = SOURCES.filter((s) => s.mode === "live" && s.plannedPhase === 2);

export function getSource(id: string): SourceInfo | undefined {
  return SOURCES.find((s) => s.id === id);
}
