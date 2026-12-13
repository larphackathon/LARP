import "server-only";
import { getIndicator } from "@/core/indicators";
import type { ProvenanceRecord } from "@/core/provenance";
import { getSource } from "@/core/sources";
import { applyValidation } from "@/core/validation";
import { getAdapter, isEnabled } from "@/adapters/registry";
import { ProviderError } from "@/adapters/shared/resilience";
import type { IndicatorQuery } from "@/adapters/shared/types";
import { aggregate, type Aggregation } from "./aggregate";

/**
 * Climate intelligence service: the one entry point the API routes (and later the AI tools) use.
 * It picks the adapter, applies validation and freshness, and returns records with attribution,
 * or an explicit "unavailable" result. It never fills a gap with a guess.
 */

/**
 * Allowed fallbacks, reviewed one by one. A fallback is used only when the preferred source fails
 * or is not connected, and the result is marked with `substitution` and `source.substituteFor`.
 * Pairs are allowed only where the definitions match closely enough to answer the same question;
 * where the data kind differs (observed vs modelled) the record keeps its own kind label.
 */
export const FALLBACKS: Record<string, { from: string; to: string; note: string }[]> = {
  temperature_2m: [
    { from: "open-meteo-archive", to: "nasa-power", note: "Both are daily mean 2 m air temperature from reanalysis, on different grids (ERA5 0.25° vs MERRA-2 0.5°)." },
    { from: "nasa-power", to: "open-meteo-archive", note: "Both are daily mean 2 m air temperature from reanalysis, on different grids." },
  ],
  precipitation_sum: [
    { from: "open-meteo-archive", to: "nasa-power", note: "Both are daily totals from reanalysis; POWER uses bias-corrected MERRA-2 precipitation." },
    { from: "nasa-power", to: "open-meteo-archive", note: "Both are daily totals from reanalysis." },
  ],
  pm25: [{ from: "openaq", to: "open-meteo-air-quality", note: "Station observation is unavailable; showing the CAMS model estimate instead, labelled Modelled." }],
  pm10: [{ from: "openaq", to: "open-meteo-air-quality", note: "Station observation is unavailable; showing the CAMS model estimate instead, labelled Modelled." }],
  no2: [{ from: "openaq", to: "open-meteo-air-quality", note: "Station observation is unavailable; showing the CAMS model estimate instead, labelled Modelled." }],
  o3: [{ from: "openaq", to: "open-meteo-air-quality", note: "Station observation is unavailable; showing the CAMS model estimate instead, labelled Modelled." }],
};

export interface Attribution {
  sourceId: string;
  name: string;
  attribution: string;
  url: string;
  licence: string;
}

export interface IndicatorResult {
  indicator: string;
  status: "ok" | "unavailable";
  records: ProvenanceRecord[];
  /** Which source answered */
  sourceId: string | null;
  attribution: Attribution[];
  /** Set when a fallback source answered instead of the preferred one */
  substitution?: { preferred: string; used: string; reason: string; note: string };
  /** Why there is no data, written for the person reading it */
  unavailableReason?: string;
  /** Errors from each source tried, in order (no secrets, no stack traces) */
  attempts: { sourceId: string; outcome: "ok" | "empty" | "error"; error?: string }[];
  aggregation?: Aggregation;
}

/** Attribution entries for one source, for display next to its values. */
export function attributionFor(id: string): Attribution[] {
  const s = getSource(id);
  return s ? [{ sourceId: s.id, name: s.name, attribution: s.attribution, url: s.attributionUrl, licence: s.licence }] : [];
}

/** A provider error's safe message; any other error becomes a generic one, so raw errors never leak. */
export function errorText(e: unknown): string {
  if (e instanceof ProviderError) return e.message;
  return "Unexpected error";
}

/** Sources to try for a query, in order: an explicit source, else the catalogue's preference. */
export function candidateSources(q: IndicatorQuery, explicitSource?: string): string[] {
  const def = getIndicator(q.indicator);
  if (!def) return [];
  if (explicitSource) return def.sources.includes(explicitSource) ? [explicitSource] : [];
  return def.sources.filter((id) => {
    const a = getAdapter(id);
    // Placeholders are included so their reason appears in attempts; they never fetch.
    return a !== undefined && (a.supports(q) || getSource(id)?.integration !== "operational");
  });
}

