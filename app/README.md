# Sachet: app

**Sachet** is a Nepal hazard intelligence and early-warning prototype (see `../STATE.md` and
`../docs/sachet/`). Its pages are the main navigation: Dashboard (`/`), Hazard map (`/map`, with the place and
manual route checks), Field safety (`/field`), Incidents (timeline and list), Alert centre (demo only) and About and sources. The earlier climate pages stay under "Climate context"
(the command center moved from `/` to `/climate`).

The Next.js application for the platform described in `../CLAUDE.md` and `../docs/`. It holds the application
shell and design system (Prompt 02), the climate data engine (Prompt 03), the command center and analytics
(Prompt 04), the map workspace (Prompt 05, `docs/geospatial.md`) and the Gemini assistant (Prompt 06,
`docs/assistant.md`). Every value is a validated provenance record served through our own routes.

## Run it

Needs Node.js 22.18 or later (the database scripts run TypeScript directly).

```bash
npm install
npm run db:migrate # optional: create the tables (PGlite in .data/pglite, or DATABASE_URL)
npm run db:seed    # optional: load Nepal's areas, data sources and the labelled DEMO records
npm run dev        # http://localhost:3000
npm run build      # production build
npm run lint
npm run typecheck
npm test           # Vitest, against recorded provider responses; never calls a live API
```

No environment variables are needed for the data, map and analytics: every operational source is keyless. The
assistant needs `GEMINI_API_KEY`; without it, it shows setup steps and gives no answers. `.env.example` lists the optional
keys (each keeps its source a labelled placeholder while empty) and `DISABLED_SOURCES`. Copy it to
`.env.local`; never commit real keys. The server must be able to reach the provider hosts listed in
`docs/implementation-report.md`.

## Database

Postgres through Drizzle ORM (decision 027). With no `DATABASE_URL` the app uses **PGlite**, an embedded
Postgres in `app/.data/pglite` (git-ignored); on first use it applies the migrations and, when empty, loads the
seed, so `npm run dev` works on a fresh clone with no install. On a serverless host without `DATABASE_URL` it
runs in memory. With `DATABASE_URL` (Supabase or any Postgres) nothing is changed automatically: run
`npm run db:migrate` and then `npm run db:seed` against it.

- Schema: `src/server/db/schema.ts` (16 tables, ARCHITECTURE §6). Migrations: `src/server/db/migrations/`,
  generated with `npm run db:generate -- --name <change>`. Changes are additive only.
- Seed: `src/server/db/seed-data.ts`. Insert-only and repeatable: it never updates or deletes a row.
  - Real reference data: Nepal's 7 provinces and 77 districts (boundaries from `nepal-geojson`, MIT, simplified)
    and 9 data-source rows (Open-Meteo forecast, air quality, flood; NASA FIRMS, OpenAQ, BIPAD and DHM as
    placeholders; the boundary file; the demo source).
  - Fictional DEMO data, every row `is_demo` and labelled `DEMO DATA — NOT A VERIFIED REAL-WORLD INCIDENT`: 7 demo
    users (one per role, no contact details), a verified wildlife report with its verification record, an
    unverified flood report, a wildlife-context example, illustrative temperature, PM2.5 and rain-forecast values,
    one example risk assessment and one draft advisory alert. Chitwan District is the worked example.

### Sachet API

