# Implementation report: Prompt 05 (geospatial intelligence)

Details of layers, sources, methods and limitations are in `docs/geospatial.md`. Decisions 020–022 in
`docs/decisions.md`.

## Done

- `/geographic` rebuilt as a MapLibre workspace: 23 layers in five groups from one registry
  (`src/config/map-layers.ts`), with legend, opacity, time controls (play, compare two dates, annual slider),
  search (country, place, coordinates, "near me"), click readouts and deep links.
- Tile proxy `/api/tiles/...` for NASA GIBS, Hansen GFC and JRC GSW, each a `TileSource` adapter with timeout,
  retry, breaker and token bucket; registered in `src/core/sources.ts` so `/api/health` reports them.
- `/api/map/layers | boundaries | grid | countries | hotspots | region | legend/[layer]`.
- Geometry helpers, Natural Earth 1:110m boundaries, a 216-point Open-Meteo sample grid, hotspot screening with
  cited thresholds, and a Zod-validated region context (`RegionContextSchema`) ready for the AI assistant.
- Method docs `area_weighted_mean` and `hotspot_screening` in `src/services/methods.ts`.
- Indicator tables link to the map ("Show on the map").
- Tests: `test/geo.test.ts` (19) and `test/map-routes.test.ts` (5), from recorded fixtures.

## Checked

- Unit tests, `tsc --noEmit`, ESLint and `next build` pass.
- Production build run in a headless browser, desktop and 390 px mobile: fallback basemap, Hansen loss and JRC
  water layers render; hotspot ring and evidence panel render from fixture-based responses (visual check only).
- Real tiles and OpenFreeMap styles checked from a normal browser; this build container cannot reach
  Open-Meteo, GIBS or OpenFreeMap, so there the grid shows as unavailable, as designed.

## Not available

- Fires (FIRMS), deforestation alerts (GFW) and Sentinel imagery need keys or accounts: shown as unavailable.
- Temperature anomaly and water-change hotspot rules need a baseline dataset: listed as not run.
