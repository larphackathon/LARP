import type { ProvenanceRecord } from "@/core/provenance";
import { defineAdapter } from "../shared/define";
import { addPeriod, makeRecord, nowUtc } from "../shared/record";
import { ProviderError } from "../shared/resilience";

/**
 * Our World in Data grapher CSV exports (keyless, CC BY 4.0). We request csvType=full: the
 * "filtered" export carries a country's last value forward to the newest year and labels it with
 * that year (with an __original_year column), which would misdate values. Checked 13 Dec 2026.
 */
interface ChartSpec {
  indicator: string;
  chartUrl: string;
  column: string;
  unit: string;
  upstream: { name: string; licence?: string }[];
  datasetId: string;
  method: string;
}

export const OWID_CHARTS: ChartSpec[] = [
  {
    indicator: "co2_emissions_total",
    chartUrl: "https://ourworldindata.org/grapher/annual-co2-emissions-per-country.csv?v=1&csvType=full&useColumnShortNames=true",
    column: "emissions_total",
    unit: "t",
    upstream: [{ name: "Global Carbon Budget (2026), Global Carbon Project", licence: "CC BY 4.0" }],
    datasetId: "owid-gcb-annual-co2",
    method: "Estimated from national energy and industry statistics with standard emission factors (GCB).",
  },
  {
    indicator: "co2_emissions_per_capita",
    chartUrl: "https://ourworldindata.org/grapher/co-emissions-per-capita.csv?v=1&csvType=full&useColumnShortNames=true",
    column: "emissions_total_per_capita",
    unit: "t/{person}",
    upstream: [
      { name: "Global Carbon Budget (2026), Global Carbon Project", licence: "CC BY 4.0" },
      { name: "Population based on various sources (2024)", licence: "CC BY 4.0" },
    ],
    datasetId: "owid-gcb-co2-per-capita",
    method: "Annual territorial fossil CO₂ divided by population (OWID processing).",
  },
  {
    indicator: "renewable_share_electricity",
    chartUrl:
      "https://ourworldindata.org/grapher/electricity-mix.csv?frequency=annual&metric=share_of_generation&source=renewables&v=1&csvType=full&useColumnShortNames=true",
    column: "renewable_share_of_electricity__pct",
    unit: "%",
    upstream: [{ name: "Ember (2026), Yearly Electricity Data", licence: "CC BY 4.0" }, { name: "Energy Institute, Statistical Review of World Energy (2026)" }],
    datasetId: "owid-ember-renewable-share",
    method: "Share of generation; Ember from 2000 (1990 for Europe), Energy Institute before (OWID processing).",
  },
  {
    indicator: "carbon_intensity_electricity",
    chartUrl:
      "https://ourworldindata.org/grapher/electricity-mix.csv?frequency=annual&metric=carbon_intensity&source=total&v=1&csvType=full&useColumnShortNames=true",
    column: "co2_intensity__gco2_kwh",
    unit: "g/(kW.h)",
    upstream: [{ name: "Ember (2026), Yearly Electricity Data", licence: "CC BY 4.0" }],
    datasetId: "owid-ember-carbon-intensity",
    method: "Lifecycle emissions per kWh generated (Ember).",
  },
];

/** Minimal CSV line splitter that honours double quotes (OWID quotes entity names with commas). */
export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else q = !q;
    } else if (ch === "," && !q) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

export function parseOwid(text: string, spec: ChartSpec, country: string, ctx: { retrievedAt: string }): ProvenanceRecord[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) throw new ProviderError("bad_response", "Empty CSV");
  const header = splitCsvLine(lines[0]);
  const [ie, ic, iy, iv] = ["entity", "code", "year", spec.column].map((n) => header.indexOf(n));
  if ([ie, ic, iy, iv].some((i) => i < 0)) throw new ProviderError("bad_response", `OWID columns changed (expected ${spec.column})`);
  if (header.some((h) => h.endsWith("__original_year"))) {
    throw new ProviderError("bad_response", "Carried-forward export detected; refusing values with shifted years");
  }
  const out: ProvenanceRecord[] = [];
  for (const line of lines.slice(1)) {
    const c = splitCsvLine(line);
    if (c[ic] !== country) continue;
    const year = Number(c[iy]);
    const raw = c[iv];
    const value = raw === "" ? null : Number(raw);
    if (!Number.isInteger(year) || (value !== null && !Number.isFinite(value))) throw new ProviderError("bad_response", "Bad row");
    const validFrom = `${String(year).padStart(4, "0")}-01-01T00:00:00Z`;
    out.push(
      makeRecord({
        kind: "historical",
        sourceId: "owid",
        datasetId: spec.datasetId,
        url: spec.chartUrl,
        indicatorCode: spec.indicator,
        originalVariable: spec.column,
        upstream: spec.upstream,
        value,
        unit: spec.unit,
        location: {
          lat: null,
          lon: null,
          scope: country.startsWith("OWID_") ? "global" : "country",
          country,
          name: c[ie],
          spatialResolution: "national total",
        },
        time: { validFrom, validTo: addPeriod(validFrom, "year"), retrievedAt: ctx.retrievedAt },
        temporalResolution: "P1Y",
        updateFrequency: "P1Y",
        expectedLatency: "P1Y",
        processing: { status: "as_reported", steps: [] },
        limitations: [spec.method],
      }),
    );
  }
  return out;
}