| Route | Returns |
| --- | --- |
| `GET /api/sachet/summary` | Dashboard summary: coverage, incident and alert counts, latest assessments and evidence |
| `GET /api/sachet/areas?level=&parent=&q=&format=json\|geojson` | Provinces and districts; `geojson` adds boundaries |
| `GET /api/sachet/areas/:id` | One area with boundary, parent and child count |
| `GET /api/sachet/incidents?area=&type=&status=&limit=` | Verified, historical and labelled demo incidents; locations rounded to ~100 m |
| `GET /api/sachet/incidents/:id` | One incident with its latest verification decision |
| `GET /api/sachet/alerts?state=&limit=` and `/:id` | Demo alerts with targets and evidence links |
| `GET /api/sachet/evidence?area=&hazard=&kind=&limit=` | Stored observations and forecasts, each with its provenance record and a stale flag |
| `GET /api/sachet/assessments?area=&limit=` | Stored risk assessments |
| `GET /api/sachet/sources` | Data sources with connection and feed state |
| `GET /api/sachet/assess?area=\|lat=&lon=` | Per-hazard assessments for a district or a point in Nepal, with evidence, missing inputs, confidence, expiry and a summary naming the driver |
| `GET /api/sachet/assessments/:id` | One stored assessment |
| `POST /api/sachet/ingest` | Bearer `INGEST_SECRET`. Ingests and assesses districts (default Chitwan, Kathmandu); `npm run ingest` calls it on the running server |
| `GET/POST/DELETE /api/sachet/session` | Current session; demo sign-in (`userId`, optional `accessCode`); sign-out |
| `POST /api/sachet/reports` and `GET` | Anonymous report intake (always unverified); review queue (signed in) |
| `GET /api/sachet/reports/:id`, `POST /:id/verification` | Report with duplicates and history; verifier decision |
| `POST /api/sachet/alerts`, `PATCH /:id` | Create or edit a draft (author) |
| `POST /api/sachet/alerts/:id/{submit,withdraw,approve,reject,cancel,simulate-delivery,clear}` | Alert workflow; see `docs/sachet/ALERT_GOVERNANCE.md`. Delivery is DEMO only |
| `GET/POST /api/sachet/safety-actions` | Cited guidance library (ships empty; admin adds) |
| `GET /api/sachet/system/health`, `GET /api/sachet/audit` | Operator health and audit log |
| `GET /api/sachet/map/features?layer=incidents\|evidence&bbox=w,s,e,n&from=&to=&hazard=&status=&limit=` | GeoJSON for the map view: record type, hazard, time and its label, source, verification or freshness, DEMO label; records without coordinates in `unmapped` |
| `GET /api/sachet/map/risk` | Every district's latest representative-point assessment state: highest current level and drivers, `expired` or `not_assessed` (never "low") |
| `POST /api/sachet/route` `{coordinates: [[lon,lat],…], bufferKm?}` | Manual route exposure check per hazard (records within or near the buffer with location uncertainty, district assessments, stored inputs and freshness). Read-only; never calls a route safe |
| `GET /api/sachet/timeline?area=&hazard=&from=&to=&family=&status=&source=&limit=&offset=` | Incidents at their event date, forecasts at issue time, other values at valid time, assessments when made |
| `GET /api/sachet/field?area=\|lat=&lon=` | Field Safety cards per hazard with guidance from the `safety_actions` library (or the gap). A point is never stored |
| `GET /api/health` | Now also reports `database` (status, driver, latency) |

Bad input returns 400 with the failing fields, an unknown id 404, and a database failure 503 with a plain message.

## Where things are

| Path | What |
| --- | --- |
| `src/app/*` | One folder per route; see `docs/routes.md` |
| `src/config/navigation.ts` | Route and navigation registry |
| `src/core/` | Data kinds, provenance schema (Zod), indicator catalogue, source registry, units, validation |
| `src/adapters/` | One adapter per provider, plus `shared/` (cache, resilience, record builder) and `registry.ts` |
| `src/services/` | Climate service (source choice, fallbacks, validation), aggregation, statistics, insights; `geo/` for the map (grid, hotspots, region context) |
| `src/config/map-layers.ts` | Map layer registry (sources, kinds, licences, tile templates) |
| `src/ai/` | Assistant: `AIProvider` types, `gemini/` provider, tools allowlist, orchestrator, prompts, conversations |
| `src/config/ai.ts` | Model id and assistant limits |
| `src/app/api/` | Route handlers: observations, conditions, geocode, sources, health, indicators; `sachet/*` for Sachet |
| `src/server/db/` | Sachet database: schema, connection (PGlite or Postgres), migrations, seed |
| `src/services/sachet/` | Sachet services: areas, records, assess, freshness, risk engine; Prompt 4 `map.ts`, `map-features.ts`, `route.ts`, `timeline.ts`, `field.ts` |
| `src/services/geo/spatial.ts` | Pure route geometry: validation, distance to a line, exposure classes, districts along a route |
| `src/core/sachet-map.ts` | Map record types, freshness words, route and field wording (no "safe", no "live") |
| `src/modules/sachet/` | Sachet UI pieces: records, map symbols and legend, place check, route check, dashboard panels |
| `src/ai/tools/sachet.ts` | Read-only Sachet tools for the assistant |
| `src/components/sachet/` | Risk badge, DEMO marking, status and verification badges, timestamps |
| `src/server/session.ts`, `src/server/authz.ts` | Sachet session cookie and the `authorize()` policy |
| `src/services/sachet/alerts/`, `delivery/demo.ts` | Alert state machine, validation, geofence; demo-only delivery adapter |
| `src/core/sachet.ts` | Sachet's fixed wording (DEMO labels, level meanings) |
| `test/` | Vitest suites and `fixtures/` (real responses recorded on 13 Dec 2026) |
| `src/components/shell/` | Sidebar, header, drawer, search, notices, theme |
| `src/components/ui/` | Reusable components; see `docs/design-system.md` and `/design-system` |
| `src/modules/` | Dashboard modules |
| `src/lib/sample-data.ts` | The only sample data, used by the analytics page's chart preview and the design system; always labelled "Sample data" |

## Data honesty

Values come only from provider responses. Each shows its kind, valid time, source attribution and freshness;
missing values are `null` and shown as unavailable. Air quality is the CAMS model (labelled Modelled) because
OpenAQ has no key. See `../docs/data-engine.md`.