export async function getIndicatorData(
  q: IndicatorQuery,
  opts: { source?: string; aggregate?: Aggregation; now?: number } = {},
): Promise<IndicatorResult> {
  const def = getIndicator(q.indicator);
  const base: IndicatorResult = { indicator: q.indicator, status: "unavailable", records: [], sourceId: null, attribution: [], attempts: [] };
  if (!def) return { ...base, unavailableReason: `Unknown indicator ${q.indicator}.` };
  if (def.status === "pending") return { ...base, unavailableReason: def.pendingReason ?? "Not integrated yet." };

  const candidates = candidateSources(q, opts.source);
  if (!candidates.length) return { ...base, unavailableReason: `No source supplies ${def.name} in ${q.mode} mode.` };

  const preferred = candidates[0];
  for (const id of candidates) {
    const adapter = getAdapter(id)!;
    if (!isEnabled(id)) {
      base.attempts.push({ sourceId: id, outcome: "error", error: "Switched off by configuration." });
      continue;
    }
    if (id !== preferred) {
      const allowed = FALLBACKS[q.indicator]?.find((f) => f.from === preferred && f.to === id);
      if (!allowed) continue; // never switch source without a reviewed fallback rule
    }
    if (!adapter.supports(q)) {
      try {
        await adapter.fetch(q); // placeholders throw their reason
      } catch (e) {
        base.attempts.push({ sourceId: id, outcome: "error", error: errorText(e) });
      }
      continue;
    }
    try {
      const raw = await adapter.fetch(q);
      if (!raw.length) {
        base.attempts.push({ sourceId: id, outcome: "empty" });
        continue;
      }
      let records = applyValidation(raw, { now: opts.now });
      const fb = id !== preferred ? FALLBACKS[q.indicator]?.find((f) => f.from === preferred && f.to === id) : undefined;
      if (fb) records = records.map((r) => ({ ...r, source: { ...r.source, substituteFor: preferred } }));
      base.attempts.push({ sourceId: id, outcome: "ok" });
      const result: IndicatorResult = {
        ...base,
        status: "ok",
        records,
        sourceId: id,
        attribution: attributionFor(id),
        substitution: fb
          ? { preferred, used: id, reason: base.attempts.find((a) => a.sourceId === preferred)?.error ?? "Preferred source unavailable.", note: fb.note }
          : undefined,
      };
      // Some providers publish several resolutions (GISTEMP: monthly and annual). Prefer the
      // provider's own annual figure over computing one; otherwise keep the finest resolution.
      const published = new Set(records.map((r) => r.temporalResolution));
      if (published.size > 1) {
        if (opts.aggregate === "annual" && published.has("P1Y")) {
          result.records = records.filter((r) => r.temporalResolution === "P1Y");
          result.aggregation = "annual";
          return result;
        }
        const finest = ["instant", "PT15M", "PT1H", "P1D", "P1M", "P3M", "P1Y"].find((x) => published.has(x as never));
        records = records.filter((r) => r.temporalResolution === finest);
        result.records = records;
      }
      if (opts.aggregate && opts.aggregate !== "none") {
        result.records = aggregate(records, opts.aggregate, q.indicator);
        result.aggregation = opts.aggregate;
      }
      return result;
    } catch (e) {
      base.attempts.push({ sourceId: id, outcome: "error", error: errorText(e) });
    }
  }
  const last = base.attempts.at(-1);
  const name = getSource(last?.sourceId ?? preferred)?.name ?? preferred;
  return {
    ...base,
    attribution: attributionFor(preferred),
    unavailableReason: `Data unavailable from ${name} right now${last?.error ? `: ${last.error}` : "."}`,
  };
}

/** Many indicators at one place, in parallel. Each indicator succeeds or fails on its own. */
export async function getMany(queries: IndicatorQuery[]): Promise<IndicatorResult[]> {
  return Promise.all(queries.map((q) => getIndicatorData(q)));
}
