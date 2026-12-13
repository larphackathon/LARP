import "server-only";
import { getIndicator, INDICATORS, INDICATOR_FAMILIES, type IndicatorDefinition, type IndicatorFamily } from "@/core/indicators";
import type { ProvenanceRecord } from "@/core/provenance";
import { getSource } from "@/core/sources";
import { applyValidation } from "@/core/validation";
import { fetchOwidTable, OWID_CHARTS } from "@/adapters/owid";
import { ProviderError } from "@/adapters/shared/resilience";
import type { IndicatorQuery } from "@/adapters/shared/types";
import { analyseSeries, type AnalyseOptions, type SeriesAnalysis } from "./analysis";
import { getIndicatorData, type Attribution, type IndicatorResult } from "./climate";
import { growthRangeRule, rankRule, RULES, windowRankRule, WINDOW_DAYS, WINDOW_YEARS, type Insight, type RuleOutput, type RuleRun } from "./insights";
import type { Aggregation } from "./aggregate";
import { METHODS } from "./methods";
import { pearson, rankOf, type CorrelationResult, type Insufficient } from "./stats";
import { buildSummary, type AnalysisSummary } from "./summary";

/**
 * Climate intelligence services: the analytical layer the API routes call, and the layer the
 * future AI tools will call. Each function fetches through the data engine (getIndicatorData,
 * with its cache, fallbacks and validation), analyses on the server, and returns results that
 * keep their provenance. Nothing here invents a value: a failure becomes an explicit reason.
 */

export interface AnalysisResponse {
  result: IndicatorResult;
  /** Analysis of the past and present records (forecast records are never mixed into it) */
  analysis: SeriesAnalysis | null;
  summary: AnalysisSummary;
  /** Forecast records returned alongside, drawn separately */
  forecast: ProvenanceRecord[];
}

export async function analyseIndicator(q: IndicatorQuery, opts: { source?: string; aggregate?: Aggregation } & AnalyseOptions = {}): Promise<AnalysisResponse> {
  const result = await getIndicatorData(q, { source: opts.source, aggregate: opts.aggregate });
  const past = result.records.filter((r) => r.kind !== "forecast");
  const forecast = result.records.filter((r) => r.kind === "forecast");
  let analysis: SeriesAnalysis | null = null;
  try {
    analysis = past.length ? analyseSeries(past, { baseline: opts.baseline, movingAverageWindow: opts.movingAverageWindow }) : null;
  } catch {
    analysis = null;
  }
  const summary = buildSummary({
    indicator: q.indicator,
    status: result.status,
    unavailableReason: result.unavailableReason,
    records: past,
    analysis,
    sourceId: result.sourceId,
    substitution: result.substitution,
  });
  return { result, analysis, summary, forecast };
}

// ── Country comparison and ranking ───────────────────────────────────────────

export const COUNTRY_INDICATORS = OWID_CHARTS.map((c) => c.indicator);
const NORMALISED = new Set(["co2_emissions_per_capita", "renewable_share_electricity", "carbon_intensity_electricity"]);

export interface CompareRow {
  code: string;
  name: string | null;
  record: ProvenanceRecord | null;
  reason?: string;
  rank?: number;
}

export interface CompareResponse {
  indicator: string;
  rows: CompareRow[];
  ranking: { year: string | null; rankedCount: number; note: string; normalised: boolean };
  attribution: Attribution[];
  method: { id: string; name: string; what: string; limitations: string[] };
  unavailableReason?: string;
}

function attributionFor(id: string): Attribution[] {
  const s = getSource(id);
  return s ? [{ sourceId: s.id, name: s.name, attribution: s.attribution, url: s.attributionUrl, licence: s.licence }] : [];
}

function errorText(e: unknown) {
  return e instanceof ProviderError ? e.message : "Unexpected error";
}

