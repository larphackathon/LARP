import { describe, expect, it } from "vitest";
import { fixture, replay } from "./helpers";
import { areaWeightedMean, clusterByDistance, haversineKm, parseCoordinates, pointInGeometry, sphericalCentroid, withinKm } from "@/services/geo/geometry";
import { routeIsOnePlace } from "@/services/geo/spatial";
import { geocodeUrl } from "@/adapters/open-meteo";
import { countryAt, countryByCode } from "@/services/geo/countries";
import { forecastRecords, gridLayer, gridPoints, parseMulti, pm25Records, type GridSnapshot } from "@/services/geo/grid";
import { scanHotspots } from "@/services/geo/hotspots";
import { ProvenanceRecordSchema } from "@/core/provenance";
import { MAP_LAYERS, getMapLayer, upstreamTileUrl, type RasterLayer } from "@/config/map-layers";
import { TileSource } from "@/adapters/tiles";
import { OpenMeteoResponse } from "@/adapters/open-meteo/parse";

const PTS = [
  { lat: 22.5, lon: 77.5 },
  { lat: 37.5, lon: 112.5 },
  { lat: 7.5, lon: 22.5 },
  { lat: -22.5, lon: 132.5 },
  { lat: 52.5, lon: 7.5 },
  { lat: -7.5, lon: -62.5 },
];
const AT = "2026-12-13T08:30:00Z";

function snapshot(): GridSnapshot {
  const f = forecastRecords(fixture("open-meteo-grid-forecast.json"), PTS, AT);
  const a = pm25Records(fixture("open-meteo-grid-air-quality.json"), PTS, AT);
  return { points: PTS, records: PTS.map((_, i) => [...f[i], a[i]]), errors: [], retrievedAt: AT };
}

describe("geometry", () => {
  it("haversine distance matches a known value (London to Paris about 344 km)", () => {
    expect(haversineKm({ lat: 51.5074, lon: -0.1278 }, { lat: 48.8566, lon: 2.3522 })).toBeCloseTo(343.6, 0);
  });
  it("point in polygon honours holes and multipolygons", () => {
    const square = { type: "Polygon" as const, coordinates: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]] as [number, number][][] };
    expect(pointInGeometry({ lat: 2, lon: 2 }, square)).toBe(true);
    expect(pointInGeometry({ lat: 5, lon: 5 }, square)).toBe(false);
    expect(pointInGeometry({ lat: 20, lon: 2 }, square)).toBe(false);
  });
  it("area-weighted mean weights by cos(latitude) and skips nulls", () => {
    const m = areaWeightedMean([{ lat: 0, value: 10 }, { lat: 60, value: 20 }, { lat: 30, value: null }]);
    // weights 1 and 0.5 → (10 + 10) / 1.5
    expect(m.mean).toBeCloseTo(13.333, 3);
    expect(m.skipped).toBe(1);
  });
  it("buffer query and clustering", () => {
    const pts = [{ lat: 0, lon: 0 }, { lat: 0, lon: 1 }, { lat: 0, lon: 40 }];
    expect(withinKm({ lat: 0, lon: 0 }, pts, 200).length).toBe(2);
    expect(clusterByDistance(pts, 200).map((c) => c.length).sort()).toEqual([1, 2]);
  });
  it("centroid is safe across the antimeridian", () => {
    const c = sphericalCentroid([{ lat: 0, lon: 179 }, { lat: 0, lon: -179 }])!;
    expect(Math.abs(c.lon)).toBeCloseTo(180, 3);
  });
  it("parses typed coordinates", () => {
    expect(parseCoordinates("27.7, 85.3")).toEqual({ lat: 27.7, lon: 85.3 });
    expect(parseCoordinates("33.9°S 151.2°E")).toEqual({ lat: -33.9, lon: 151.2 });
    expect(parseCoordinates("95, 10")).toBeNull();
    expect(parseCoordinates("Kathmandu")).toBeNull();
  });
});

