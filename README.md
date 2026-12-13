TEAM 29
LEADER KARSANG TAMANG
       RITESH SHRESTHA
       TRISHANT PANERU
       HENSILA KC

# Climate and Hazard Intelligence Platform

One Next.js app with two products on the same evidence engine:

- **Sachet**, a Nepal hazard intelligence and early-warning **prototype**. It shows what is observed, forecast or
  historically recorded near a place or route, explains why each hazard gets its level of concern, and demonstrates
  a governed path from a verified report to an approved alert. **Alert delivery is simulated. Nothing is sent to
  anyone.**
- **Climate context**, a keyless climate data workspace: a command center, geographic comparison, a map workspace,
  historical analytics, statistical insights and an AI assistant that answers only from read-only tool results.

Every value is a provenance record. It carries its data kind (observed, historical, modelled, forecast or AI
interpretation), its valid time, its source and attribution, and whether it is stale. Missing data is shown as
unavailable, never as zero.

> **Status:** prototype for evaluation. Demo data is labelled DEMO everywhere it appears. The Sachet demo sign-in
> is a demo and not a production security boundary.

## The problem and who it serves

Local weather, river, air-quality and wildlife information in Nepal is spread across many providers, in different
units, times and levels of reliability. A person deciding whether to cross a river, travel a road or farm a field
has to judge each number's age and origin alone.

- **Field users and community reporters** want one place to check a location or route and see what is known,
  what is missing and how old it is.
- **Verifiers, authors and approvers** need a traceable path from a report to any alert, with separation of duties.
- **Analysts and judges** need to see exactly where each number came from and how it was derived.

## What works today

| Area | What you can do | Status |
| --- | --- | --- |
| Sachet dashboard (`/`) | Coverage (all of Nepal, 7 provinces, 77 districts), hazard assessments with level, confidence, missing inputs and expiry, observations and forecasts with kind and time, the DEMO notice | Working on seeded and stored data |
| Hazard map and place and route check (`/map`) | Districts with stored assessments; assess a place, or a route with a buffer, in Nepal | Built in Prompt 4 (merged). The basemap needs OpenFreeMap and falls back to a plain background without it |
| Field safety (`/field`) | Assessment for the device's position, with safety actions from a cited library | Built in Prompt 4 (merged) |
| Incidents (`/incidents`) | Timeline of verified, historical and demo incidents, each labelled with origin and verification status | Working. Unverified real reports are counted and hidden from public views |
| Report a hazard (`/report`) | Submit a report; it stays unverified until a verifier checks it | Built. Reports never create alerts on their own |
| Alert centre (`/alerts`) | Draft, pending approval, approved, active, expired, cleared, rejected and cancelled states, with tiers `advisory`, `watch` and `warning`, geofenced targets and an audit trail | Governance built (Prompt 5, merged). Delivery is **demo only** |
| Operations (`/ops`), audit | Ingestion runs, source state, append-only audit events | Built (Prompt 5, merged) |
| Climate command center (`/climate`) | Indicator families with latest value, kind, period, trend, coverage and source | Working for keyless sources |
| Geographic comparison (`/overview`) | Country ranking, cross-country scatter with Pearson r and caveats | Working |
| Geographic intelligence (`/geographic`) | MapLibre map with 23 layers, time controls, regional investigation, hotspot screening | Working. Keyed layers show as unavailable |
| Historical analytics (`/analytics`) | Resolutions, trend with autocorrelation-adjusted significance, seasonal decomposition, correlations | Working |
| Climate insights (`/insights`) | Four versioned statistical rules, each with its limits and a record of rules that could not run | Working |
| AI assistant (`/assistant`) | Streamed answers from read-only data tools, with source citations and an evidence check | **Needs `GEMINI_API_KEY`.** Without it, the page shows setup steps and gives no answers |
| Methodology and sources (`/methodology`) | Data-handling rules, the five data kinds, every source with its licence and terms | Working |

## Demo path (about 5 minutes)

1. **Dashboard (`/`).** Read the DEMO notice first. Note that "Insufficient data" is shown when a required input
   is missing, which is not the same as "low concern". Each value shows its kind, time and retrieval time.
2. **Hazard map (`/map`).** Select Chitwan District, the worked example. The map shows assessments for that district.
3. **Incidents (`/incidents`).** Compare a verified demo incident with an unverified one. The unverified one is
   labelled and is never used for an alert.
4. **Alert centre (`/alerts`).** Follow a draft alert through its states. Every alert carries the DEMO marking and
   the words "simulated delivery".
5. **Climate context (`/climate`, `/geographic`).** Open a place, and read the kind and source of each value.
6. **Honest gaps.** Open `/api/health?probe=1` or the source list. Sources without a key or without a response
   show as not connected or unavailable. That is the intended behaviour.

