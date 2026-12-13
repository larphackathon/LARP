import type { ProvenanceRecord } from "@/core/provenance";
import { defineAdapter } from "../shared/define";
import { addPeriod, makeRecord, nowUtc } from "../shared/record";
import { ProviderError } from "../shared/resilience";

/**
 * NASA GISTEMP v4 global land-ocean index (CSV, keyless). Values are anomalies in °C relative to
 * 1951–1980 (stated in the provider's text table header). "***" means missing. Months after the
 * last published month are not emitted at all; past months marked "***" become null records.
 */
export const GISTEMP_URL = "https://data.giss.nasa.gov/gistemp/tabledata_v4/GLB.Ts+dSST.csv";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function parseGistemp(text: string, ctx: { retrievedAt: string; now?: Date }): ProvenanceRecord[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const hi = lines.findIndex((l) => l.startsWith("Year,"));
  if (hi < 0) throw new ProviderError("bad_response", "GISTEMP header row not found");
  const header = lines[hi].split(",");
  const col = (name: string) => header.indexOf(name);
  if (MONTHS.some((m) => col(m) < 0) || col("J-D") < 0) throw new ProviderError("bad_response", "GISTEMP columns changed");
  const now = ctx.now ?? new Date();
  const thisMonth = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const out: ProvenanceRecord[] = [];
  const base = {
    kind: "historical" as const,
    sourceId: "nasa-gistemp",
    datasetId: "gistemp-v4-glb-ts-dsst",
    datasetVersion: "v4",
    url: GISTEMP_URL,
    indicatorCode: "global_temperature_anomaly",
    unit: "K",
    upstream: [{ name: "NOAA GHCN v4 (stations)" }, { name: "NOAA ERSST v5 (ocean)" }],
    location: { lat: null, lon: null, scope: "global" as const, name: "Global land-ocean mean", spatialResolution: "global mean of a 2° × 2° analysis" },
    updateFrequency: "P1M",
    expectedLatency: "P15D",
    limitations: ["Baseline 1951–1980: do not compare directly with anomalies quoted against 1850–1900."],
  };
  const parse = (s: string | undefined) => (s === undefined || s.includes("*") || s.trim() === "" ? null : Number(s));
  for (const line of lines.slice(hi + 1)) {
    const cells = line.split(",");
    const year = Number(cells[0]);
    if (!Number.isInteger(year)) continue;
    MONTHS.forEach((m, i) => {
      const start = Date.UTC(year, i, 1);
      if (start >= thisMonth) return; // the month has not finished: nothing to report
      const v = parse(cells[col(m)]);
      const validFrom = new Date(start).toISOString().replace(".000Z", "Z");
      if (Number.isNaN(v)) throw new ProviderError("bad_response", `Unparseable value ${cells[col(m)]}`);
      out.push(
        makeRecord({
          ...base,
          originalVariable: `GLB.Ts+dSST ${m}`,
          value: v,
          time: { validFrom, validTo: addPeriod(validFrom, "month"), retrievedAt: ctx.retrievedAt },
          temporalResolution: "P1M",
          processing: { status: "as_reported", steps: ["°C anomaly read from CSV; recorded as K (same size for differences)"] },
          flags: v === null ? ["missing in source (***): not yet published or not available"] : [],
        }),
      );
    });
    const annual = parse(cells[col("J-D")]);
    if (annual !== null || year < now.getUTCFullYear()) {
      const validFrom = `${year}-01-01T00:00:00Z`;
      if (Date.UTC(year + 1, 0, 1) <= thisMonth || annual !== null) {
        out.push(
          makeRecord({
            ...base,
            originalVariable: "GLB.Ts+dSST J-D",
            value: annual,
            time: { validFrom, validTo: addPeriod(validFrom, "year"), retrievedAt: ctx.retrievedAt },
            temporalResolution: "P1Y",
            updateFrequency: "P1M",
            processing: { status: "as_reported", steps: ["annual January–December mean as published by GISS"] },
            flags: annual === null ? ["missing in source (***)"] : [],
          }),
        );
      }
    }
  }
  return out;
}

export const nasaGistemp = defineAdapter({
  id: "nasa-gistemp",
  serves: { global_temperature_anomaly: ["series", "current"] },
  client: { ratePerSecond: 0.5, burst: 3, policy: { timeoutMs: 15000 } },
  async fetch(q, client) {
    const { text } = await client.getText(GISTEMP_URL);
    let recs = parseGistemp(text, { retrievedAt: nowUtc() });
    if (q.mode === "current") {
      const monthly = recs.filter((r) => r.temporalResolution === "P1M" && r.value !== null);
      return monthly.slice(-1);
    }
    if (q.from) recs = recs.filter((r) => r.time.validFrom.slice(0, 10) >= q.from!);
    if (q.to) recs = recs.filter((r) => r.time.validFrom.slice(0, 10) <= q.to!);
    return recs;
  },
  async probe(client) {
    parseGistemp((await client.getText(GISTEMP_URL, 300)).text, { retrievedAt: nowUtc() });
  },
});