/** Latest value per country for one OWID indicator, ranked only within the most common latest year. */
export async function compareCountries(indicator: string, codes: string[]): Promise<CompareResponse> {
  const base = {
    indicator,
    attribution: attributionFor("owid"),
    method: { id: "ranking", name: METHODS.ranking.name, what: METHODS.ranking.what, limitations: METHODS.ranking.limitations },
  };
  let table: Map<string, ProvenanceRecord[]>;
  try {
    table = await fetchOwidTable(indicator);
  } catch (e) {
    return {
      ...base,
      rows: codes.map((code) => ({ code, name: null, record: null, reason: errorText(e) })),
      ranking: { year: null, rankedCount: 0, note: "No ranking: the source did not answer.", normalised: NORMALISED.has(indicator) },
      unavailableReason: `Data unavailable from Our World in Data right now: ${errorText(e)}`,
    };
  }
  const rows: CompareRow[] = codes.map((code) => {
    const recs = table.get(code);
    if (!recs) return { code, name: null, record: null, reason: "This code is not in the dataset." };
    const validated = applyValidation(recs.filter((r) => r.value !== null));
    const latest = validated.at(-1) ?? null;
    return { code, name: recs[0]?.location.name ?? null, record: latest, reason: latest ? undefined : "The dataset has no value for this country." };
  });
  const years = rows.filter((r) => r.record).map((r) => r.record!.time.validFrom.slice(0, 4));
  const counts = new Map<string, number>();
  for (const y of years) counts.set(y, (counts.get(y) ?? 0) + 1);
  const year = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0]?.[0] ?? null;
  const peers = rows.filter((r) => r.record && r.record.time.validFrom.startsWith(year ?? "-"));
  const vals = peers.map((r) => r.record!.value as number);
  for (const r of peers) r.rank = rankOf(r.record!.value as number, vals, true);
  const unranked = rows.filter((r) => r.record && r.rank === undefined).length;
  return {
    ...base,
    rows,
    ranking: {
      year,
      rankedCount: peers.length,
      normalised: NORMALISED.has(indicator),
      note:
        (year ? `Ranked by value for ${year}, highest first.` : "No ranking.") +
        (unranked ? ` ${unranked} ${unranked === 1 ? "country has" : "countries have"} a latest value from another year and ${unranked === 1 ? "is" : "are"} not ranked.` : "") +
        (NORMALISED.has(indicator) ? "" : " This is a national total: it is not normalised by population or area."),
    },
  };
}

/** Countries (ISO 3166-1 alpha-3) and the OWID world aggregate that appear in the OWID CO₂ dataset. */
export async function listCountries(): Promise<{ status: "ok" | "unavailable"; entities: { code: string; name: string }[]; reason?: string }> {
  try {
    const table = await fetchOwidTable("co2_emissions_per_capita");
    const entities = [...table.entries()]
      .map(([code, recs]) => ({ code, name: recs[0]?.location.name ?? code }))
      .filter((e) => /^[A-Z]{3}$/.test(e.code) || e.code === "OWID_WRL")
      .sort((a, b) => (a.code === "OWID_WRL" ? -1 : b.code === "OWID_WRL" ? 1 : a.name.localeCompare(b.name)));
    return { status: "ok", entities };
  } catch (e) {
    return { status: "unavailable", entities: [], reason: errorText(e) };
  }
}

// ── Cross-section (correlation across countries) ─────────────────────────────

export interface CrossSectionResponse {
  x: string;
  y: string;
  year: string | null;
  points: { code: string; name: string; x: number; y: number; xRecordId: string; yRecordId: string }[];
  correlation: CorrelationResult | Insufficient;
  attribution: Attribution[];
  notes: string[];
  unavailableReason?: string;
}

