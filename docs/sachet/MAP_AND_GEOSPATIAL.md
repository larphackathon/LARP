# Sachet map and geospatial data

Prompt 4, 13 Dec 2026. Page: `/map` (`app/src/app/map/`). How places and routes are checked is in
[LOCATION_AND_ROUTE_ASSESSMENT.md](LOCATION_AND_ROUTE_ASSESSMENT.md); the farmer page is in
[FIELD_SAFETY.md](FIELD_SAFETY.md).

## 1. Mapping stack and basemap

| Item | Choice | Terms |
| --- | --- | --- |
| Library | MapLibre GL JS 6 (existing, decisions 003 and 020; ARCHITECTURE D5) | BSD-3-Clause |
| Basemap | OpenFreeMap `positron` / `dark` vector styles | Free, no key; attribution "OpenFreeMap © OpenMapTiles Data from OpenStreetMap" shown by the map's attribution control. OSM data is ODbL |
| Fallback | A plain background style when the basemap cannot load within 10 s (offline, blocked host) | — |

The fallback style has no glyphs, so district text labels and cluster counts are not drawn in that state; the
footer under the map says so. Every other layer (district patterns, markers, route) still draws, and every map
fact is also in the lists beside the map.

## 2. Geographic data actually used

| Data | Source | Status |
| --- | --- | --- |
| 7 provinces, 77 districts (polygons + bbox) | `nepal-geojson` (MIT), simplified at 0.003° (decision 033) | Curated, indicative, **not an official survey** |
| Local levels (palikas) and wards | — | **Not loaded**: a licensed source (e.g. OCHA COD-AB) is needed. The UI says so wherever a place is described |
| Incident points | `incidents.lat/lon`, public views rounded to 3 decimals (~100 m) with `location_precision_m` | Only DEMO records are loaded (3 in Chitwan). No real wildlife or incident dataset is loaded |
| Evidence points | `evidence_records.lat/lon`: the point a provider was asked for (a district's representative point or a checked point) | Model grid values; they describe a cell kilometres wide |
| Assessments | `risk_assessments.area_id` + `lat/lon` | Drawn per district only when made at the district's representative point |

Sachet draws no roads, rivers, settlements, wildlife habitats or hazard zones: it has no verified dataset for
them and does not invent geometry. No polygon is ever drawn from invented coordinates.

## 3. Spatial queries

No PostGIS in the MVP (ARCHITECTURE D4). Spatial work is plain SQL bounding boxes on `lat/lon` columns plus
exact checks in TypeScript:

- `services/geo/geometry.ts` (existing): point-in-polygon, bbox, haversine.
- `services/geo/spatial.ts` (new, pure, tested): route validation, distance from a point to a line, position
  along the route, exposure classes, districts along a route, bbox growth.
- `services/sachet/map.ts`: `findIncidents` (public filter + bbox, event-date window, hazard, status, origin,
  source, paging), `evidenceInView` (latest stored value per area, indicator and kind in a bbox),
  `districtRiskLayer` (latest assessment per district and hazard, `DISTINCT ON`).

## 4. Layers (`/api/sachet/map/*`)

| Layer | Data | Default | Encoding |
| --- | --- | --- | --- |
| District estimate | `GET /api/sachet/map/risk` | on | Tint plus a line pattern per level (more lines = higher), label text when the basemap has glyphs. No fill = not assessed or expired |
| District boundaries | `GET /api/sachet/areas?level=district&format=geojson` | on | Thin outline; thick outline for the selected district |
| Incidents and reports | `GET /api/sachet/map/features?layer=incidents&bbox=…` | on | Marker shape by record type (below); clustered when glyphs are available |
| Stored inputs | `GET /api/sachet/map/features?layer=evidence&bbox=…` | off | Hollow triangle = forecast, diamond = model estimate, filled triangle = observation |
| Manual route | client state | — | Dashed purple line with white vertices |
| Not available | — | listed, disabled | Weather stations and AQ monitors (DHM no API, OpenAQ needs a key), FIRMS fire (needs key), official warnings (not connected), local-level boundaries (licence), habitats/roads/rivers (no verified data) |

Record types (`core/sachet-map.ts`, `MAP_RECORD_TYPES`), each with its own shape **and** label:
verified incident (filled circle), unverified report (hollow circle), historical record (square), forecast
(hollow triangle), model estimate (hollow diamond), observation (filled triangle), official warning (pentagon,
none connected). A dashed amber ring marks DEMO. A forecast never looks like an incident and an estimate never
looks like an official warning. Rejected and duplicate reports are never mapped.

District levels use the risk scale of the design addendum (glyph and words in lists) and, on the map, a pattern
per level, so the map reads in greyscale. "Not assessed" has no fill and is never "low".

## 5. Interactions

Pan, zoom (buttons, wheel, keyboard on the focused map), "All of Nepal" reset, district search (client-side
over the 77 names) or coordinates ("27.68, 84.43"), optional "Use my location", click a district (place
check), click a marker (detail panel: title, record type and meaning, hazard, area and coordinates with
precision, the right time with its label, value, freshness, severity as reported, source and attribution,
verification, DEMO note, links), click a cluster (zoom in). Hazard, event-date window and verification filters
apply to the incidents layer.

Accessible alternatives: "Records in view" lists every marker (and the records that could not be placed,
with "Location unavailable"); "All districts" lists every district with its estimate; the legend is text.

## 6. Performance

- Viewport fetching: the view is snapped to a 0.5° grid with a margin, so small pans reuse the same request;
  responses are shared for 60 s (`useApi`), stale responses are ignored on change.
- Feature responses are capped (`limit`, default 300) and say `truncated` so the page can ask to zoom in.
- District geometry is fetched once (1 h cache headers); the district risk layer is one small request.
- Clustering only when the style has glyphs (labels need fonts). No heatmaps or interpolated surfaces: the
  records are far too sparse.
- No offline mode is claimed.

## 7. Limitations

Indicative district boundaries; no local levels or wards; only DEMO incidents; model inputs are grid cells
several kilometres wide and placed at the point requested, not at a station; Nepal's terrain makes one grid
cell a poor summary of a district; one source per hazard, so conflicting sources cannot be detected yet;
evidence markers use the latest stored retrieval and may be stale (their freshness is shown).
