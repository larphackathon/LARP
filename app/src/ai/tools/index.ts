import "server-only";
import { z } from "zod";
import { geocode } from "@/adapters/open-meteo";
import { ProviderError } from "@/adapters/shared/resilience";
import { CONDITION_INDICATORS } from "@/config/dashboard";
import { MAP_LAYERS } from "@/config/map-layers";
import { INDICATOR_CODES, INDICATORS } from "@/core/indicators";
import type { ProvenanceRecord } from "@/core/provenance";
import { getSource, SOURCES } from "@/core/sources";
import { getMany } from "@/services/climate";
import { gridSnapshot } from "@/services/geo/grid";
import { scanHotspots } from "@/services/geo/hotspots";
import { regionContext } from "@/services/geo/region";
import { analyseIndicator, COUNTRY_INDICATORS, compareCountries, crossSection, runInsights } from "@/services/intelligence";
import { METHODS, type MethodId } from "@/services/methods";
import type { SourceRef, ToolDeclaration } from "../types";
import { compact, registrySource, sourcesFromRecords } from "./records";
import { SACHET_TOOLS } from "./sachet";

/**
 * The assistant's tool allowlist. Each tool is read-only, has a strict Zod schema, and calls the
 * same services the dashboard uses. The model can only name a tool from this list; arguments are
 * validated here before anything runs, and the result carries the sources it came from.
 * No tool takes a URL, SQL, a file path or a command.
 */

export interface ToolOutput {
  status: "ok" | "partial" | "unavailable";
  /** Structured data for the model */
  data: unknown;
  /** Citations, built from records and the source registry */
  sources: SourceRef[];
  /** One line for the activity panel, e.g. "12 annual values, 1995–2025" */
  summary: string;
}

export interface ToolDef<S extends z.ZodType = z.ZodType> {
  name: string;
  /** Shown while it runs, e.g. "Retrieving historical observations" */
  activity: string;
  description: string;
  schema: S;
  run(args: z.infer<S>): Promise<ToolOutput>;
}

const Iso3 = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^([A-Z]{3}|OWID_WRL)$/)
  .describe("ISO 3166-1 alpha-3 country code such as NPL or BGD, or OWID_WRL for the world");
const Lat = z.number().min(-90).max(90);
const Lon = z.number().min(-180).max(180);
const Ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("YYYY-MM-DD");
const errText = (e: unknown) => (e instanceof ProviderError ? e.message : "The source did not answer.");

const daysAgo = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

function define<S extends z.ZodType>(d: ToolDef<S>): ToolDef<S> {
  return d;
}

function period(records: ProvenanceRecord[]): string {
  if (!records.length) return "";
  const a = records[0].time.validFrom.slice(0, 10);
  const b = (records.at(-1)!.time.validTo ?? records.at(-1)!.time.validFrom).slice(0, 10);
  return a === b ? a : `${a} to ${b}`;
}

