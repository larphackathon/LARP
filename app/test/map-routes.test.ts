import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedCache } from "@/adapters/shared/client";
import { fixture } from "./helpers";

/** Route handlers for the Prompt 05 map endpoints, replaying recorded responses. No live API is called. */
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
let fetchMock: ReturnType<typeof vi.fn>;

function routeFetch() {
  return vi.fn(async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes("co-emissions-per-capita")) return new Response(fixture("owid-co2-per-capita-2005-excerpt.csv"), { status: 200 });
    if (url.includes("hansen") && url.includes("/3/4/2.png")) return new Response(PNG, { status: 200, headers: { "content-type": "image/png" } });
    if (url.includes("hansen")) return new Response("", { status: 404 });
    return new Response("blocked in tests", { status: 503 });
  });
}

let ip = 0;
const req = (path: string) => new Request(`http://localhost${path}`, { headers: { "x-forwarded-for": `10.1.0.${++ip % 250}` } });
const tileCtx = (layer: string, z: string, x: string, y: string) => ({ params: Promise.resolve({ layer, z, x, y }) });

beforeEach(() => {
  sharedCache.clear();
  vi.useFakeTimers({ now: new Date("2026-12-13T08:00:00Z"), toFake: ["Date"] });
  fetchMock = routeFetch();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.resetModules();
});

describe("/api/tiles", () => {
  it("serves only registered raster layers within their zoom and date range", async () => {
    const { GET } = await import("@/app/api/tiles/[layer]/[z]/[x]/[y]/route");
    expect((await GET(req("/api/tiles/x"), tileCtx("not-a-layer", "3", "4", "2"))).status).toBe(404);
    expect((await GET(req("/api/tiles/x"), tileCtx("country-co2-per-capita", "3", "4", "2"))).status).toBe(404);
    expect((await GET(req("/api/tiles/x"), tileCtx("hansen-loss", "3", "9", "2"))).status).toBe(400);
    expect((await GET(req("/api/tiles/x"), tileCtx("hansen-loss", "14", "1", "1"))).status).toBe(400);
    expect((await GET(req("/api/tiles/x"), tileCtx("gibs-truecolor", "3", "4", "2"))).status).toBe(400);
    expect((await GET(req("/api/tiles/x?date=2010-01-01"), tileCtx("gibs-truecolor", "3", "4", "2"))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("proxies an image and turns a missing upstream tile into a transparent one", async () => {
    const { GET } = await import("@/app/api/tiles/[layer]/[z]/[x]/[y]/route");
    const ok = await GET(req("/api/tiles/x"), tileCtx("hansen-loss", "3", "4", "2"));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("image/png");
    expect(ok.headers.get("cache-control")).toContain("max-age=86400");
    const empty = await GET(req("/api/tiles/x"), tileCtx("hansen-loss", "3", "5", "2"));
    expect(empty.status).toBe(200);
    expect(String(fetchMock.mock.calls[0][0])).toContain("storage.googleapis.com/earthenginepartners-hansen");
  });
});

describe("/api/map/layers", () => {
  it("lists the registry without upstream URLs", async () => {
    const { GET } = await import("@/app/api/map/layers/route");
    const body = await (await GET(req("/api/map/layers"))).json();
    const text = JSON.stringify(body);
    expect(text).not.toContain("gibs.earthdata.nasa.gov/wmts");
    expect(text).not.toContain("earthenginepartners-hansen");
    expect(text).toContain("fire-firms");
  });
});

describe("/api/map/countries", () => {
  it("validates the indicator and returns OWID values for one year", async () => {
    const { GET } = await import("@/app/api/map/countries/route");
    expect((await GET(req("/api/map/countries?indicator=nope"))).status).toBe(400);
    const res = await GET(req("/api/map/countries?indicator=co2_emissions_per_capita&year=2005"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.year).toBe(2005);
    expect(body.values.find((v: { iso3: string }) => v.iso3 === "BRA")).toBeTruthy();
  });
});

describe("/api/map/hotspots", () => {
  it("reports rules as not run when the grid source is unavailable, never inventing flags", async () => {
    const { GET } = await import("@/app/api/map/hotspots/route");
    const body = await (await GET(req("/api/map/hotspots"))).json();
    expect(body.hotspots).toEqual([]);
    expect(body.errors.length).toBeGreaterThan(0);
  });
});
