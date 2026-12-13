import type { ProvenanceRecord } from "@/core/provenance";
import { defineAdapter } from "../shared/define";
import { addPeriod, makeRecord, nowUtc } from "../shared/record";
import { ProviderError } from "../shared/resilience";

/**
 * NOAA GML Mauna Loa monthly mean CO₂ (CSV, keyless). The file's "unc" column is the provider's
 * uncertainty of the monthly mean; negative sdev/unc mark interpolated months (file header).
 * Station coordinates: Mauna Loa Observatory, 19.536° N, 155.576° W, 3,397 m (gml.noaa.gov/dv/site/?stacode=MLO, checked 13 Dec 2026).
 */
export const GML_CO2_URL = "https://gml.noaa.gov/webdata/ccgg/trends/co2/co2_mm_mlo.csv";

export function parseGmlCo2(text: string, ctx: { retrievedAt: string }): ProvenanceRecord[] {
  const rows = text.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#"));
  if (!rows.length || !rows[0].startsWith("year,month")) throw new ProviderError("bad_response", "CO₂ header row not found");
  const header = rows[0].split(",");
  const idx = (n: string) => {
    const i = header.indexOf(n);
    if (i < 0) throw new ProviderError("bad_response", `CO₂ column ${n} missing`);
    return i;
  };
  const [iy, im, iavg, isd, iunc, ind] = ["year", "month", "average", "sdev", "unc", "ndays"].map(idx);
  return rows.slice(1).map((line) => {
    const c = line.split(",");
    const year = Number(c[iy]);
    const month = Number(c[im]);
    const avg = Number(c[iavg]);
    const unc = Number(c[iunc]);
    const sdev = Number(c[isd]);
    if (!Number.isInteger(year) || !Number.isInteger(month)) throw new ProviderError("bad_response", "Bad year/month");
    const interpolated = unc < 0 || sdev < 0;
    const isSio = year < 1974 || (year === 1974 && month <= 4);
    const validFrom = `${year}-${String(month).padStart(2, "0")}-01T00:00:00Z`;
    const value = Number.isFinite(avg) && avg > 0 ? avg : null;
    return makeRecord({
      kind: "observed",
      sourceId: "noaa-gml-co2",
      datasetId: "co2_mm_mlo",
      url: GML_CO2_URL,
      indicatorCode: "co2_concentration",
      originalVariable: "average (monthly mean CO₂ mole fraction, dry air)",
      upstream: isSio ? [{ name: "Scripps Institution of Oceanography (C. D. Keeling)" }] : undefined,
      value,
      unit: "[ppm]",
      location: {
        lat: 19.5362,
        lon: -155.5763,
        scope: "station",
        name: "Mauna Loa Observatory, Hawaii",
        spatialResolution: "single station",
        elevationM: 3397,
      },
      time: { validFrom, validTo: addPeriod(validFrom, "month"), retrievedAt: ctx.retrievedAt },
      temporalResolution: "P1M",
      updateFrequency: "P1M",
      expectedLatency: "P1M",
      processing: { status: "as_reported", steps: [] },
      flags: [
        ...(interpolated ? ["interpolated month (negative sdev/unc in source)"] : []),
        ...(Number(c[ind]) >= 0 ? [`based on ${c[ind]} days of measurements`] : []),
        ...(year === 2022 && month === 12) || (year === 2023 && month <= 7) ? ["measured at Maunakea after the Mauna Loa eruption (provider note)"] : [],
      ],
      uncertainty:
        !interpolated && unc > 0 && value !== null
          ? {
              type: "interval",
              lower: Math.round((value - unc) * 100) / 100,
              upper: Math.round((value + unc) * 100) / 100,
              statement: `±${unc} ppm from the provider's "unc. of mon mean" column; the file does not state a confidence level.`,
            }
          : undefined,
    });
  });
}

export const noaaGmlCo2 = defineAdapter({
  id: "noaa-gml-co2",
  serves: { co2_concentration: ["series", "current"] },
  client: { ratePerSecond: 0.5, burst: 3, policy: { timeoutMs: 15000 } },
  async fetch(q, client) {
    const { text } = await client.getText(GML_CO2_URL);
    let recs = parseGmlCo2(text, { retrievedAt: nowUtc() });
    if (q.mode === "current") return recs.filter((r) => r.value !== null).slice(-1);
    if (q.from) recs = recs.filter((r) => r.time.validFrom.slice(0, 10) >= q.from!);
    if (q.to) recs = recs.filter((r) => r.time.validFrom.slice(0, 10) <= q.to!);
    return recs;
  },
});