/** Two OWID indicators across countries for one year: the most recent year with the most pairs (within the last 5 years of data). */
export async function crossSection(x: string, y: string, year?: string): Promise<CrossSectionResponse> {
  const notes = [
    METHODS.correlation.limitations[0],
    "Countries only (ISO codes); regional and world aggregates are excluded so no country is counted twice.",
    "Each point is one country in one year. The relationship between countries says nothing about change within a country.",
  ];
  let tx: Map<string, ProvenanceRecord[]>;
  let ty: Map<string, ProvenanceRecord[]>;
  try {
    [tx, ty] = await Promise.all([fetchOwidTable(x), fetchOwidTable(y)]);
  } catch (e) {
    return { x, y, year: null, points: [], correlation: { status: "insufficient", reason: "No data.", n: 0 }, attribution: attributionFor("owid"), notes, unavailableReason: `Data unavailable from Our World in Data right now: ${errorText(e)}` };
  }
  const pairsFor = (yr: string) => {
    const pts: CrossSectionResponse["points"] = [];
    for (const [code, xs] of tx) {
      if (!/^[A-Z]{3}$/.test(code)) continue;
      const rx = xs.find((r) => r.time.validFrom.startsWith(yr) && r.value !== null);
      const ry = ty.get(code)?.find((r) => r.time.validFrom.startsWith(yr) && r.value !== null);
      if (rx && ry) pts.push({ code, name: rx.location.name ?? code, x: rx.value as number, y: ry.value as number, xRecordId: rx.id, yRecordId: ry.id });
    }
    return pts;
  };
  let chosen = year ?? null;
  if (!chosen) {
    const latestYear = Math.max(...[...tx.values()].flatMap((rs) => rs.filter((r) => r.value !== null).map((r) => Number(r.time.validFrom.slice(0, 4)))));
    let best = -1;
    for (let yr = latestYear; yr > latestYear - 5; yr--) {
      const n = pairsFor(String(yr)).length;
      if (n > best * 1.1) {
        best = n;
        chosen = String(yr);
      }
    }
  }
  const points = chosen ? pairsFor(chosen) : [];
  return { x, y, year: chosen, points, correlation: pearson(points.map((p) => [p.x, p.y])), attribution: attributionFor("owid"), notes };
}

// ── Global overview ──────────────────────────────────────────────────────────

export interface OverviewItem {
  indicator: Pick<IndicatorDefinition, "code" | "name" | "unitLabel" | "family" | "category" | "availability" | "kinds" | "explanation" | "sources">;
  status: "ok" | "unavailable" | "pending" | "needs_place";
  /** What the value describes, in words (current conditions, last 30 days, since 1995) */
  view: string;
  summary: AnalysisSummary | null;
  /** Recent records for a sparkline, past only */
  spark: { t: string; v: number | null }[];
  reason?: string;
}

export interface OverviewResponse {
  query: { lat?: number; lon?: number; country: string };
  families: { family: IndicatorFamily; label: string; items: OverviewItem[] }[];
  generatedAt: string;
}

type ViewSpec = { indicator: string; view: string; query: (ctx: { lat?: number; lon?: number; country: string; now: Date }) => IndicatorQuery | null; aggregate?: Aggregation };

export const OVERVIEW_SINCE = 1995;

function ymd(d: Date) {
  return d.toISOString().slice(0, 10);
}
function daysAgo(now: Date, n: number) {
  const d = new Date(now);
  d.setUTCDate(d.getUTCDate() - n);
  return ymd(d);
}

const point = (indicator: string, mode: IndicatorQuery["mode"], extra: Partial<IndicatorQuery> = {}) => (c: { lat?: number; lon?: number; now: Date }) =>
  c.lat === undefined || c.lon === undefined ? null : ({ indicator, mode, lat: c.lat, lon: c.lon, ...extra } as IndicatorQuery);

/** What the overview shows for each operational indicator. Pending ones are listed with their reason. */
export const OVERVIEW_VIEWS: ViewSpec[] = [
  { indicator: "temperature_2m", view: "Current model value", query: point("temperature_2m", "current") },
  { indicator: "relative_humidity_2m", view: "Current model value", query: point("relative_humidity_2m", "current") },
  { indicator: "surface_pressure", view: "Current model value", query: point("surface_pressure", "current") },
  { indicator: "wind_speed_10m", view: "Current model value", query: point("wind_speed_10m", "current") },
  { indicator: "precipitation_sum", view: "Daily totals, last 30 days (reanalysis)", query: (c) => point("precipitation_sum", "series", { from: daysAgo(c.now, 30), to: daysAgo(c.now, 1) })(c) },
  { indicator: "pm25", view: "Current value", query: point("pm25", "current") },
  { indicator: "no2", view: "Current value", query: point("no2", "current") },
  { indicator: "o3", view: "Current value", query: point("o3", "current") },
  { indicator: "european_aqi", view: "Current model value", query: point("european_aqi", "current") },
  { indicator: "global_temperature_anomaly", view: `Annual means since ${OVERVIEW_SINCE}`, query: () => ({ indicator: "global_temperature_anomaly", mode: "series", from: `${OVERVIEW_SINCE}-01-01` }), aggregate: "annual" },
  { indicator: "co2_concentration", view: `Monthly means since ${OVERVIEW_SINCE}`, query: () => ({ indicator: "co2_concentration", mode: "series", from: `${OVERVIEW_SINCE}-01-01` }) },
  { indicator: "co2_emissions_total", view: `Annual totals since ${OVERVIEW_SINCE}`, query: (c) => ({ indicator: "co2_emissions_total", mode: "series", country: c.country, from: `${OVERVIEW_SINCE}-01-01` }) },
  { indicator: "co2_emissions_per_capita", view: `Annual values since ${OVERVIEW_SINCE}`, query: (c) => ({ indicator: "co2_emissions_per_capita", mode: "series", country: c.country, from: `${OVERVIEW_SINCE}-01-01` }) },
  { indicator: "river_discharge", view: "Daily simulated values, last 30 days", query: point("river_discharge", "series") },
  { indicator: "renewable_share_electricity", view: `Annual values since ${OVERVIEW_SINCE}`, query: (c) => ({ indicator: "renewable_share_electricity", mode: "series", country: c.country, from: `${OVERVIEW_SINCE}-01-01` }) },
  { indicator: "carbon_intensity_electricity", view: `Annual values since ${OVERVIEW_SINCE}`, query: (c) => ({ indicator: "carbon_intensity_electricity", mode: "series", country: c.country, from: `${OVERVIEW_SINCE}-01-01` }) },
];

