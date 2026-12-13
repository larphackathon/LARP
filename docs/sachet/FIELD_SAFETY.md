# Field Safety

Prompt 4, 13 Dec 2026. Page `/field` (`app/src/app/field/`), API `GET /api/sachet/field`, service
`services/sachet/field.ts`, wording in `core/sachet-map.ts`.

## 1. Purpose and experience

For farmers, agricultural workers and people working outdoors. One column, mobile first: (1) choose your area,
(2) what Sachet knows for it, one card per hazard, (3) what this page cannot do. Large text, 48 px controls,
high-contrast tokens, a glyph and words for every status, no map required (a link opens the map for people who
want to pick a point).

## 2. Area and work-place selection

- District select grouped by province (all 77 districts; Chitwan is only the worked example).
- Optional "Use my location": only on a button press, the browser asks first, the position is rounded to about
  1 km, used for this one check and **not stored** (`fieldCheck` runs with `store: false` for points; the
  position is not written to the address bar).
- "Pick a point on the map" opens `/map`; its place check links back to `/field?area=` or `?lat=&lon=`.
- Saved fields and user-drawn field boundaries are **not offered**: the data model has no such entity, and
  Sachet keeps no movement history. A time window is not offered: the rain rule already covers today and the
  next two days, and no other input has a time-window option.

## 3. Hazards shown

Order: rain, rivers and flooding, landslides (rainfall context only), wildlife, air quality. Fire has no
input in this build and heat has no rule, so both are listed under "Not covered yet" with the reason instead of
empty cards. Each card: status (level words with the four-bar glyph, or "Not enough data to give a level"),
what we know (the rule's own reason sentence), information type (model forecast, model estimate, verified or
documented past records, DEMO), when, why it can matter outdoors, what is uncertain (confidence, missing
inputs, limitations, validity), and DEMO / "Out of date" badges.

"Why it can matter outdoors" is deliberately narrow (`OUTDOOR_RELEVANCE`): it says why Sachet shows the
hazard and what its evidence is. The only health statement is quoted from the WHO 2021 guidelines page; the
rain line cites DHM's intensity terms. No thresholds, medical or agronomic advice are added.

## 4. Safety guidance

Precautions are a separate block under each card and come **only** from the `safety_actions` table (active
rows, with `source_title` and `source_url`). A row from a `*.gov.np` site is labelled "From a Government of
Nepal source"; anything else "General preparedness advice". The library is empty in this build (Prompt 5
owns the cited library), so each card shows the gap: "Sachet's reviewed safety guidance library has no entry
for this hazard yet, so no precaution is suggested here. Follow instructions from local authorities." No
emergency procedure is invented.

## 5. What the page never says

That it knows where a person is without permission, that it tracks anyone, that it can detect animals, that a
field is safe, that a person is in danger, or that it replaces local authorities, agronomists or extension
workers. A district-wide estimate is described as being about the area, not the person. Checked by
`test/sachet/copy.test.ts` and `test/sachet/map-route.test.ts`.

## 6. Limitations

District estimates come from one representative point; model data are coarse grids; wildlife information is
only the records in Sachet's sources (DEMO today); no Nepali translation yet; no offline mode; slow
connections get one request per check (`/api/sachet/field` bundles the assessment and guidance).
