# Implementation report: Prompt 03 (climate data engine)

Date: 13 Dec 2026. Branch `claude/project-thread-625l2y`. The Prompt 02 report is in the Git history of this file.

## What is genuinely operational

"Operational" here means all three: the provider's documentation, auth, limits and licence were checked on its
own pages; one real request succeeded on 13 Dec 2026 and its response is saved in `test/fixtures/`; and the
adapter parses that recorded response correctly in automated tests.

| Source | Indicators | Kind | Real request, 13 Dec 2026 |
| --- | --- | --- | --- |
| Open-Meteo Forecast | temperature, humidity, surface pressure, 10 m wind speed and direction (current); daily max/min temperature and precipitation (forecast) | modelled, forecast | 200 |
| Open-Meteo Historical Weather | daily mean temperature, precipitation | modelled | 429 (hourly limit on a shared IP), then 200 |
| Open-Meteo Air Quality (CAMS) | PM2.5, PM10, NO₂, O₃, European AQI | modelled | 200 |
| Open-Meteo Flood (GloFAS) | river discharge | modelled, forecast | 200 |
| Open-Meteo Geocoding | place search | n/a | 200 |
| NASA POWER | daily temperature, precipitation, humidity, 2 m wind, solar radiation | modelled | 200 (with `-999` fill values for recent days) |
| NASA GISTEMP v4 | global temperature anomaly, monthly and annual | historical | 200 |
| NOAA GML Mauna Loa CO₂ | monthly CO₂ concentration, with the provider's uncertainty | observed | 200 |
| Our World in Data | CO₂ total and per person (Global Carbon Budget); renewable share and carbon intensity of electricity (Ember) | historical | 200 |

### The limit on "operational"

The real requests were sent from a browser on 13 Dec 2026, because this build container's network blocks
every provider host. So the server code has **not yet made a live request itself**. In the container,
`/api/conditions` correctly returns "Data unavailable from Open-Meteo Forecast right now: Network error reaching
the provider" for every value. The first deploy (or `npm run dev` on a laptop) is the first end-to-end live
run. Check `/api/health?probe=1` there before a demo. The hosts the server must reach: `api.open-meteo.com`,
`archive-api.open-meteo.com`, `air-quality-api.open-meteo.com`, `flood-api.open-meteo.com`,
`geocoding-api.open-meteo.com`, `power.larc.nasa.gov`, `data.giss.nasa.gov`, `gml.noaa.gov`,
`ourworldindata.org`.

## Pending (labelled placeholders, no request made)

| Source | Why | Needed |
| --- | --- | --- |
| OpenAQ v3 | API key | `OPENAQ_API_KEY`, then an adapter built and tested on a real response |
| NASA FIRMS | MAP_KEY | `NASA_FIRMS_MAP_KEY`, then an adapter |
| NOAA NCEI CDO | Token | `NOAA_NCEI_TOKEN`, then an adapter |
| Global Forest Watch | Account and API key | `GFW_API_KEY`, then an adapter |
| Ember API (direct) | API key | Optional: yearly Ember data already arrives via OWID |
| Copernicus CDS/ADS, Earth Engine, NASA GRACE-FO | Batch jobs (decision 011) | Phase 7 batch jobs |
| NOAA NWS | US only | Only if a US region is chosen |
| IEA | Terms not verified | Not planned |

Pending indicators are in the catalogue with `status: "pending"` and a reason: local temperature anomaly and
extreme heat days (need a reviewed method), fire detections, tree cover loss, land-cover change, surface water,
drought index, terrestrial water storage, biodiversity (no dataset researched), primary energy per person.

## Deliverables

1. **Architecture**: `../docs/data-engine.md` (flow, guarantees, API, how to add a source).
2. **Adapters**: `src/adapters/` (9 operational, 10 placeholders), on a shared cache, circuit breaker, token
   bucket and fetch with timeout and retries.
3. **Unified observation schema**: `src/core/provenance.ts` (Zod).
4. **Indicator registry**: `src/core/indicators/index.ts`, 34 indicators in four families (23 operational),
   each with availability (near-real-time model, periodic, historical record, forecast) and plausible range.
5. **Source registry**: `src/core/sources.ts`, 19 sources with category, docs, auth, limits, licence,
   attribution, coverage, update frequency, cache TTL, integration status, limitations and verification;
   `/api/sources` adds last successful retrieval at runtime.
6. **Quality and validation**: `src/core/validation.ts`, with source flags, our checks, provider uncertainty
   and freshness stored separately.
7. **API**: `/api/observations`, `/api/conditions`, `/api/geocode`, `/api/sources`, `/api/health`,
   `/api/indicators`, all with Zod input checks and a per-IP limit.
8. **Dashboard**: current conditions, reanalysis trend chart (with a table view), global context, runtime source
   status, place search, country comparison and global series on `/overview`; loading, error, stale and
   substitution states.
9. **Tests**: 67 Vitest tests in `test/`, all on recorded responses: parsing, unit conversion, fill values,
   timestamps, grid offsets, 429 retry, timeout, circuit breaker, rate budget, cache freshness and stale grace,
   validation checks, aggregation completeness, fallbacks, route input validation, attribution.
10. **Documentation**: `../docs/data-sources.md` (verified terms and findings), `../docs/decisions.md`
    (013 to 016), this report.

## What was run

- `npm test`: 67 passed. `npm run lint`, `npm run typecheck`, `npm run build`: clean.
- `next start` in the container: every page loads with no console errors; API routes return validated input
  errors (400) and honest unavailable results. A 360 px phone viewport has no horizontal overflow.
- Rendering check: the recorded NASA POWER and Open-Meteo responses were replayed into the dashboard in a
  headless browser to confirm the chart, metric cards and ledger render real records (a check only; the app
  itself has no fixture or demo mode).

## Packages

Two added, within the three-package budget: `zod` (schema and input validation) and `vitest` (tests).
`@types/node` moved from ^20 to ^22 to match the Node 22 engine and Vitest's peer range.

## Issues requiring attention

- Run `/api/health?probe=1` on the first deployed or local run; it is the first live server-side request.
- Open-Meteo's free tier is non-commercial and limited per IP; a shared host can hit the limit sooner.
- Maps (Leaflet or MapLibre) and the Climate developments source are still undecided; the map page and the
  developments panel remain honest empty states.
- The 1991–2020 baseline view needs monthly climatology from a reviewed method; the trend panel says so.
- Next.js security release on 15 Dec 2026: update from 16.5.1 when it ships.
