import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedCache } from "@/adapters/shared/client";
import { fixture } from "./helpers";

/**
 * End-to-end through the service and route handlers with recorded responses. global fetch is
 * replaced by a router over fixtures, so no test reaches a live API.
 */
function routeFetch(overrides: Record<string, { status: number; body: string }> = {}) {
  return vi.fn(async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    for (const [host, res] of Object.entries(overrides)) if (url.includes(host)) return new Response(res.body, { status: res.status });
    const table: [string, string][] = [
      ["archive-api.open-meteo.com", "open-meteo-archive.json"],
      ["air-quality-api.open-meteo.com", "open-meteo-air-quality.json"],
      ["flood-api.open-meteo.com", "open-meteo-flood.json"],
      ["geocoding-api.open-meteo.com", "open-meteo-geocoding.json"],
      ["power.larc.nasa.gov", "nasa-power-daily.json"],
      ["data.giss.nasa.gov", "gistemp-glb-excerpt.csv"],
      ["gml.noaa.gov", "noaa-gml-co2-mm-mlo-excerpt.csv"],
      ["co-emissions-per-capita", "owid-co2-per-capita-excerpt.csv"],
      ["share_of_generation", "owid-renewable-share-excerpt.csv"],
      // Last: every other Open-Meteo host also contains "api.open-meteo.com".
      ["//api.open-meteo.com", "open-meteo-forecast.json"],
    ];
    const hit = table.find(([k]) => url.includes(k));
    if (!hit) return new Response("not found", { status: 404 });
    return new Response(fixture(hit[1]), { status: 200 });
  });
}

beforeEach(() => {
  sharedCache.clear();
  vi.useFakeTimers({ now: new Date("2026-12-13T07:00:00Z"), toFake: ["Date"] });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.resetModules();
});

describe("climate service", () => {
  it("returns validated current temperature from Open-Meteo with attribution", async () => {
    vi.stubGlobal("fetch", routeFetch());
    const { getIndicatorData } = await import("@/services/climate");
    const r = await getIndicatorData({ indicator: "temperature_2m", mode: "current", lat: 27.7017, lon: 85.3206 });
    expect(r.status).toBe("ok");
    expect(r.sourceId).toBe("open-meteo");
    expect(r.records[0]).toMatchObject({ value: 15.7, kind: "modelled" });
    expect(r.records[0].quality.validation.length).toBeGreaterThan(3);
    expect(r.attribution[0].attribution).toMatch(/Open-Meteo/);
  });

  it("falls back from OpenAQ (no key) to CAMS for PM2.5 and names the substitution", async () => {
    vi.stubGlobal("fetch", routeFetch());
    const { getIndicatorData } = await import("@/services/climate");
    const r = await getIndicatorData({ indicator: "pm25", mode: "current", lat: 27.7017, lon: 85.3206 });
    expect(r.status).toBe("ok");
    expect(r.substitution).toMatchObject({ preferred: "openaq", used: "open-meteo-air-quality" });
    expect(r.substitution!.reason).toMatch(/OPENAQ_API_KEY/);
    expect(r.records[0].kind).toBe("modelled");
    expect(r.records[0].source.substituteFor).toBe("openaq");
    expect(r.attempts[0]).toMatchObject({ sourceId: "openaq", outcome: "error" });
  });

  it("falls back between reanalysis sources when the preferred one is rate limited", async () => {
    vi.stubGlobal("fetch", routeFetch({ "archive-api.open-meteo.com": { status: 429, body: fixture("open-meteo-archive-429.json") } }));
    const { getIndicatorData } = await import("@/services/climate");
    const r = await getIndicatorData({ indicator: "temperature_2m", mode: "series", lat: 27.7017, lon: 85.3206, from: "2026-12-05", to: "2026-12-12" });
    expect(r.status).toBe("ok");
    expect(r.sourceId).toBe("nasa-power");
    expect(r.substitution).toMatchObject({ preferred: "open-meteo-archive", used: "nasa-power" });
  }, 20_000);

  it("returns an explicit unavailable result when every source fails, with no numbers", async () => {
    vi.stubGlobal("fetch", routeFetch({ "//api.open-meteo.com": { status: 503, body: "" } }));
    const { getIndicatorData } = await import("@/services/climate");
    const r = await getIndicatorData({ indicator: "surface_pressure", mode: "current", lat: 27.7, lon: 85.3 });
    expect(r.status).toBe("unavailable");
    expect(r.records).toEqual([]);
    expect(r.unavailableReason).toMatch(/Data unavailable from Open-Meteo Forecast right now/);
  }, 20_000);

  it("never falls back without a reviewed rule (surface pressure has none)", async () => {
    vi.stubGlobal("fetch", routeFetch({ "//api.open-meteo.com": { status: 503, body: "" } }));
    const { getIndicatorData } = await import("@/services/climate");
    const r = await getIndicatorData({ indicator: "surface_pressure", mode: "current", lat: 27.7, lon: 85.3 });
    expect(r.attempts.map((a) => a.sourceId)).toEqual(["open-meteo"]);
  }, 20_000);

  it("explains pending indicators instead of fetching", async () => {
    const f = routeFetch();
    vi.stubGlobal("fetch", f);
    const { getIndicatorData } = await import("@/services/climate");
    const r = await getIndicatorData({ indicator: "active_fire_count", mode: "current", lat: 0, lon: 0 });
    expect(r.status).toBe("unavailable");
    expect(r.unavailableReason).toMatch(/MAP_KEY/);
    expect(f).not.toHaveBeenCalled();
  });

  it("uses GISTEMP's published annual means rather than computing them", async () => {
    vi.stubGlobal("fetch", routeFetch());
    const { getIndicatorData } = await import("@/services/climate");
    const r = await getIndicatorData({ indicator: "global_temperature_anomaly", mode: "series" }, { aggregate: "annual" });
    expect(r.records.every((x) => x.temporalResolution === "P1Y" && x.processing.status === "as_reported")).toBe(true);
    expect(r.records.find((x) => x.time.validFrom.startsWith("2024"))!.value).toBe(1.28);
  });

  it("serves country data from OWID and the world aggregate", async () => {
    vi.stubGlobal("fetch", routeFetch());
    const { getIndicatorData } = await import("@/services/climate");
    const r = await getIndicatorData({ indicator: "renewable_share_electricity", mode: "current", country: "OWID_WRL" });
    expect(r.records[0]).toMatchObject({ value: 33.760456, time: { validFrom: "2025-01-01T00:00:00Z" } });
  });
});