describe("country boundaries", () => {
  it("finds the country under a point", () => {
    expect(countryAt({ lat: 27.7017, lon: 85.3206 })?.iso3).toBe("NPL");
    expect(countryAt({ lat: 23.8, lon: 90.4 })?.iso3).toBe("BGD");
    expect(countryAt({ lat: 48.86, lon: 2.35 })?.iso3).toBe("FRA"); // ISO -99 in Natural Earth, fixed from ADM0_A3
    expect(countryAt({ lat: 0, lon: -140 })).toBeNull(); // Pacific
  });
  it("looks up a country by code", () => {
    expect(countryByCode("BRA")?.properties.name).toBe("Brazil");
  });
});

describe("global sample grid", () => {
  it("has 216 points 15° apart", () => {
    const g = gridPoints();
    expect(g.length).toBe(216);
    expect(g[0]).toEqual({ lat: -52.5, lon: -172.5 });
  });
  it("parses the recorded multi-location forecast into valid records", () => {
    const recs = forecastRecords(fixture("open-meteo-grid-forecast.json"), PTS, AT);
    expect(recs.length).toBe(6);
    for (const rs of recs) for (const r of rs) expect(() => ProvenanceRecordSchema.parse(r)).not.toThrow();
    const t = recs[0].find((r) => r.indicator.code === "temperature_2m")!;
    expect(t.value).toBe(25.3);
    expect(t.kind).toBe("modelled");
    expect(t.location.requested).toEqual(PTS[0]);
    expect(t.location.lat).toBeCloseTo(22.53, 2); // the provider's grid cell, not the requested point
    expect(t.source.url).toContain("latitude=22.5&longitude=77.5");
    const rain = recs[4].filter((r) => r.indicator.code === "precipitation_sum");
    expect(rain.map((r) => r.value)).toEqual([16.2, 4.6, 0.03]);
    expect(rain.every((r) => r.kind === "forecast")).toBe(true);
  });
  it("computes the daily PM2.5 mean from 24 hourly values and says how", () => {
    const pm = pm25Records(fixture("open-meteo-grid-air-quality.json"), PTS, AT);
    expect(pm[0].value).toBe(39.7);
    expect(pm[0].processing.status).toBe("aggregated");
    expect(pm[0].processing.steps[0]).toContain("24 of 24");
    expect(pm[0].temporalResolution).toBe("P1D");
  });
  it("refuses a response with the wrong number of locations", () => {
    expect(() => parseMulti(fixture("open-meteo-grid-forecast.json"), OpenMeteoResponse, 5)).toThrow(/Expected 5/);
  });
  it("returns no mean when too few hours are present", () => {
    const raw = JSON.parse(fixture("open-meteo-grid-air-quality.json"));
    raw[0].hourly.pm2_5 = raw[0].hourly.pm2_5.map((v: number, i: number) => (i < 10 ? v : null));
    const pm = pm25Records(JSON.stringify(raw), PTS, AT);
    expect(pm[0].value).toBeNull();
    expect(pm[0].quality.flags[0]).toContain("10 of 24");
  });
  it("extracts one indicator layer", () => {
    const s = snapshot();
    expect(gridLayer(s, "temperature_2m").length).toBe(6);
    expect(gridLayer(s, "temperature_2m_max", 2).map((r) => r.value)).toEqual([24.4, -0.7, 37.8, 35, 10.2, 33.7]);
  });
});

describe("hotspot screening", () => {
  it("flags only values over the stated thresholds and traces them to records", () => {
    const scan = scanHotspots(snapshot());
    // Only the 22.5° N 77.5° E point crosses a threshold: PM2.5 39.7 µg/m³ ≥ 37.5. No 40 °C day, no 64.5 mm day.
    expect(scan.hotspots.length).toBe(1);
    const h = scan.hotspots[0];
    expect(h.rule.id).toBe("pm25_who");
    expect(h.location.country).toBe("IND");
    expect(h.measurement.peak).toBe(39.7);
    expect(h.measurement.level).toContain("interim target 3");
    expect(h.kind).toBe("modelled");
    expect(h.evidence.length).toBe(1);
    expect(h.limitations.join(" ")).toContain("does not identify a cause");
    expect(scan.rules.find((r) => r.id === "heat_forecast")?.status).toBe("nothing_flagged");
    expect(scan.rules.find((r) => r.id === "active_fire")?.status).toBe("not_run");
  });
  it("reports rules as not run when the source failed", () => {
    const s = snapshot();
    const empty: GridSnapshot = { ...s, records: s.records.map(() => []) };
    const scan = scanHotspots(empty);
    expect(scan.hotspots).toEqual([]);
    expect(scan.rules.filter((r) => ["heat_forecast", "heavy_rain_forecast", "pm25_who"].includes(r.id)).every((r) => r.status === "not_run")).toBe(true);
  });
});

