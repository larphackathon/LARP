import { describe, expect, it } from "vitest";
import { ProvenanceRecordSchema } from "@/core/provenance";
import { parseGistemp } from "@/adapters/nasa-gistemp";
import { parsePower } from "@/adapters/nasa-power";
import { parseGmlCo2 } from "@/adapters/noaa-gml";
import { currentRecords, dailyRecords, parseOpenMeteo } from "@/adapters/open-meteo/parse";
import { parseGeocoding } from "@/adapters/open-meteo";
import { OWID_CHARTS, parseOwid } from "@/adapters/owid";
import { ProviderError } from "@/adapters/shared/resilience";
import { fixture } from "./helpers";

const retrievedAt = "2026-12-13T07:00:00Z";
const requested = { lat: 27.7017, lon: 85.3206 };
const common = { sourceId: "open-meteo", datasetId: "test", url: "https://api.open-meteo.com/v1/forecast", retrievedAt, requested, spatialResolution: "grid", updateFrequency: "PT1H" };

describe("Open-Meteo forecast (recorded 13 Dec 2026)", () => {
  const r = parseOpenMeteo(fixture("open-meteo-forecast.json"));

  it("parses current values as modelled, in UTC, with the grid cell and the requested point", () => {
    const [t] = currentRecords(r, [{ variable: "temperature_2m", indicator: "temperature_2m", unit: "Cel" }], common, "instant");
    expect(t.kind).toBe("modelled");
    expect(t.value).toBe(15.7);
    expect(t.unit).toBe("Cel");
    expect(t.time.validFrom).toBe("2026-12-13T06:45:00Z");
    expect(t.time.retrievedAt).toBe(retrievedAt);
    expect(t.location).toMatchObject({ lat: 27.732864, lon: 85.34831, requested, scope: "grid_cell", elevationM: 1293 });
    expect(t.source.attribution).toMatch(/Open-Meteo/);
    expect(ProvenanceRecordSchema.safeParse(t).success).toBe(true);
  });

  it("keeps wind in m/s as requested and maps the degree sign to UCUM deg", () => {
    const recs = currentRecords(
      r,
      [
        { variable: "wind_speed_10m", indicator: "wind_speed_10m", unit: "m/s" },
        { variable: "wind_direction_10m", indicator: "wind_direction_10m", unit: "deg" },
      ],
      common,
      "instant",
    );
    expect(recs.map((x) => [x.value, x.unit])).toEqual([
      [0.46, "m/s"],
      [257, "deg"],
    ]);
  });

  it("labels daily forecast days as forecast with a one-day validity window", () => {
    const recs = dailyRecords(r, [{ variable: "precipitation_sum", indicator: "precipitation_sum", unit: "mm" }], common, { forecastFrom: "0000-00-00" });
    expect(recs).toHaveLength(3);
    expect(recs.every((x) => x.kind === "forecast")).toBe(true);
    expect(recs[0]).toMatchObject({ value: 5.5, time: { validFrom: "2026-12-13T00:00:00Z", validTo: "2026-12-14T00:00:00Z" }, temporalResolution: "P1D" });
  });

  it("converts km/h to m/s when the provider answers in km/h, keeping the original", () => {
    const kmh = parseOpenMeteo(JSON.stringify({ ...JSON.parse(fixture("open-meteo-forecast.json")), current_units: { time: "iso8601", wind_speed_10m: "km/h" }, current: { time: "2026-12-13T06:45", wind_speed_10m: 1.7 } }));
    const [w] = currentRecords(kmh, [{ variable: "wind_speed_10m", indicator: "wind_speed_10m", unit: "m/s" }], common, "instant");
    expect(w.value).toBeCloseTo(0.4722, 4);
    expect(w.original).toEqual({ value: 1.7, unit: "km/h" });
    expect(w.processing.status).toBe("unit_converted");
  });

  it("rejects an unknown unit instead of guessing", () => {
    const bad = parseOpenMeteo(JSON.stringify({ ...JSON.parse(fixture("open-meteo-forecast.json")), current_units: { time: "iso8601", temperature_2m: "°F" } }));
    expect(() => currentRecords(bad, [{ variable: "temperature_2m", indicator: "temperature_2m", unit: "Cel" }], common, "instant")).toThrow(ProviderError);
  });

  it("turns a provider error body into a ProviderError", () => {
    expect(() => parseOpenMeteo(fixture("open-meteo-archive-429.json"))).toThrow(/Hourly API request limit exceeded/);
  });

  it("refuses non-UTC responses", () => {
    expect(() => parseOpenMeteo(JSON.stringify({ ...JSON.parse(fixture("open-meteo-forecast.json")), utc_offset_seconds: 20700 }))).toThrow(/UTC/);
  });
});