function pick(def: IndicatorDefinition): OverviewItem["indicator"] {
  const { code, name, unitLabel, family, category, availability, kinds, explanation, sources } = def;
  return { code, name, unitLabel, family, category, availability, kinds, explanation, sources };
}

/** Indicators left out of the overview on purpose (shown elsewhere or duplicates of a shown one). */
const OVERVIEW_SKIP = new Set(["temperature_2m_max", "temperature_2m_min", "wind_direction_10m", "wind_speed_2m", "pm10", "shortwave_radiation"]);

export async function overview(ctx: { lat?: number; lon?: number; country: string; now?: Date }): Promise<OverviewResponse> {
  const now = ctx.now ?? new Date();
  const items = await Promise.all(
    INDICATORS.filter((d) => !OVERVIEW_SKIP.has(d.code)).map(async (def): Promise<OverviewItem> => {
      if (def.status === "pending") return { indicator: pick(def), status: "pending", view: "Not integrated", summary: null, spark: [], reason: def.pendingReason };
      const spec = OVERVIEW_VIEWS.find((v) => v.indicator === def.code);
      if (!spec) return { indicator: pick(def), status: "pending", view: "Not on the overview", summary: null, spark: [], reason: "Available in the analytics workspace." };
      const q = spec.query({ ...ctx, now });
      if (!q) return { indicator: pick(def), status: "needs_place", view: spec.view, summary: null, spark: [], reason: "Choose a place to load this indicator." };
      const r = await analyseIndicator(q, { aggregate: spec.aggregate });
      const past = r.result.records.filter((x) => x.kind !== "forecast");
      return {
        indicator: pick(def),
        status: r.summary.status,
        view: spec.view,
        summary: r.summary,
        spark: past.slice(-60).map((x) => ({ t: x.time.validFrom, v: x.value })),
        reason: r.summary.unavailableReason ?? undefined,
      };
    }),
  );
  const families = (Object.keys(INDICATOR_FAMILIES) as IndicatorFamily[]).map((family) => ({ family, label: INDICATOR_FAMILIES[family], items: items.filter((i) => i.indicator.family === family) }));
  return { query: { lat: ctx.lat, lon: ctx.lon, country: ctx.country }, families, generatedAt: now.toISOString().replace(/\.\d{3}Z$/, "Z") };
}

// ── Insights ─────────────────────────────────────────────────────────────────

export interface InsightsResponse {
  insights: Insight[];
  runs: RuleRun[];
  generatedAt: string;
}