describe("map layer registry and tile proxy", () => {
  it("every layer states kind, source, resolution, coverage and limitations", () => {
    for (const l of MAP_LAYERS) {
      expect(l.attribution.length).toBeGreaterThan(3);
      expect(l.resolution.length).toBeGreaterThan(3);
      expect(l.coverage.length).toBeGreaterThan(3);
      if (l.render !== "placeholder") expect(l.limitations.length).toBeGreaterThan(0);
    }
  });
  it("builds upstream URLs only for valid dates", () => {
    const tc = getMapLayer("gibs-truecolor") as RasterLayer;
    expect(upstreamTileUrl(tc, 2, 1, 3, "2026-12-12")).toBe(
      "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_NOAA20_CorrectedReflectance_TrueColor/default/2026-12-12/GoogleMapsCompatible_Level9/2/3/1.jpeg",
    );
    expect(upstreamTileUrl(tc, 2, 1, 3, "2010-01-01")).toBeNull(); // before the record starts
    expect(upstreamTileUrl(tc, 2, 1, 3)).toBeNull();
    const lc = getMapLayer("gibs-landcover") as RasterLayer;
    expect(upstreamTileUrl(lc, 1, 0, 0, "2019")).toContain("/2019-01-01/");
    expect(upstreamTileUrl(lc, 1, 0, 0, "2030")).toBeNull();
    const m = getMapLayer("gibs-merra2-temp") as RasterLayer;
    expect(upstreamTileUrl(m, 1, 0, 0, "2026-08-17")).toContain("/2026-08-01/");
    const hansen = getMapLayer("hansen-loss") as RasterLayer;
    expect(upstreamTileUrl(hansen, 3, 5, 3)).toBe("https://storage.googleapis.com/earthenginepartners-hansen/tiles/gfc_v1.13/loss_alpha/3/5/3.png");
  });
  it("turns an upstream 404 into an empty tile and a 503 into a ProviderError", async () => {
    const empty = new TileSource("jrc-gsw", replay([{ status: 404, body: "not found" }]).fetcher);
    expect((await empty.tile("https://example.test/a.png")).status).toBe("empty");
    const down = new TileSource("jrc-gsw", replay([{ status: 503, body: "x" }]).fetcher);
    await expect(down.tile("https://example.test/a.png")).rejects.toMatchObject({ code: "upstream_error" });
    const notImage = new TileSource("jrc-gsw", replay([{ status: 200, body: "<html>", headers: { "content-type": "text/html" } }]).fetcher);
    await expect(notImage.tile("https://example.test/a.png")).rejects.toMatchObject({ code: "bad_response" });
  });
});

describe("route and place search helpers", () => {
  it("flags a route whose points are all the same place, and only that", () => {
    expect(routeIsOnePlace([])).toBe(false);
    expect(routeIsOnePlace([[85.3, 27.7]])).toBe(false);
    expect(routeIsOnePlace([[85.3, 27.7], [85.3, 27.7]])).toBe(true);
    expect(routeIsOnePlace([[85.3, 27.7], [85.30001, 27.70001]])).toBe(true);
    expect(routeIsOnePlace([[85.3, 27.7], [83.98, 28.2]])).toBe(false);
  });

  it("builds a Nepal-limited geocoding URL only when a country is given", () => {
    expect(geocodeUrl("Pokhara", 8, "NP")).toContain("&countryCode=NP");
    expect(geocodeUrl("Pokhara")).not.toContain("countryCode");
    expect(geocodeUrl("Pokhara")).toContain("name=Pokhara");
  });
});