describe("Open-Meteo archive, air quality, flood, geocoding", () => {
  it("archive daily means are modelled reanalysis records", () => {
    const recs = dailyRecords(parseOpenMeteo(fixture("open-meteo-archive.json")), [{ variable: "temperature_2m_mean", indicator: "temperature_2m", unit: "Cel" }], { ...common, sourceId: "open-meteo-archive" });
    expect(recs.map((r) => r.value)).toEqual([18.2, 17.5, 17.6, 17.3, 16.9]);
    expect(recs.every((r) => r.kind === "modelled")).toBe(true);
  });

  it("air quality maps μg/m³ to ug/m3 and EAQI to {EAQI}", () => {
    const r = parseOpenMeteo(fixture("open-meteo-air-quality.json"));
    const recs = currentRecords(
      r,
      [
        { variable: "pm2_5", indicator: "pm25", unit: "ug/m3" },
        { variable: "european_aqi", indicator: "european_aqi", unit: "{EAQI}" },
      ],
      { ...common, sourceId: "open-meteo-air-quality" },
      "PT1H",
    );
    expect(recs.map((x) => [x.indicator.code, x.value, x.unit, x.kind])).toEqual([
      ["pm25", 26.5, "ug/m3", "modelled"],
      ["european_aqi", 64, "{EAQI}", "modelled"],
    ]);
    expect(recs[0].time.validFrom).toBe("2026-12-13T06:00:00Z");
  });

  it("flood splits past (modelled) and future (forecast) days", () => {
    const recs = dailyRecords(parseOpenMeteo(fixture("open-meteo-flood.json")), [{ variable: "river_discharge", indicator: "river_discharge", unit: "m3/s" }], { ...common, sourceId: "open-meteo-flood" }, { forecastFrom: "2026-12-13" });
    expect(recs.map((r) => r.kind)).toEqual(["modelled", "forecast", "forecast", "forecast"]);
  });

  it("geocoding returns places with coordinates", () => {
    expect(parseGeocoding(fixture("open-meteo-geocoding.json"))[0]).toMatchObject({ name: "Kathmandu", lat: 27.70169, lon: 85.3206, countryCode: "NP" });
  });
});

describe("NASA POWER (recorded 13 Dec 2026)", () => {
  const text = fixture("nasa-power-daily.json");
  const ctx = { url: "https://power.larc.nasa.gov/api/temporal/daily/point", requested, retrievedAt };

  it("parses daily temperature and stores the -999 fill value as null with a flag", () => {
    const recs = parsePower(text, "temperature_2m", ctx);
    expect(recs).toHaveLength(8);
    expect(recs[0]).toMatchObject({ value: 12.97, kind: "modelled", time: { validFrom: "2026-12-05T00:00:00Z" } });
    const last = recs.at(-1)!;
    expect(last.value).toBeNull();
    expect(last.quality.flags.join(" ")).toMatch(/fill value -999/);
    expect(last.original).toEqual({ value: -999, unit: "Cel" });
  });

  it("converts MJ/m²/day to a daily mean in W/m² (×11.574)", () => {
    const fake = JSON.parse(text);
    fake.properties.parameter.ALLSKY_SFC_SW_DWN["20261205"] = 15.0;
    const [r] = parsePower(JSON.stringify(fake), "shortwave_radiation", ctx);
    expect(r.value).toBeCloseTo(173.6111, 3);
    expect(r.unit).toBe("W/m2");
    expect(r.processing.steps[0]).toMatch(/86,400/);
  });

  it("maps WS2M to the 2 m wind indicator, never to 10 m wind", () => {
    const recs = parsePower(text, "wind_speed_2m", ctx);
    expect(recs[0].indicator.code).toBe("wind_speed_2m");
  });

  it("uses the provider's grid cell coordinates", () => {
    expect(parsePower(text, "relative_humidity_2m", ctx)[0].location).toMatchObject({ lat: 27.702, lon: 85.321, elevationM: 1269.39 });
  });
});

