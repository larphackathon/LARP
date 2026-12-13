import { z } from "zod";
import type { ProvenanceRecord } from "@/core/provenance";
import { convert, toUcum } from "@/core/units";
import { makeRecord, utcFromLocalIso, addPeriod } from "../shared/record";
import { ProviderError } from "../shared/resilience";

/** Shape shared by Open-Meteo endpoints. Only the fields we read are required. */
export const OpenMeteoResponse = z.object({
  latitude: z.number(),
  longitude: z.number(),
  elevation: z.number().optional(),
  utc_offset_seconds: z.number(),
  timezone: z.string().optional(),
  current_units: z.record(z.string(), z.string()).optional(),
  current: z.record(z.string(), z.union([z.number(), z.string(), z.null()])).optional(),
  daily_units: z.record(z.string(), z.string()).optional(),
  daily: z.record(z.string(), z.array(z.union([z.number(), z.string(), z.null()]))).optional(),
});
export type OpenMeteoResponse = z.infer<typeof OpenMeteoResponse>;

/** Open-Meteo returns HTTP 400 with {"error":true,"reason":"..."}; this is the success parser. */
export function parseOpenMeteo(text: string): OpenMeteoResponse {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ProviderError("bad_response", "Response was not JSON");
  }
  if (json && typeof json === "object" && "error" in json && (json as { error: unknown }).error === true) {
    throw new ProviderError("bad_response", `Provider error: ${String((json as { reason?: unknown }).reason ?? "unknown")}`);
  }
  const r = OpenMeteoResponse.safeParse(json);
  if (!r.success) throw new ProviderError("bad_response", "Unexpected response shape");
  if (r.data.utc_offset_seconds !== 0) throw new ProviderError("bad_response", "Expected UTC (timezone=GMT) response");
  return r.data;
}

export interface VariableSpec {
  /** Provider variable name, e.g. "pm2_5" */
  variable: string;
  /** Catalogue indicator code, e.g. "pm25" */
  indicator: string;
  /** Target UCUM unit (the catalogue unit) */
  unit: string;
  flags?: string[];
  limitations?: string[];
}

interface Common {
  sourceId: string;
  datasetId: string;
  url: string;
  retrievedAt: string;
  requested: { lat: number; lon: number };
  spatialResolution: string;
  updateFrequency: string;
  expectedLatency?: string;
}

function unitFor(units: Record<string, string> | undefined, v: VariableSpec): { from: string; to: string } {
  const raw = units?.[v.variable];
  if (!raw) throw new ProviderError("bad_response", `No unit given for ${v.variable}`);
  const from = toUcum(raw);
  if (!from) throw new ProviderError("bad_response", `Unrecognised unit "${raw}" for ${v.variable}`);
  return { from, to: v.unit };
}

function location(r: OpenMeteoResponse, c: Common): ProvenanceRecord["location"] {
  return {
    lat: r.latitude,
    lon: r.longitude,
    requested: c.requested,
    scope: "grid_cell",
    spatialResolution: c.spatialResolution,
    elevationM: r.elevation,
  };
}

function valueOf(raw: unknown): number | null {
  return typeof raw === "number" && Number.isFinite(raw) ? raw : null;
}

/** "current" block → one modelled record per variable present in the request. */
export function currentRecords(r: OpenMeteoResponse, vars: VariableSpec[], c: Common, interval: "instant" | "PT15M" | "PT1H"): ProvenanceRecord[] {
  if (!r.current || typeof r.current.time !== "string") throw new ProviderError("bad_response", "No current block");
  const validFrom = utcFromLocalIso(r.current.time);
  return vars.map((v) => {
    const { from, to } = unitFor(r.current_units, v);
    const orig = valueOf(r.current?.[v.variable]);
    const conv = convert(orig, from, to);
    return makeRecord({
      kind: "modelled",
      sourceId: c.sourceId,
      datasetId: c.datasetId,
      url: c.url,
      indicatorCode: v.indicator,
      originalVariable: v.variable,
      value: conv.value,
      unit: conv.unit,
      original: conv.step ? { value: orig, unit: from } : undefined,
      location: location(r, c),
      time: { validFrom, retrievedAt: c.retrievedAt },
      temporalResolution: interval,
      updateFrequency: c.updateFrequency,
      expectedLatency: c.expectedLatency,
      processing: { status: conv.step ? "unit_converted" : "as_reported", steps: conv.step ? [conv.step] : [] },
      flags: v.flags,
      limitations: v.limitations,
    });
  });
}

/**
 * "daily" block → one record per day per variable. Kind is decided per day by the caller:
 * days before `forecastFrom` are "modelled" (analysis or reanalysis), later days "forecast".
 */
export function dailyRecords(
  r: OpenMeteoResponse,
  vars: VariableSpec[],
  c: Common,
  opts: { forecastFrom?: string; limitations?: string[] } = {},
): ProvenanceRecord[] {
  const times = r.daily?.time;
  if (!Array.isArray(times)) throw new ProviderError("bad_response", "No daily block");
  const out: ProvenanceRecord[] = [];
  for (const v of vars) {
    const { from, to } = unitFor(r.daily_units, v);
    const series = r.daily?.[v.variable];
    if (!Array.isArray(series)) throw new ProviderError("bad_response", `No daily series for ${v.variable}`);
    times.forEach((t, i) => {
      if (typeof t !== "string") return;
      const orig = valueOf(series[i]);
      const conv = convert(orig, from, to);
      const validFrom = utcFromLocalIso(t);
      const isForecast = opts.forecastFrom !== undefined && t >= opts.forecastFrom;
      out.push(
        makeRecord({
          kind: isForecast ? "forecast" : "modelled",
          sourceId: c.sourceId,
          datasetId: c.datasetId,
          url: c.url,
          indicatorCode: v.indicator,
          originalVariable: v.variable,
          value: conv.value,
          unit: conv.unit,
          original: conv.step ? { value: orig, unit: from } : undefined,
          location: location(r, c),
          time: { validFrom, validTo: addPeriod(validFrom, "day"), retrievedAt: c.retrievedAt },
          temporalResolution: "P1D",
          updateFrequency: c.updateFrequency,
          expectedLatency: c.expectedLatency,
          processing: { status: conv.step ? "unit_converted" : "as_reported", steps: conv.step ? [conv.step] : [] },
          flags: [...(v.flags ?? []), ...(orig === null ? ["provider returned null for this day"] : [])],
          limitations: [...(v.limitations ?? []), ...(opts.limitations ?? [])],
        }),
      );
    });
  }
  return out;
}
