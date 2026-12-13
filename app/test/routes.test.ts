import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedCache } from "@/adapters/shared/client";
import { fixture } from "./helpers";

/** Route handlers for the Prompt 04 endpoints, replaying recorded responses. No live API is called. */
function routeFetch() {
  return vi.fn(async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    const table: [string, string][] = [
      ["data.giss.nasa.gov", "gistemp-glb-full.csv"],
      ["gml.noaa.gov", "noaa-gml-co2-mm-mlo-2010-excerpt.csv"],
      ["co-emissions-per-capita", "owid-co2-per-capita-2005-excerpt.csv"],
      ["share_of_generation", "owid-renewable-share-2005-excerpt.csv"],
      ["metric=carbon_intensity", "owid-carbon-intensity-2005-excerpt.csv"],
    ];
    const hit = table.find(([k]) => url.includes(k));
    if (!hit) return new Response("not found", { status: 404 });
    return new Response(fixture(hit[1]), { status: 200 });
  });
}

let ip = 0;
const req = (path: string) => new Request(`http://localhost${path}`, { headers: { "x-forwarded-for": `10.0.0.${++ip % 250}` } });

beforeEach(() => {
  sharedCache.clear();
  vi.useFakeTimers({ now: new Date("2026-12-13T08:00:00Z"), toFake: ["Date"] });
  vi.stubGlobal("fetch", routeFetch());
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.resetModules();
});

describe("/api/analysis", () => {
  it("rejects an unknown indicator and a malformed window", async () => {
    const { GET } = await import("@/app/api/analysis/route");
    expect((await GET(req("/api/analysis?indicator=nope"))).status).toBe(400);
    expect((await GET(req("/api/analysis?indicator=global_temperature_anomaly&window=1"))).status).toBe(400);
  });

  it("returns an analysis and an AI-ready summary for GISTEMP annual means", async () => {
    const { GET } = await import("@/app/api/analysis/route");
    const res = await GET(req("/api/analysis?indicator=global_temperature_anomaly&mode=series&aggregate=annual"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.result.status).toBe("ok");
    expect(body.analysis.trend.status).toBe("ok");
    expect(body.summary.schemaVersion).toBe("1.0");
    expect(body.summary.status).toBe("ok");
    expect(body.summary.currentObservation.kind).toBe("historical");
  });
});

describe("/api/compare", () => {
  it("requires a known country indicator and valid codes", async () => {
    const { GET } = await import("@/app/api/compare/route");
    expect((await GET(req("/api/compare?indicator=temperature_2m&countries=NPL"))).status).toBe(400);
    expect((await GET(req("/api/compare?indicator=co2_emissions_per_capita&countries=nepal!"))).status).toBe(400);
  });

  it("ranks countries within one shared year and names unknown codes", async () => {
    const { GET } = await import("@/app/api/compare/route");
    const res = await GET(req("/api/compare?indicator=co2_emissions_per_capita&countries=npl,USA,IND,ZZZ"));
    const body = await res.json();
    expect(body.query.countries).toEqual(["NPL", "USA", "IND", "ZZZ"]);
    const usa = body.rows.find((r: { code: string }) => r.code === "USA");
    const npl = body.rows.find((r: { code: string }) => r.code === "NPL");
    expect(usa.rank).toBeLessThan(npl.rank);
    expect(body.rows.find((r: { code: string }) => r.code === "ZZZ")).toMatchObject({ record: null });
    expect(body.ranking.normalised).toBe(true);
  });
});

describe("/api/cross-section", () => {
  it("refuses the same indicator on both axes", async () => {
    const { GET } = await import("@/app/api/cross-section/route");
    expect((await GET(req("/api/cross-section?x=renewable_share_electricity&y=renewable_share_electricity"))).status).toBe(400);
  });
});

describe("/api/overview", () => {
  it("returns four families and marks keyed sources pending, never as values", async () => {
    const { GET } = await import("@/app/api/overview/route");
    const res = await GET(req("/api/overview"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.families).toHaveLength(4);
    const items = body.families.flatMap((f: { items: unknown[] }) => f.items) as { status: string; summary: unknown }[];
    expect(items.some((i) => i.status === "pending")).toBe(true);
    for (const i of items.filter((x) => x.status !== "ok") as { summary: { status: string; currentObservation: unknown } | null }[])
      if (i.summary) expect(i.summary).toMatchObject({ status: "unavailable", currentObservation: null });
  });
});

describe("/api/insights", () => {
  it("requires lat and lon together", async () => {
    const { GET } = await import("@/app/api/insights/route");
    expect((await GET(req("/api/insights?lat=27.7"))).status).toBe(400);
  });

  it("reports every rule outcome for global and country targets", async () => {
    const { GET } = await import("@/app/api/insights/route");
    const body = await (await GET(req("/api/insights?countries=OWID_WRL"))).json();
    const ids = new Set(body.runs.map((r: { ruleId: string }) => r.ruleId));
    expect(ids.has("record-rank-month")).toBe(true);
    expect(ids.has("growth-outside-recent-range")).toBe(true);
    expect(body.insights.every((i: { detection: string }) => i.detection === "statistical")).toBe(true);
  });
});