const TOOL_LIST = [
  define({
    name: "find_place",
    activity: "Looking up a place",
    description:
      "Find the coordinates of a named place (city, town, region) with the Open-Meteo geocoder (GeoNames). Use it before point-based tools instead of guessing coordinates.",
    schema: z.object({ query: z.string().trim().min(2).max(80) }),
    async run({ query }) {
      const src = registrySource("open-meteo-geocoding");
      try {
        const places = (await geocode(query)).slice(0, 5);
        return {
          status: places.length ? "ok" : "unavailable",
          data: { places: places.map((p) => ({ name: p.name, admin1: p.admin1 ?? null, country: p.country ?? null, countryCode: p.countryCode ?? null, lat: p.lat, lon: p.lon, timezone: p.timezone ?? null })) },
          sources: src ? [src] : [],
          summary: places.length ? `${places.length} match${places.length === 1 ? "" : "es"} for "${query}"` : `No place found for "${query}"`,
        };
      } catch (e) {
        return { status: "unavailable", data: { reason: errText(e) }, sources: [], summary: "Place search unavailable" };
      }
    },
  }),

  define({
    name: "list_indicators",
    activity: "Checking available climate indicators",
    description:
      "List the climate indicators this platform knows: code, name, unit, data kinds, whether it is operational or pending, its sources and what kind of time series it is. Use it to answer what data is available.",
    schema: z.object({
      family: z.enum(["atmospheric", "climate_change", "environmental", "energy"]).optional(),
      onlyOperational: z.boolean().optional(),
    }),
    async run({ family, onlyOperational }) {
      const list = INDICATORS.filter((i) => (!family || i.family === family) && (!onlyOperational || i.status === "operational"));
      return {
        status: "ok",
        data: {
          indicators: list.map((i) => ({
            code: i.code,
            name: i.name,
            unit: i.unitLabel,
            family: i.family,
            kinds: i.kinds,
            status: i.status,
            availability: i.availability,
            sources: i.sources,
            pendingReason: i.pendingReason ?? null,
            explanation: i.explanation,
          })),
          countryIndicators: COUNTRY_INDICATORS,
          pointIndicators: CONDITION_INDICATORS,
        },
        sources: [],
        summary: `${list.length} indicators (${list.filter((i) => i.status === "operational").length} operational)`,
      };
    },
  }),

  define({
    name: "list_data_sources",
    activity: "Checking scientific sources",
    description:
      "List the data sources the platform uses: provider, what it gives, data kinds, licence, coverage, update frequency, integration status (operational or placeholder) and known limitations.",
    schema: z.object({ sourceId: z.string().max(48).optional() }),
    async run({ sourceId }) {
      const list = sourceId ? SOURCES.filter((s) => s.id === sourceId) : SOURCES;
      return {
        status: list.length ? "ok" : "unavailable",
        data: {
          sources: list.map((s) => ({
            id: s.id,
            name: s.name,
            provider: s.provider,
            gives: s.gives,
            kinds: s.kinds,
            integration: s.integration,
            mode: s.mode,
            licence: s.licence,
            coverage: s.coverage,
            updateFrequency: s.updateFrequency,
            limitations: s.limitations,
            verifiedOn: s.verification.docsCheckedOn,
          })),
        },
        sources: list.map((s) => registrySource(s.id)!).filter(Boolean),
        summary: `${list.length} source${list.length === 1 ? "" : "s"}`,
      };
    },
  }),

  define({
    name: "get_current_conditions",
    activity: "Retrieving current conditions",
    description:
      "Current modelled conditions at a point (temperature, humidity, pressure, wind, precipitation, air quality). Values are model output for a grid cell, not station readings.",
    schema: z.object({
      lat: Lat,
      lon: Lon,
      indicators: z.array(z.enum(CONDITION_INDICATORS as unknown as [string, ...string[]])).max(10).optional(),
    }),
    async run({ lat, lon, indicators }) {
      const codes = indicators?.length ? indicators : [...CONDITION_INDICATORS];
      const results = await getMany(codes.map((indicator) => ({ indicator, mode: "current" as const, lat, lon })));
      const records = results.flatMap((r) => r.records);
      const ok = results.filter((r) => r.status === "ok").length;
      return {
        status: ok === results.length ? "ok" : ok ? "partial" : "unavailable",
        data: {
          values: results.map((r) => ({
            indicator: r.indicator,
            status: r.status,
            record: r.records.at(-1) ? compact(r.records.at(-1)!) : null,
            unavailableReason: r.unavailableReason ?? null,
            substitution: r.substitution?.note ?? null,
          })),
        },
        sources: sourcesFromRecords(records),
        summary: `${ok} of ${results.length} values at ${lat.toFixed(2)}, ${lon.toFixed(2)}`,
      };
    },
  }),

  define({
    name: "analyse_indicator",
    activity: "Retrieving historical observations",
    description:
      "Fetch one indicator's time series and the server-side analysis: latest value, comparisons with the previous period, the same period last year and an optional baseline, a significance-tested linear trend per decade, findings, freshness, methods and limitations. Global series (global_temperature_anomaly, co2_concentration) need no location; country indicators need country; point indicators need lat and lon (daily, up to 3 years).",
    schema: z
      .object({
        indicator: z.enum(INDICATOR_CODES as [string, ...string[]]),
        lat: Lat.optional(),
        lon: Lon.optional(),
        country: Iso3.optional(),
        from: Ymd.optional(),
        to: Ymd.optional(),
        aggregate: z.enum(["none", "monthly", "seasonal", "annual"]).optional(),
        baselineFrom: z.number().int().min(1850).max(2100).optional(),
        baselineTo: z.number().int().min(1850).max(2100).optional(),
      })
      .refine((q) => (q.lat === undefined) === (q.lon === undefined), { message: "lat and lon go together" })
      .refine((q) => (q.baselineFrom === undefined) === (q.baselineTo === undefined), { message: "baselineFrom and baselineTo go together" })
      .refine((q) => !q.from || !q.to || q.from <= q.to, { message: "from must not be after to" }),
    async run(q) {
      const point = q.lat !== undefined;
      let from = q.from;
      let to = q.to;
      if (point && !from) from = daysAgo(365);
      if (point && !to) to = daysAgo(1);
      if (point && from && to && (Date.parse(to) - Date.parse(from)) / 864e5 > 3 * 366) {
        return { status: "unavailable", data: { reason: "Point series are limited to 3 years per request. Use aggregate=annual on a shorter span, or a country or global indicator." }, sources: [], summary: "Range too long" };
      }
      const r = await analyseIndicator(
        { indicator: q.indicator, mode: "series", lat: q.lat, lon: q.lon, country: q.country, from, to },
        { aggregate: q.aggregate, baseline: q.baselineFrom !== undefined ? [q.baselineFrom, q.baselineTo!] : undefined },
      );
      const past = r.result.records.filter((x) => x.kind !== "forecast");
      // The summary is compact; add a thinned list of values so the model can describe the shape.
      const step = Math.max(1, Math.ceil(past.length / 40));
      const series = past.filter((_, i) => i % step === 0 || i === past.length - 1).map((x) => ({ t: x.time.validFrom.slice(0, 10), v: x.value === null ? null : Math.round(x.value * 1000) / 1000, recordId: x.id }));
      return {
        status: r.result.status === "ok" ? "ok" : "unavailable",
        data: { summary: r.summary, series, seriesNote: step > 1 ? `Every ${step}th value of ${past.length} is listed; statistics use all of them.` : `All ${past.length} values.` },
        sources: sourcesFromRecords(past),
        summary: r.result.status === "ok" ? `${past.length} values, ${period(past)}` : (r.result.unavailableReason ?? "Unavailable"),
      };
    },
  }),

  define({
    name: "compare_countries",
    activity: "Comparing countries",
    description:
      "Latest value of one national indicator (Our World in Data) for up to 12 countries, ranked within the most common latest year. Indicators: " + COUNTRY_INDICATORS.join(", "),
    schema: z.object({ indicator: z.enum(COUNTRY_INDICATORS as [string, ...string[]]), countries: z.array(Iso3).min(1).max(12) }),
    async run({ indicator, countries }) {
      const r = await compareCountries(indicator, [...new Set(countries)]);
      const records = r.rows.flatMap((x) => (x.record ? [x.record] : []));
      return {
        status: r.unavailableReason ? "unavailable" : records.length === r.rows.length ? "ok" : "partial",
        data: {
          indicator,
          rows: r.rows.map((x) => ({ code: x.code, name: x.name, rank: x.rank ?? null, record: x.record ? compact(x.record) : null, reason: x.reason ?? null })),
          ranking: r.ranking,
          method: r.method,
          unavailableReason: r.unavailableReason ?? null,
        },
        sources: sourcesFromRecords(records),
        summary: `${records.length} of ${r.rows.length} countries${r.ranking.year ? `, ranked for ${r.ranking.year}` : ""}`,
      };
    },
  }),

  define({
    name: "relate_country_indicators",
    activity: "Comparing environmental indicators",
    description:
      "Relationship between two national indicators across all countries in one year: the paired values and a Pearson correlation with a t-test. Correlation is not causation. Indicators: " + COUNTRY_INDICATORS.join(", "),
    schema: z
      .object({ x: z.enum(COUNTRY_INDICATORS as [string, ...string[]]), y: z.enum(COUNTRY_INDICATORS as [string, ...string[]]), year: z.string().regex(/^\d{4}$/).optional() })
      .refine((q) => q.x !== q.y, { message: "x and y must differ" }),
    async run({ x, y, year }) {
      const r = await crossSection(x, y, year);
      const src = registrySource("owid");
      return {
        status: r.unavailableReason ? "unavailable" : "ok",
        data: { x, y, year: r.year, countries: r.points.length, correlation: r.correlation, notes: r.notes, examplePoints: r.points.slice(0, 15), unavailableReason: r.unavailableReason ?? null },
        sources: src ? [{ ...src, kind: "historical", period: { from: r.year, to: r.year } }] : [],
        summary: r.unavailableReason ? "Unavailable" : `${r.points.length} countries, ${r.year}`,
      };
    },
  }),

  define({
    name: "get_region_summary",
    activity: "Investigating a region",
    description:
      "Everything the map knows about a country or point: latest national indicators (OWID), modelled sample-grid conditions inside the country or nearest, hotspots nearby, and which map layers cover it. Give country, or lat and lon.",
    schema: z
      .object({ country: Iso3.optional(), lat: Lat.optional(), lon: Lon.optional() })
      .refine((q) => q.country !== undefined || (q.lat !== undefined && q.lon !== undefined), { message: "give country, or lat and lon" })
      .refine((q) => (q.lat === undefined) === (q.lon === undefined), { message: "lat and lon go together" }),
    async run(q) {
      const ctx = await regionContext(q);
      const sources: SourceRef[] = [];
      const seen = new Set<string>();
      for (const r of ctx.countryIndicators) {
        if (seen.has(r.source)) continue;
        seen.add(r.source);
        const s = registrySource(r.source.split("/")[0]) ?? { sourceId: r.source, name: r.source, url: r.url };
        sources.push({ ...s, kind: r.kind, retrievedAt: r.retrievedAt });
      }
      if (ctx.gridSummary.some((g) => g.value !== null)) {
        for (const id of ["open-meteo", "open-meteo-air-quality"]) {
          const s = registrySource(id);
          if (s) sources.push({ ...s, kind: "forecast", retrievedAt: ctx.gridSummary.find((g) => g.retrievedAt)?.retrievedAt ?? null });
        }
      }
      const b = { sourceId: "natural-earth", name: "Natural Earth 1:110m boundaries", url: "https://www.naturalearthdata.com/", licence: "Public domain" };
      return {
        status: ctx.countryIndicators.length || ctx.gridSummary.some((g) => g.value !== null) ? "ok" : "unavailable",
        data: ctx,
        sources: [...sources, b],
        summary: `${ctx.region.name}: ${ctx.countryIndicators.length} national values, ${ctx.hotspots.length} hotspots nearby`,
      };
    },
  }),

  define({
    name: "get_hotspots",
    activity: "Screening for environmental hotspots",
    description:
      "Current screening flags on the global 15° sample grid: heat (IMD 40 °C), heavy rain (IMD 64.5 mm/day) and PM2.5 (WHO 2021 interim target 3, 37.5 µg/m³), with every rule's outcome including rules that could not run. Flags are screening signals, not warnings.",
    schema: z.object({ rule: z.enum(["heat_forecast", "heavy_rain_forecast", "pm25_who"]).optional() }),
    async run({ rule }) {
      const snap = await gridSnapshot();
      const scan = scanHotspots(snap);
      const hs = scan.hotspots.filter((h) => !rule || h.rule.id === rule);
      const records = snap.records.flat();
      return {
        status: scan.rules.some((r) => r.status !== "not_run") ? "ok" : "unavailable",
        data: {
          sampling: scan.sampling,
          retrievedAt: scan.retrievedAt,
          rules: scan.rules,
          hotspots: hs.map((h) => ({ id: h.id, rule: h.rule.name, threshold: h.rule.threshold, location: h.location, points: h.points.length, peak: h.measurement, period: h.period, kind: h.kind, resolution: h.resolution, limitations: h.limitations, evidence: h.evidence.slice(0, 5) })),
          errors: snap.errors,
        },
        sources: sourcesFromRecords(records.filter((r) => hs.some((h) => h.evidence.includes(r.id)))).concat(hs.length ? [] : sourcesFromRecords(records.slice(0, 1))),
        summary: `${hs.length} hotspot${hs.length === 1 ? "" : "s"}; ${scan.rules.filter((r) => r.status === "not_run").length} rules not run`,
      };
    },
  }),

  define({
    name: "list_map_layers",
    activity: "Checking map layers",
    description: "The map's layers: what each shows, data kind, source, resolution, coverage, time, limitations and whether it is available or a placeholder.",
    schema: z.object({ group: z.enum(["atmosphere", "climate", "land", "water", "risk"]).optional() }),
    async run({ group }) {
      const list = MAP_LAYERS.filter((l) => !group || l.group === group);
      return {
        status: "ok",
        data: {
          layers: list.map((l) => ({
            id: l.id,
            name: l.name,
            group: l.group,
            kind: l.kind,
            product: l.product,
            source: l.sourceId,
            available: l.render !== "placeholder",
            reason: l.render === "placeholder" ? l.reason : null,
            resolution: l.resolution,
            coverage: l.coverage,
            temporal: l.temporal,
            limitations: l.limitations,
          })),
        },
        sources: [...new Set(list.map((l) => l.sourceId))].map((id) => registrySource(id)).filter((s): s is SourceRef => s !== null),
        summary: `${list.length} layers`,
      };
    },
  }),

  define({
    name: "run_insight_rules",
    activity: "Analyzing climate data",
    description:
      "Run the platform's versioned statistical insight rules (record ranks, growth outside the recent range, 30-day window ranks) for countries and optionally a point. Returns each finding with numbers and baseline, and every rule that found nothing or could not run.",
    schema: z
      .object({ countries: z.array(Iso3).min(1).max(4), lat: Lat.optional(), lon: Lon.optional(), placeName: z.string().max(80).optional() })
      .refine((q) => (q.lat === undefined) === (q.lon === undefined), { message: "lat and lon go together" }),
    async run(q) {
      const r = await runInsights(q);
      const sources = new Map<string, SourceRef>();
      for (const i of r.insights) {
        const reg = getSource(i.source.sourceId);
        sources.set(i.source.sourceId + i.source.datasetId, { sourceId: i.source.sourceId, name: i.source.name, dataset: i.source.datasetId, url: i.source.url, attribution: i.source.attribution, licence: reg?.licence, kind: i.measurement.kind, period: { from: i.period.from, to: i.period.to } });
      }
      return {
        status: r.runs.some((x) => x.outcome !== "not_run") ? "ok" : "unavailable",
        data: { generatedAt: r.generatedAt, insights: r.insights.map(({ recordIds, ...i }) => ({ ...i, recordIds: recordIds.slice(0, 5) })), runs: r.runs },
        sources: [...sources.values()],
        summary: `${r.insights.length} findings from ${r.runs.length} rule runs`,
      };
    },
  }),

  define({
    name: "explain_method",
    activity: "Checking the methodology",
    description: "The documented method behind a statistic shown in the app: what is calculated, assumptions, missing-data handling, limitations and reference.",
    schema: z.object({ method: z.enum(Object.keys(METHODS) as [MethodId, ...MethodId[]]) }),
    async run({ method }) {
      const m = METHODS[method];
      return { status: "ok", data: m, sources: m.reference?.url ? [{ sourceId: "method", name: m.reference.label, url: m.reference.url }] : [], summary: m.name };
    },
  }),
  // Sachet (Prompt 4): read-only hazard tools over the same services as the pages
  ...SACHET_TOOLS,
];