/**
 * Parses every entity with a code in one pass. Used for cross-country views (rankings,
 * cross-sections, the country list) so a large CSV is parsed once, not once per country.
 * Rows without a code (continents and income groups in OWID's export) are skipped: they have no
 * ISO code and their composition is defined by OWID, so they are not presented as countries.
 */
export function parseOwidAll(text: string, spec: ChartSpec, ctx: { retrievedAt: string }): Map<string, ProvenanceRecord[]> {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) throw new ProviderError("bad_response", "Empty CSV");
  const header = splitCsvLine(lines[0]);
  const ic = header.indexOf("code");
  if (ic < 0) throw new ProviderError("bad_response", "OWID columns changed (no code column)");
  const groups = new Map<string, string[]>();
  for (const line of lines.slice(1)) {
    const c = splitCsvLine(line)[ic];
    if (!c || !/^([A-Z]{3}|OWID_[A-Z]{3,4})$/.test(c)) continue;
    const g = groups.get(c) ?? [];
    g.push(line);
    groups.set(c, g);
  }
  const out = new Map<string, ProvenanceRecord[]>();
  for (const [code, rows] of groups) out.set(code, parseOwid([lines[0], ...rows].join("\n"), spec, code, ctx));
  return out;
}

const tableMemo = new Map<string, { storedAt: number; table: Map<string, ProvenanceRecord[]> }>();

/** All countries for one OWID indicator, through the adapter's cache, rate limit and breaker. */
export async function fetchOwidTable(indicator: string): Promise<Map<string, ProvenanceRecord[]>> {
  const spec = OWID_CHARTS.find((c) => c.indicator === indicator);
  if (!spec) throw new ProviderError("not_supported", `Our World in Data does not supply ${indicator} here`);
  const { text, storedAt } = await owid.client.getText(spec.chartUrl);
  const memo = tableMemo.get(indicator);
  if (memo && memo.storedAt === storedAt) return memo.table;
  try {
    // retrievedAt is when the cached response was fetched from the provider, not when we parsed it.
    const table = parseOwidAll(text, spec, { retrievedAt: new Date(storedAt).toISOString().replace(/\.\d{3}Z$/, "Z") });
    tableMemo.set(indicator, { storedAt, table });
    return table;
  } catch (e) {
    if (e instanceof ProviderError) throw e;
    throw new ProviderError("bad_response", "The provider's response could not be normalised");
  }
}

export const owid = defineAdapter({
  id: "owid",
  serves: Object.fromEntries(OWID_CHARTS.map((c) => [c.indicator, ["series", "current"]])),
  client: { ratePerSecond: 0.5, burst: 4, policy: { timeoutMs: 20000 } },
  async fetch(q, client) {
    if (!q.country) throw new ProviderError("not_supported", "A country code (ISO 3166-1 alpha-3, or OWID_WRL for the world) is required");
    const spec = OWID_CHARTS.find((c) => c.indicator === q.indicator)!;
    const { text } = await client.getText(spec.chartUrl);
    let recs = parseOwid(text, spec, q.country, { retrievedAt: nowUtc() });
    if (q.mode === "current") return recs.filter((r) => r.value !== null).slice(-1);
    if (q.from) recs = recs.filter((r) => r.time.validFrom.slice(0, 4) >= q.from!.slice(0, 4));
    if (q.to) recs = recs.filter((r) => r.time.validFrom.slice(0, 4) <= q.to!.slice(0, 4));
    return recs;
  },
});