describe("NASA GISTEMP (recorded 13 Dec 2026)", () => {
  const recs = parseGistemp(fixture("gistemp-glb-excerpt.csv"), { retrievedAt, now: new Date("2026-12-13T07:00:00Z") });

  it("reads monthly anomalies as historical global records", () => {
    const nov = recs.find((r) => r.time.validFrom === "2026-11-01T00:00:00Z" && r.temporalResolution === "P1M")!;
    expect(nov).toMatchObject({ value: 1.72, unit: "K", kind: "historical", location: { scope: "global" } });
  });

  it("does not emit months that have not ended, and marks past *** months as null", () => {
    expect(recs.some((r) => r.time.validFrom === "2026-12-01T00:00:00Z" && r.temporalResolution === "P1M")).toBe(false);
    const ann2026 = recs.find((r) => r.temporalResolution === "P1Y" && r.time.validFrom.startsWith("2026"));
    expect(ann2026).toBeUndefined();
    const ann2025 = recs.find((r) => r.temporalResolution === "P1Y" && r.time.validFrom.startsWith("2025"))!;
    expect(ann2025.value).toBe(1.19);
  });

  it("parses leading-dot negatives", () => {
    expect(recs.find((r) => r.time.validFrom === "1880-01-01T00:00:00Z" && r.temporalResolution === "P1M")!.value).toBe(-0.19);
  });
});

describe("NOAA GML Mauna Loa CO₂ (recorded 13 Dec 2026)", () => {
  const recs = parseGmlCo2(fixture("noaa-gml-co2-mm-mlo-excerpt.csv"), { retrievedAt });

  it("reads monthly means as observed station records with the provider's uncertainty", () => {
    const oct = recs.at(-1)!;
    expect(oct).toMatchObject({ value: 426.69, unit: "[ppm]", kind: "observed", location: { scope: "station", lat: 19.5362 } });
    expect(oct.uncertainty).toMatchObject({ type: "interval", lower: 426.56, upper: 426.82 });
    expect(oct.uncertainty!.statement).toMatch(/does not state a confidence level/);
  });

  it("flags interpolated months and gives them no uncertainty", () => {
    const first = recs[0];
    expect(first.quality.flags[0]).toMatch(/interpolated/);
    expect(first.uncertainty).toBeUndefined();
    expect(first.source.upstream?.[0].name).toMatch(/Scripps/);
  });
});

describe("Our World in Data (recorded 13 Dec 2026)", () => {
  const perCapita = OWID_CHARTS.find((c) => c.indicator === "co2_emissions_per_capita")!;
  const share = OWID_CHARTS.find((c) => c.indicator === "renewable_share_electricity")!;

  it("filters one country and keeps each value's real year", () => {
    const recs = parseOwid(fixture("owid-co2-per-capita-excerpt.csv"), perCapita, "NPL", { retrievedAt });
    expect(recs.map((r) => [r.time.validFrom.slice(0, 4), r.value])).toEqual([
      ["2022", 0.52439815],
      ["2023", 0.5166439],
      ["2024", 0.5328094],
      ["2025", 0.5442451],
    ]);
    expect(recs[0]).toMatchObject({ kind: "historical", unit: "t/{person}", location: { scope: "country", country: "NPL" } });
  });

  it("treats OWID_WRL as a global aggregate", () => {
    const recs = parseOwid(fixture("owid-renewable-share-excerpt.csv"), share, "OWID_WRL", { retrievedAt });
    expect(recs.at(-1)).toMatchObject({ value: 33.760456, location: { scope: "global" } });
  });

  it("refuses the filtered export that carries old values forward", () => {
    expect(() => parseOwid(fixture("owid-renewable-share-filtered-excerpt.csv"), share, "ZMB", { retrievedAt })).toThrow(/Carried-forward/);
  });
});