function notRun(o: { ruleId: string; version: number; name: string }, target: string, detail: string): RuleOutput {
  return { run: { ...o, target, outcome: "not_run", detail } };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Fetches with one retry when the local token bucket is momentarily empty (many windows in a row). */
async function fetchPatiently(q: IndicatorQuery) {
  let r = await getIndicatorData(q);
  if (r.status !== "ok" && r.attempts.some((a) => a.error?.startsWith("Local request budget"))) {
    await sleep(700);
    r = await getIndicatorData(q);
  }
  return r;
}

export async function runInsights(ctx: { countries: string[]; lat?: number; lon?: number; placeName?: string; now?: Date }): Promise<InsightsResponse> {
  const now = ctx.now ?? new Date();
  const outputs: RuleOutput[] = [];
  const unavailable = (rule: { id: string; version: number; name: string }, target: string, r: IndicatorResult) =>
    notRun({ ruleId: rule.id, version: rule.version, name: rule.name }, target, r.unavailableReason ?? "No data.");

  // Global records: GISTEMP monthly and annual, Mauna Loa monthly.
  const [gMonthly, gAnnual, co2] = await Promise.all([
    getIndicatorData({ indicator: "global_temperature_anomaly", mode: "series" }),
    getIndicatorData({ indicator: "global_temperature_anomaly", mode: "series" }, { aggregate: "annual" }),
    getIndicatorData({ indicator: "co2_concentration", mode: "series" }),
  ]);
  outputs.push(gMonthly.status === "ok" ? rankRule(gMonthly.records, "P1M") : unavailable(RULES.monthRank, "Global surface temperature anomaly", gMonthly));
  outputs.push(gAnnual.status === "ok" ? rankRule(gAnnual.records, "P1Y") : unavailable(RULES.yearRank, "Global surface temperature anomaly", gAnnual));
  outputs.push(co2.status === "ok" ? growthRangeRule(co2.records) : unavailable(RULES.growthRange, "Atmospheric CO₂ (Mauna Loa)", co2));

  // Country records from OWID.
  const countryIndicators = ["co2_emissions_per_capita", "renewable_share_electricity", "carbon_intensity_electricity"];
  for (const country of ctx.countries.slice(0, 6)) {
    const results = await Promise.all(countryIndicators.map((indicator) => getIndicatorData({ indicator, mode: "series", country })));
    results.forEach((r, i) => {
      const name = getIndicator(countryIndicators[i])!.name;
      outputs.push(r.status === "ok" ? growthRangeRule(r.records) : unavailable(RULES.growthRange, `${name}, ${country}`, r));
    });
  }

  // Place: last 30 complete days vs the same window in the previous 10 years (reanalysis).
  if (ctx.lat !== undefined && ctx.lon !== undefined) {
    const place = ctx.placeName ?? `${ctx.lat.toFixed(2)}, ${ctx.lon.toFixed(2)}`;
    // The archive lags by several days; end the window 6 days ago so every day is published.
    const end = new Date(now);
    end.setUTCDate(end.getUTCDate() - 6);
    const windows: { from: string; to: string }[] = [];
    for (let k = 0; k <= WINDOW_YEARS; k++) {
      const e = new Date(end);
      e.setUTCFullYear(e.getUTCFullYear() - k);
      const s = new Date(e);
      s.setUTCDate(s.getUTCDate() - (WINDOW_DAYS - 1));
      windows.push({ from: ymd(s), to: ymd(e) });
    }
    for (const indicator of ["temperature_2m", "precipitation_sum"]) {
      const recs: ProvenanceRecord[][] = [];
      let failed: IndicatorResult | null = null;
      for (const w of windows) {
        const r = await fetchPatiently({ indicator, mode: "series", lat: ctx.lat, lon: ctx.lon, from: w.from, to: w.to });
        if (r.status !== "ok") {
          failed = r;
          break;
        }
        recs.push(r.records);
      }
      // Every window must come from the same source: a fallback mid-way would mix grids.
      const sources = new Set(recs.flat().map((r) => r.source.providerId));
      if (failed) outputs.push(unavailable(RULES.windowRank, `${getIndicator(indicator)!.name}, ${place}`, failed));
      else if (sources.size > 1) outputs.push(notRun({ ruleId: RULES.windowRank.id, version: RULES.windowRank.version, name: RULES.windowRank.name }, `${getIndicator(indicator)!.name}, ${place}`, "Windows came from different sources after a fallback; not compared."));
      else outputs.push(windowRankRule(recs, place));
    }
  }

  return {
    insights: outputs.filter((o) => o.insight).map((o) => o.insight!),
    runs: outputs.map((o) => o.run),
    generatedAt: now.toISOString().replace(/\.\d{3}Z$/, "Z"),
  };
}
