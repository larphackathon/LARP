import { describe, expect, it } from "vitest";
import { classifyExposure, lineBBox, lineLengthKm, nearestOnRoute, parseRouteText, routeAreas, sampleRoute, validateRoute, type LonLat } from "@/services/geo/spatial";
import { haversineKm } from "@/services/geo/geometry";

/** Pure geometry behind the manual route check. No database, no network. */
const route: LonLat[] = [
  [84.3, 27.6],
  [84.5, 27.6],
];

describe("validateRoute", () => {
  it("accepts a valid route and measures it", () => {
    const v = validateRoute(route);
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.lengthKm).toBeCloseTo(haversineKm({ lon: 84.3, lat: 27.6 }, { lon: 84.5, lat: 27.6 }), 6);
  });

  it("rejects empty, single-point and malformed routes with a reason", () => {
    for (const bad of [[], null, "84,27", [[84.3, 27.6]], [[84.3, 27.6], [84.3, 27.6]], [[84.3, "x"], [84.5, 27.6]], [[84.3], [84.5, 27.6]], [[NaN, 27.6], [84.5, 27.6]]]) {
      const v = validateRoute(bad);
      expect(v.ok).toBe(false);
      if (!v.ok) expect(v.reason.length).toBeGreaterThan(10);
    }
  });

  it("rejects points outside Nepal, too short and too many points", () => {
    expect(validateRoute([[77.2, 28.6], [84.5, 27.6]]).ok).toBe(false); // Delhi
    expect(validateRoute([[84.3, 27.6], [84.3001, 27.6001]]).ok).toBe(false); // ~15 m
    const many = Array.from({ length: 201 }, (_, i) => [84 + i * 0.001, 27.6] as LonLat);
    expect(validateRoute(many).ok).toBe(false);
  });

  it("drops consecutive duplicate points but never moves a point", () => {
    const v = validateRoute([[84.3, 27.6], [84.3, 27.6], [84.5, 27.6]]);
    expect(v.ok && v.removedDuplicates).toBe(1);
    expect(v.ok && v.coordinates).toEqual(route);
  });
});

describe("nearestOnRoute and classifyExposure", () => {
  it("finds a point on the line at zero distance and its position along the route", () => {
    const n = nearestOnRoute({ lat: 27.6, lon: 84.4 }, route);
    expect(n.distanceKm).toBeLessThan(0.01);
    expect(n.alongKm).toBeCloseTo(lineLengthKm(route) / 2, 1);
    expect(n.segmentIndex).toBe(0);
  });

  it("measures perpendicular distance for a nearby point (0.01° of latitude ≈ 1.1 km)", () => {
    const n = nearestOnRoute({ lat: 27.61, lon: 84.4 }, route);
    expect(n.distanceKm).toBeGreaterThan(1.0);
    expect(n.distanceKm).toBeLessThan(1.2);
  });

  it("uses the end point beyond the line's end, not the infinite line", () => {
    const n = nearestOnRoute({ lat: 27.6, lon: 84.6 }, route);
    expect(n.distanceKm).toBeGreaterThan(9);
    expect(n.alongKm).toBeCloseTo(lineLengthKm(route), 1);
  });

  it("classifies an intersection, a near-but-outside record and an approximate one", () => {
    expect(classifyExposure(0.2, 1, 0.1, 5)).toBe("within"); // intersects the buffer
    expect(classifyExposure(1.5, 1, 0.1, 5)).toBe("nearby"); // near but outside
    expect(classifyExposure(8, 1, 0.1, 5)).toBe("outside");
    // Approximate location: 1.5 km away with ±1 km precision may be inside, so it is kept and marked as uncertain
    expect(classifyExposure(1.5, 1, 1, 5)).toBe("possibly_within");
    // 0.8 km away with ±0.5 km: could be outside the 1 km buffer, so not "within"
    expect(classifyExposure(0.8, 1, 0.5, 5)).toBe("possibly_within");
  });
});

describe("routeAreas and sampling", () => {
  const square = (id: string, w: number, e: number) => ({
    id,
    name: id,
    geometry: { type: "Polygon" as const, coordinates: [[[w, 27.5], [e, 27.5], [e, 27.7], [w, 27.7], [w, 27.5]] as [number, number][]] },
    bbox: [w, 27.5, e, 27.7] as [number, number, number, number],
  });

  it("lists districts in order with the stretch inside each, and stretches outside every area", () => {
    const runs = routeAreas(route, [square("A", 84.25, 84.4), square("B", 84.4, 84.45)], 0.5);
    expect(runs.map((r) => r.id)).toEqual(["A", "B", null]);
    expect(runs[0].fromKm).toBe(0);
    expect(runs.at(-1)!.toKm).toBeCloseTo(lineLengthKm(route), 1);
  });

  it("samples both ends and every step", () => {
    const s = sampleRoute(route, 1);
    expect(s[0]).toMatchObject({ lon: 84.3, lat: 27.6, alongKm: 0 });
    expect(s.at(-1)!.lon).toBeCloseTo(84.5, 6);
    expect(s.length).toBeGreaterThan(19);
  });

  it("grows a bounding box by a distance", () => {
    const b = lineBBox(route, 11.0574);
    expect(b[1]).toBeCloseTo(27.5, 3);
    expect(b[3]).toBeCloseTo(27.7, 3);
    expect(b[0]).toBeLessThan(84.3);
  });

  it("parses lat, lon lines into lon, lat pairs and rejects bad lines", () => {
    expect(parseRouteText("27.6, 84.3\n27.6 84.5")).toEqual({ ok: true, coordinates: route });
    expect(parseRouteText("Bharatpur to Hetauda").ok).toBe(false);
  });
});
