import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { evidenceUrl, incidentsUrl, NEPAL_BOUNDS, NEPAL_VIEW, viewKey } from "@/app/map/map-requests";
import { MAPLIBRE_URL, MAPLIBRE_VERSION, MAPLIBRE_WORKER_URL } from "@/lib/maplibre";

/** Map request keys and the vendored MapLibre URLs (Prompt 3, map performance). */
describe("hazard map request keys", () => {
  it("gives every view that contains all of Nepal the same key, so the first and fitted views share one request", () => {
    expect(viewKey(NEPAL_BOUNDS)).toBe(NEPAL_VIEW);
    expect(viewKey([79, 24.5, 89, 32])).toBe(NEPAL_VIEW);
    expect(viewKey([70, 15, 100, 40])).toBe(NEPAL_VIEW);
  });

  it("snaps closer views to a 0.5° grid with a margin, so small pans reuse the request", () => {
    expect(viewKey([85.2, 27.6, 85.5, 27.8])).toBe("84.5,27,86,28.5");
    expect(viewKey([85.21, 27.61, 85.49, 27.79])).toBe(viewKey([85.2, 27.6, 85.5, 27.8]));
  });

  it("never asks for a box outside the API's allowed region", () => {
    const k = viewKey([74.9, 19.9, 95.1, 35.1]).split(",").map(Number);
    expect(k[0]).toBeGreaterThanOrEqual(75);
    expect(k[1]).toBeGreaterThanOrEqual(20);
    expect(k[2]).toBeLessThanOrEqual(95);
    expect(k[3]).toBeLessThanOrEqual(35);
  });

  it("builds the same URLs the API validates", () => {
    expect(incidentsUrl({ view: NEPAL_VIEW })).toBe("/api/sachet/map/features?layer=incidents&bbox=79.5%2C25.5%2C89%2C31");
    expect(incidentsUrl({ view: "84.5,27,86,28.5", hazard: "flood", from: "2026-12-01", status: "verified" })).toBe(
      "/api/sachet/map/features?layer=incidents&bbox=84.5%2C27%2C86%2C28.5&hazard=flood&from=2026-12-01&status=verified",
    );
    expect(evidenceUrl(NEPAL_VIEW, "")).toBe("/api/sachet/map/features?layer=evidence&bbox=79.5,25.5,89,31");
    expect(evidenceUrl(NEPAL_VIEW, "rain")).toContain("&hazard=rain");
  });
});

describe("vendored MapLibre", () => {
  it("MAPLIBRE_VERSION matches the installed package, so the versioned URLs change with every upgrade", () => {
    const require = createRequire(import.meta.url);
    const pkg = JSON.parse(readFileSync(require.resolve("maplibre-gl/package.json"), "utf8")) as { version: string };
    expect(MAPLIBRE_VERSION).toBe(pkg.version);
    expect(MAPLIBRE_URL).toBe(`/vendor/maplibre-gl.mjs?v=${pkg.version}`);
    expect(MAPLIBRE_WORKER_URL).toBe(`/vendor/maplibre-gl-worker.mjs?v=${pkg.version}`);
  });
});