describe("API routes", () => {
  it("/api/observations validates input and rejects bad coordinates", async () => {
    vi.stubGlobal("fetch", routeFetch());
    const { GET } = await import("@/app/api/observations/route");
    const res = await GET(new Request("http://localhost/api/observations?indicator=temperature_2m&lat=200&lon=0"));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe("invalid_input");
  });

  it("/api/observations rejects unknown indicators and over-long point ranges", async () => {
    const { GET } = await import("@/app/api/observations/route");
    expect((await GET(new Request("http://localhost/api/observations?indicator=made_up"))).status).toBe(400);
    const long = await GET(new Request("http://localhost/api/observations?indicator=temperature_2m&mode=series&lat=1&lon=1&from=2000-01-01&to=2026-01-01"));
    expect(long.status).toBe(400);
  });

  it("/api/conditions returns one result per indicator, each ok or explained", async () => {
    vi.stubGlobal("fetch", routeFetch());
    const { GET } = await import("@/app/api/conditions/route");
    const res = await GET(new Request("http://localhost/api/conditions?lat=27.7017&lon=85.3206"));
    const body = await res.json();
    expect(body.results).toHaveLength(10);
    for (const r of body.results) expect(r.status === "ok" || typeof r.unavailableReason === "string").toBe(true);
    expect(body.results.find((r: { indicator: string }) => r.indicator === "european_aqi").records[0].value).toBe(64);
  });

  it("/api/geocode returns places through the server", async () => {
    vi.stubGlobal("fetch", routeFetch());
    const { GET } = await import("@/app/api/geocode/route");
    const body = await (await GET(new Request("http://localhost/api/geocode?q=Kathmandu"))).json();
    expect(body.places[0].name).toBe("Kathmandu");
    expect(body.attribution.attribution).toMatch(/GeoNames/);
  });
});