## Screenshots

Taken from the production build (`npm run build && npm start`) on 13 December 2026, at commit `e464589`. Demo data is visible in both.

| Desktop, 1440 px | Phone, 390 px |
| --- | --- |
| ![Sachet dashboard on desktop](screenshots/sachet-dashboard-desktop.png) | ![Sachet dashboard on a phone](screenshots/sachet-dashboard-phone.png) |

The older `dashboard-*.png` images were not regenerated for this README and may not match the current app.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[Next.js pages<br/>Sachet and climate]
    MAP[MapLibre GL JS]
  end
  subgraph Server["Next.js server (app/src)"]
    API["Route handlers<br/>/api/sachet/* and /api/*"]
    AUTHZ["authorize()<br/>7 roles, server-side only"]
    SVC["Services<br/>assess, risk rules, freshness,<br/>insights, statistics"]
    ADP["Adapters<br/>one per provider,<br/>timeouts, retries, breaker"]
    AI["AI provider<br/>Gemini, read-only tools"]
  end
  subgraph Storage
    DB[("Postgres via Drizzle<br/>PGlite locally, DATABASE_URL in production")]
    CACHE[("In-process cache<br/>and last good values")]
  end
  subgraph Providers["External providers (keyless unless noted)"]
    OM[Open-Meteo<br/>forecast, air quality, flood]
    NASA[NASA POWER, GISTEMP, GIBS, FIRMS*]
    OTHER[NOAA GML, OWID, Hansen, JRC]
  end
  UI --> API
  MAP --> API
  UI --> AI
  API --> AUTHZ
  API --> SVC
  SVC --> ADP
  SVC --> DB
  ADP --> CACHE
  ADP --> OM
  ADP --> NASA
  ADP --> OTHER
  AI --> SVC
