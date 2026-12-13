import { z } from "zod";
import type { ProvenanceRecord } from "@/core/provenance";
import { convert, toUcum } from "@/core/units";
import { defineAdapter, requirePoint, shiftDate, todayUtc } from "../shared/define";
import { addPeriod, makeRecord, nowUtc } from "../shared/record";
import { ProviderError } from "../shared/resilience";

/**
 * NASA POWER daily point API (keyless, CC BY 4.0). No rate limit is published, so the bucket is
 * conservative (1 request/s, burst 5). Values for days not yet processed come back as the
 * fill value (-999 in the header): they become null with a flag, never a number.
 */
const PARAMS: { param: string; indicator: string; unit: string }[] = [
  { param: "T2M", indicator: "temperature_2m", unit: "Cel" },
  { param: "PRECTOTCORR", indicator: "precipitation_sum", unit: "mm" },
  { param: "RH2M", indicator: "relative_humidity_2m", unit: "%" },
  { param: "WS2M", indicator: "wind_speed_2m", unit: "m/s" },
  { param: "ALLSKY_SFC_SW_DWN", indicator: "shortwave_radiation", unit: "W/m2" },
];

const PowerResponse = z.object({
  geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]).rest(z.number()) }),
  properties: z.object({ parameter: z.record(z.string(), z.record(z.string(), z.number())) }),
  header: z.object({ fill_value: z.number(), time_standard: z.string().optional(), sources: z.array(z.string()).optional(), api: z.object({ version: z.string() }).optional() }),
  parameters: z.record(z.string(), z.object({ units: z.string(), longname: z.string() })),
  messages: z.array(z.string()).optional(),
});

export function powerUrl(p: { lat: number; lon: number }, from: string, to: string) {
  const ymd = (s: string) => s.replaceAll("-", "");
  return (
    `https://power.larc.nasa.gov/api/temporal/daily/point?parameters=${PARAMS.map((x) => x.param).join(",")}` +
    `&community=AG&longitude=${p.lon}&latitude=${p.lat}&start=${ymd(from)}&end=${ymd(to)}&format=JSON&time-standard=UTC`
  );
}

export function parsePower(text: string, indicator: string, ctx: { url: string; requested: { lat: number; lon: number }; retrievedAt: string }): ProvenanceRecord[] {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ProviderError("bad_response", "Response was not JSON");
  }
  const parsed = PowerResponse.safeParse(json);
  if (!parsed.success) throw new ProviderError("bad_response", "Unexpected NASA POWER response shape");
  const r = parsed.data;
  if (r.header.time_standard && r.header.time_standard !== "UTC") throw new ProviderError("bad_response", "Expected UTC time standard");
  const spec = PARAMS.find((x) => x.indicator === indicator);
  if (!spec) throw new ProviderError("not_supported", `NASA POWER adapter does not map ${indicator}`);
  const series = r.properties.parameter[spec.param];
  const meta = r.parameters[spec.param];
  if (!series || !meta) throw new ProviderError("bad_response", `No ${spec.param} in response`);
  const from = toUcum(meta.units);
  if (!from) throw new ProviderError("bad_response", `Unrecognised unit "${meta.units}"`);
  const [lon, lat, elev] = r.geometry.coordinates;
  const fill = r.header.fill_value;
  return Object.entries(series).map(([day, raw]) => {
    const isFill = raw === fill;
    const orig = isFill ? null : raw;
    const conv = convert(orig, from, spec.unit);
    const validFrom = `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}T00:00:00Z`;
    return makeRecord({
      kind: "modelled",
      sourceId: "nasa-power",
      datasetId: "power-daily-point",
      datasetVersion: r.header.api?.version,
      url: ctx.url,
      indicatorCode: spec.indicator,
      originalVariable: `${spec.param} (${meta.longname})`,
      upstream: (r.header.sources ?? []).map((name) => ({ name })),
      value: conv.value,
      unit: conv.unit,
      original: conv.step || isFill ? { value: isFill ? fill : orig, unit: from } : undefined,
      location: {
        lat,
        lon,
        requested: ctx.requested,
        scope: "grid_cell",
        spatialResolution: spec.param.startsWith("ALLSKY") ? "1° × 1° (CERES/FLASHFlux)" : "0.5° × 0.625° (MERRA-2 / GEOS-IT)",
        elevationM: elev,
      },
      time: { validFrom, validTo: addPeriod(validFrom, "day"), retrievedAt: ctx.retrievedAt },
      temporalResolution: "P1D",
      updateFrequency: "P1D",
      expectedLatency: spec.param.startsWith("ALLSKY") ? "P14D" : "P7D",
      processing: {
        status: conv.step ? "unit_converted" : "as_reported",
        steps: [...(conv.step ? [conv.step] : []), ...(isFill ? [`provider fill value ${fill} stored as null`] : [])],
      },
      flags: isFill ? [`fill value ${fill}: not yet processed or unavailable`] : [],
    });
  });
}

export const nasaPower = defineAdapter({
  id: "nasa-power",
  serves: Object.fromEntries(PARAMS.map((x) => [x.indicator, ["series"]])),
  client: { ratePerSecond: 1, burst: 5, policy: { timeoutMs: 15000 } },
  async fetch(q, client) {
    const p = requirePoint(q);
    const to = q.to ?? todayUtc();
    const from = q.from ?? shiftDate(to, -29);
    if (from < "1981-01-01") throw new ProviderError("not_supported", "NASA POWER daily meteorology starts in 1981");
    const url = powerUrl(p, from, to);
    const { text } = await client.getText(url);
    return parsePower(text, q.indicator, { url, requested: p, retrievedAt: nowUtc() });
  },
});
