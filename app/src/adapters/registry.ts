import "server-only";
import { serverEnv } from "@/server/env";
import { SOURCES } from "@/core/sources";
import { nasaGistemp } from "./nasa-gistemp";
import { nasaPower } from "./nasa-power";
import { noaaGmlCo2 } from "./noaa-gml";
import { openMeteoAirQuality, openMeteoArchive, openMeteoFlood, openMeteoForecast, openMeteoGeocoding } from "./open-meteo";
import { owid } from "./owid";
import { placeholderAdapter } from "./shared/define";
import { hansenGfc, jrcGsw, nasaGibs } from "./tiles";
import type { DataAdapter, SourceHealth } from "./shared/types";

/**
 * Adapter registry. Operational adapters are listed explicitly; every other source in the
 * registry becomes a placeholder that reports why it is not connected. DISABLED_SOURCES switches
 * any source off without a code change (independent provider activation).
 */
const OPERATIONAL: DataAdapter[] = [openMeteoForecast, openMeteoArchive, openMeteoAirQuality, openMeteoFlood, openMeteoGeocoding, nasaPower, nasaGistemp, noaaGmlCo2, owid, nasaGibs, hansenGfc, jrcGsw];

function build(): Map<string, DataAdapter> {
  const env = serverEnv();
  const map = new Map<string, DataAdapter>();
  for (const a of OPERATIONAL) map.set(a.id, a);
  for (const s of SOURCES) {
    if (map.has(s.id)) continue;
    const configured = s.authEnvVar ? Boolean((env as Record<string, unknown>)[s.authEnvVar]) : false;
    map.set(s.id, placeholderAdapter(s.id, configured));
  }
  return map;
}

let registry: Map<string, DataAdapter> | undefined;
function adapters() {
  return (registry ??= build());
}

export function isEnabled(id: string): boolean {
  return !serverEnv().DISABLED_SOURCES.has(id);
}

export function getAdapter(id: string): DataAdapter | undefined {
  return adapters().get(id);
}

export function allAdapters(): DataAdapter[] {
  return [...adapters().values()];
}

export function healthOf(id: string): SourceHealth | undefined {
  const a = getAdapter(id);
  if (!a) return undefined;
  const h = a.health();
  return isEnabled(id) ? h : { ...h, status: "not_connected", note: "Switched off by configuration (DISABLED_SOURCES)." };
}