```

\* needs a key; not connected in this build.

The browser never calls a data or AI provider directly. Keys live in server environment variables only. The
assistant's tools are read-only and their output is treated as data, not as instructions.

## Data sources

Status is what the code does today. "Live" means a keyless adapter makes real requests to the provider. A probe
result is what this server got on its last request.

| Source | Used for | Kind | Status |
| --- | --- | --- | --- |
| Open-Meteo forecast | Rain and conditions forecast (Sachet, climate) | Forecast, modelled | Live, keyless |
| Open-Meteo air quality (CAMS) | PM2.5 model values | Modelled | Live, keyless. Labelled modelled, not observed |
| Open-Meteo flood (GloFAS) | River discharge forecast and 1991 to 2020 record | Forecast, historical | Live, keyless |
| Open-Meteo archive, geocoding | Historical weather, place search | Historical | Live, keyless |
| NASA POWER | Reanalysis daily values | Modelled | Live, keyless |
| NASA GISTEMP, NOAA GML CO₂, Our World in Data | Global temperature, CO₂, energy and emissions | Historical | Live, keyless |
| NASA GIBS, Hansen forest loss, JRC surface water | Map tiles | Varies per layer | Live, keyless |
| OpenAQ, NASA FIRMS | Station air quality, fire detections | Observed, observed | Needs a key. Placeholder until set |
| Nepal wildlife compilation (2000 to 2026) | District-level conflict context, shown as unverified records | Historical, compiled | Loaded from a compiled document (PR #14). No coordinates or event dates; licence not stated; not checked against the cited sources. Context only, never a risk level |
| DHM, BIPAD | Official warnings and river data | n/a | Not connected. No public access found or licence verified |
| Gemini (Google AI) | Assistant answers | AI interpretation | Needs `GEMINI_API_KEY` |

Probe on the build-test server (13 December 2026, sandbox network): Open-Meteo forecast, NASA GISTEMP and NASA GIBS
returned network errors, and Hansen and JRC responded. The other sources had not been probed. Results depend on
where the server runs. Check `/api/health?probe=1` on your own machine before a demo.

## Run it locally

Requires Node.js 22.18 or later.

```bash
cd app
npm install
npm run dev              # http://localhost:3000
```

No environment variables are required. The climate pages and the map need no keys, and the Sachet database starts
on its own: with no `DATABASE_URL`, the app uses an embedded PGlite database in `app/.data/` and applies the
migrations and seed on first use.

Optional, in `app/.env.local` (copy from `app/.env.example`; never commit real values):

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Turns on the AI assistant |
| `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL` | Model overrides (defaults in `src/config/ai.ts`) |
| `DATABASE_URL` | Use Postgres (for example Supabase) instead of PGlite |
| `SESSION_SECRET`, `DEMO_ACCESS_CODE` | Sachet demo sign-in and privileged demo roles |
| `INGEST_SECRET` | Protects `POST /api/sachet/ingest` |
| `OPENAQ_API_KEY`, `NASA_FIRMS_MAP_KEY` | Enable those sources when set |
| `DISABLED_SOURCES` | Switch sources off, for example `nasa-power,owid` |

Other commands (run in `app/`):

```bash
npm run lint
npm run typecheck
npm test                 # Vitest, recorded provider responses only. Never calls a live API
npm run build
npm run db:migrate && npm run db:seed    # optional, for an explicit database
npm run ingest           # refresh Sachet evidence on a running server
```

## What is verified, and how

Checked on 13 December 2026 on `main` after Prompts 4 and 5 were merged:

- `npm run lint`: passes.
- `npm run typecheck`: passes.
- `npm test`: 452 of 452 tests in 23 files pass. The tests use recorded provider responses in `app/test/fixtures/`
  and make no live calls. They cover adapters, provenance validation, statistics, insight rules, the map and
  assistant routes, the Sachet risk rules, freshness, authorisation, alert validation and the database.
- `npm run build`: passes.
- Browser check of the production build at 1440 px and 390 px: the Sachet dashboard renders with its DEMO labels
  and assessment states. Map tiles from OpenFreeMap were blocked in the build sandbox, so the map showed its
  fallback background. Not yet checked: keyboard-only walk-through, dark theme, WCAG 2.2 AA audit and the AI
  assistant with a real key.

## Limitations

- **Sachet is a prototype.** Its risk levels are estimates from versioned, cited rules. They are not official
  warnings. "Low" does not mean safe, and "Insufficient data" does not mean low.
- **No real alerts are sent.** The only delivery path is a demo adapter, and `DEMO_MODE` cannot be turned off.
- **Demo data is fictional.** Users, community reports, alerts and several values are labelled DEMO. They describe
  no real event. The wildlife records are not fictional, but they are unverified district-level summaries of a compiled
  document, not dated incidents.
- **Few live hazard sources are connected.** Only Open-Meteo feeds Sachet's live rain, air-quality and flood
  values. DHM, BIPAD and fire and station data need access or keys that are not in this build. Wildlife context is
  district-level only, with no coordinates or dates, and it is not verified.
- **No local-level boundaries.** Only the 7 provinces and 77 districts are loaded. Local levels need a licensed
  file.
- **Open-Meteo free tier** is for non-commercial use with published limits per IP. Shared hosts may hit them early,
  so the adapters cache and fall back to the last good value.
- **The climate pages make no universal accuracy claim.** Accuracy is reported per task against a named validation
  dataset, and only where one exists.
- **Not yet in place:** Nepali-language UI, offline mode, road-network routing, real delivery, machine-learning
  models, and an independent security audit. The developer's own review is in `docs/sachet/SECURITY_REVIEW.md`,
  which says it is not a formal audit. A Supabase deployment of the Sachet schema is not recorded as applied.
- **Air quality is modelled,** from CAMS through Open-Meteo, not observed. Station data (OpenAQ) needs a key.

## Documents

- [STATE.md](STATE.md): Sachet handoff, decisions and outstanding questions
- [CLAUDE.md](CLAUDE.md): engineering rules and conventions
- [docs/sachet/](docs/sachet/): Sachet architecture, data sources, risk methodology, alert governance, incident
  verification, notification simulation, field safety and security review
- [docs/architecture.md](docs/architecture.md), [docs/data-sources.md](docs/data-sources.md),
  [docs/geospatial.md](docs/geospatial.md), [docs/assistant.md](docs/assistant.md), [docs/data-engine.md](docs/data-engine.md)
- [docs/decisions.md](docs/decisions.md): decision log
- [app/README.md](app/README.md) and [app/docs/routes.md](app/docs/routes.md): the app's routes and APIs

## Team

Team 29

1. Karshang Tamang (Leader)
2. Trishant Paneru (Researcher)
3. Ritesh Shrestha (Coder)
4. Hensila KC (Presenter)

## Credits and licences

- Open-Meteo data, CC BY 4.0. NASA POWER, NASA GISTEMP, NASA GIBS (NASA Earth Science data). NOAA Global Monitoring
  Laboratory CO₂. Our World in Data. Hansen et al. (Global Forest Change). JRC Global Surface Water. Copernicus CAMS
  through Open-Meteo. GloFAS through Open-Meteo.
- Nepal districts from `nepal-geojson` (MIT, simplified).
- Map: MapLibre GL JS; OpenFreeMap tiles; Natural Earth country boundaries (public domain).
- Built with Next.js, React, Tailwind CSS, Recharts, Zod, Drizzle ORM, PGlite and Vitest.
- Developed with Claude (Anthropic) and Claude Code.

Each displayed value carries its source's attribution. Check the Methodology page (`/methodology`) in the app for
the full list and licence links.
