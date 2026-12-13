# Location and route assessment

Prompt 4, 13 Dec 2026. Services: `services/sachet/assess.ts` (Prompt 3), `services/sachet/route.ts`,
`services/geo/spatial.ts`. UI: the "Place" and "Route" tabs on `/map`.

## 1. Choosing a place

- Click a district on the map, search a district name, type coordinates, use the "All districts" list, or open
  `/map?area=<id>` / `/map?lat=&lon=` (shareable).
- After a district click, "Check the exact point I clicked instead" switches to a point check.
- **Location permission:** "Use my location" is a button, never automatic. The page explains first that the
  browser will ask, that the position is rounded to 0.01° (about 1 km) before it is sent, and that Sachet does
  not store it. If permission is denied or unavailable, a message says so and search and map selection keep
  working. No third-party geocoder is used (district names come from Sachet's own areas table).
- Official names and boundaries are never derived from coordinates: a point is assigned to the district whose
  (indicative) polygon contains it, and the panel says "District · boundaries indicative".

## 2. Area assessment

`GET /api/sachet/assess` (Prompt 3) runs the rules for the district's representative point or the given point.
The panel shows: area name and level; which point was checked and that it is approximate; assessed time;
summary level and the hazards driving it; data availability per input (retrieved now / provider failed, last
stored real values used / unavailable); recorded incidents in the selected period (`/api/sachet/timeline`);
then one section per hazard.

Each hazard's **"Why this level?"** panel is built only from the backend output: the reason sentence; rule
set and version ("indicative, not validated"); the cited basis; every factor used (value, unit, data kind,
valid or event time, freshness, source); missing inputs; confidence and its reason; limitations; assessed
time; valid until (the next refresh due) or "Assessment expired"; the estimate notice; DEMO marking. An empty
factor list says "No evidence was available to this rule" instead of inventing one.

States handled: no observations or forecast (insufficient data with the missing input named), stale or expired
inputs (labelled; rules ignore them), provider unavailable (cached or unavailable status), incomplete geography
(local levels not loaded), unverified reports (counted only as excluded, shown as unverified), expired
assessments (badge), conflicting sources (stated as not detectable: one source per hazard). Insufficient data
is never shown as low concern.

Storage: district checks store at most one assessment set per place every 15 minutes (Prompt 3 policy), which
feeds the map's district layer. The Field Safety page never stores a point.

## 3. Route input

There is **no routing engine**. The person draws a **manual route** (click points on the map, or type
"latitude, longitude" lines as a keyboard alternative). It is labelled everywhere as "straight lines between the
points you placed, not road-network routing". Limits: 2–200 points, 50 m to 1,200 km, inside Nepal's extent;
consecutive duplicates are dropped; no point is ever moved or snapped. Buffer: 0.5, 1, 2 or 5 km (API 0.1–10).
No time window is offered: stored records have their own times, and there is no time-valid data along a route
beyond what the district assessments already carry.

## 4. Hazard intersection method (`POST /api/sachet/route`)

1. Validate the line (`validateRoute`) and sample it every 0.1–0.5 km to list the districts it passes through
   in order, with the km range inside each and any stretch outside known districts.
2. Incidents: bbox pre-filter in SQL (line bbox grown by the context distance), then the exact distance from
   each record to the nearest segment (local equirectangular projection per segment) and its position along
   the route.
3. Location uncertainty: each record's precision (public precision ≥ 100 m; unknown = 1 km) widens its distance
   range. **within**: the whole uncertainty circle is inside the buffer; **possibly within**: it overlaps the
   buffer (kept and marked approximate, never dropped); **nearby**: outside the buffer but within
   max(5 km, 3 × buffer), shown as context only; beyond that, not listed.
4. Per hazard: records, the latest stored assessment for each district on the route (expired ones marked "not
   current"; demo ones marked DEMO), districts not assessed yet, and stored inputs with freshness (stale and
   expired ones marked "not used as current").
5. Status per hazard: potential exposure (records within or possibly within the buffer, with the km range of
   the affected stretch), nearby records only, no records near the route, or insufficient data. Overall: "Potential hazard
   exposure identified along part of this route", "No records in Sachet's sources fall within the buffer…
   That is not the same as no hazard", or "There is not enough data to evaluate this route".

A remote record never marks the whole route: only records near the line count, and the affected stretch is
named by distance along the route. Historical records are labelled context, not current events.

## 5. Why Sachet cannot guarantee route safety

Every result carries: "Sachet cannot tell you that a route is safe or free of hazards…". Reasons: no road
network or road-status source, sparse and partly fictional incident data, district-level estimates from one
representative point, model inputs on coarse grids, no official warnings connected, and events that are never
recorded. **Route comparison is not offered**: there are no genuine alternative geometries or comparable data,
so any ranking would be invented. No route score exists.

## 6. Tests

`test/sachet/spatial.test.ts` (valid, empty, invalid, outside Nepal, duplicates; intersections, near-but-outside,
approximate coordinates; districts along the route) and `test/sachet/map-route.test.ts` (API: exposure,
nearby-only, insufficient data, expired assessments, stale inputs, rejected input, no "safe" wording).