export const TOOLS: Record<string, ToolDef> = Object.fromEntries(TOOL_LIST.map((t) => [t.name, t as unknown as ToolDef]));

/** JSON Schema for Gemini, without keys it does not need. */
function jsonSchema(schema: z.ZodType): Record<string, unknown> {
  const s = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as Record<string, unknown>;
  const strip = (o: unknown): unknown => {
    if (Array.isArray(o)) return o.map(strip);
    if (!o || typeof o !== "object") return o;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(o)) if (k !== "$schema" && k !== "additionalProperties") out[k] = strip(v);
    return out;
  };
  return strip(s) as Record<string, unknown>;
}

export function toolDeclarations(): ToolDeclaration[] {
  return TOOL_LIST.map((t) => ({ name: t.name, description: t.description, parameters: jsonSchema(t.schema) }));
}

export interface ToolExecution {
  ok: boolean;
  name: string;
  activity: string;
  output: ToolOutput | null;
  error?: { code: "unknown_tool" | "invalid_arguments" | "failed" | "timeout"; message: string; issues?: { path: string; message: string }[] };
  ms: number;
}

const TOOL_TIMEOUT_MS = 25_000;

/** Validates and runs one tool call from the model. Never throws. */
export async function executeTool(name: string, args: unknown): Promise<ToolExecution> {
  const started = Date.now();
  const tool = TOOLS[name];
  if (!tool) return { ok: false, name, activity: "Unknown tool", output: null, error: { code: "unknown_tool", message: `No tool named ${name.slice(0, 64)}.` }, ms: 0 };
  const parsed = tool.schema.safeParse(args ?? {});
  if (!parsed.success) {
    return {
      ok: false,
      name,
      activity: tool.activity,
      output: null,
      error: { code: "invalid_arguments", message: "The arguments do not match the tool's schema.", issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) },
      ms: Date.now() - started,
    };
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const output = await Promise.race([
      tool.run(parsed.data),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("tool_timeout")), TOOL_TIMEOUT_MS);
      }),
    ]);
    return { ok: true, name, activity: tool.activity, output, ms: Date.now() - started };
  } catch (e) {
    const timeout = e instanceof Error && e.message === "tool_timeout";
    return { ok: false, name, activity: tool.activity, output: null, error: { code: timeout ? "timeout" : "failed", message: timeout ? "The data service took too long." : "The data service failed." }, ms: Date.now() - started };
  } finally {
    clearTimeout(timer);
  }
}

/** What goes back to the model: the result as JSON data, capped in size. */
export function resultForModel(exec: ToolExecution, maxChars: number): { text: string; isError: boolean } {
  const body = exec.ok
    ? { status: exec.output!.status, data: exec.output!.data, sources: exec.output!.sources.map((s) => ({ name: s.name, dataset: s.dataset ?? null, kind: s.kind ?? null, period: s.period ?? null })) }
    : { status: "error", error: exec.error };
  let text = JSON.stringify(body);
  if (text.length > maxChars) {
    text = JSON.stringify({ status: exec.output?.status ?? "error", truncated: true, note: `Result was ${text.length} characters; only the first part is included. Ask a narrower question for details.`, partial: text.slice(0, maxChars - 300) });
  }
  return { text, isError: !exec.ok };
}

