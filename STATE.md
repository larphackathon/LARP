# STATE.md: Sachet handoff

The single handoff file for the six Sachet prompts. **Read this first, then
[docs/sachet/PROJECT_AUDIT.md](docs/sachet/PROJECT_AUDIT.md) and
[docs/sachet/ARCHITECTURE.md](docs/sachet/ARCHITECTURE.md).** The repo [CLAUDE.md](CLAUDE.md) rules apply to
every prompt. Where a prompt names `docs/<NAME>.md`, write `docs/sachet/<NAME>.md` (Windows case collision, audit
note).

## Project purpose

Sachet is a Nepal-focused hazard intelligence and early-warning **prototype**. It shows what is observed,
forecast or historically recorded near a place or route (weather, river flow, air quality, fire, wildlife
conflict context). It explains why each hazard gets its level of concern, and demonstrates a governed path from
a verified incident to an approved alert. Delivery is **simulated only**.

## Repository status (13 Dec 2026, `main` at `69137af`)

- One Next.js 16.5.1 app in `app/`, with a tested provenance data engine, keyless adapters, MapLibre map, a Gemini
  assistant and an app shell. 170 of 170 tests pass, and lint and typecheck are clean.
- No database, no authentication, no Sachet features yet.
- Deployment to Vercel is handled in a separate thread. Prompts 2–5 must not change deploy settings.

## Source documents

| Document | Status |
| --- | --- |
| Sachet prompt file (Prompts 1–5; **Prompt 5 appears twice and Prompt 6 is missing**) | Read |
| `DESIGN.md` | Read (project upload, not in the repo) |
| `RESEARCH_SETUP.md` | Read (project upload, not in the repo) |
| Team `CLAUDE.md` ("Team LARP Build Rules") | Read (project upload, not in the repo) |
| Repo `CLAUDE.md`, `docs/*`, `app/docs/*` | Read |
| `PROMPT_ENGINEERFOR CHATGPT.md`, `CHATGPT_SETUP.md`, `PRE_EVENT_CHECKLIST.md`, `ai_studio_code.txt` | **Unavailable**: not supplied. Contents not assumed |

## Final stack (do not change)

Next.js App Router route handlers (frontend and API in `app/`) · TypeScript strict · Tailwind 4 + existing
design tokens · Zod · **Postgres via Drizzle ORM: PGlite locally and in tests, Supabase Postgres when deployed** ·
GeoJSON geometry with spatial checks in TypeScript (no PostGIS in the MVP) · MapLibre GL JS 6 + OpenFreeMap ·
Recharts · existing adapter registry for ingestion, plus a protected ingest route and script · demo sign-in with
an HMAC-signed cookie and server-side `authorize()` · Vitest (+ Playwright smoke in Prompt 6) · Vercel.

## Architecture decisions that must remain unchanged

1. Build inside the existing `app/`. No second app, backend or database engine.
2. Every hazard value is a `ProvenanceRecord`. Stored evidence keeps the full record.
3. Risk is assessed per hazard with versioned, cited rules. Levels: `insufficient_data`, `low`, `moderate`,
   `high`, `critical`. Never averaged, never a probability, and "low" is never "safe".
4. Alert tiers `advisory`, `watch` and `warning` are separate from risk levels. Alert states:
   `draft → pending_approval → approved → active → expired | cleared`, plus `rejected` and `cancelled`.
5. Seven roles (`viewer`, `reporter`, `verifier`, `author`, `approver`, `operator`, `admin`), checked only in
   `src/server/authz.ts`.
6. The demo delivery adapter is the only delivery path. `DEMO_MODE` is fixed on.
7. Audit events are append-only.
8. Geography: all of Nepal (provinces, districts, local levels). Chitwan District is the worked example for seed data and the demo script, not a limit.

## Planned directory and module structure (additions only)

```
app/
  drizzle.config.ts                 # Prompt 2
  .data/                            # PGlite files (git-ignored)
  scripts/db-migrate.mjs, db-seed.mjs, ingest.mjs   # npm run db:migrate | db:seed | ingest
  src/
    server/db/{client.ts, schema/*.ts, migrations/}  # Drizzle schema + SQL migrations
    server/{session.ts, authz.ts}
    services/geo/spatial.ts         # point-in-polygon, line buffer, distances
    services/sachet/
      areas.ts  incidents.ts  ingest.ts  health.ts  audit.ts
      hazards/{rain,flood,air,fire,wildlife}.ts
      risk/{engine.ts, rules/*.ts, explain.ts}
      alerts/{lifecycle.ts, tiers.ts, geofence.ts}
      delivery/demo.ts
    data/sachet/{areas.geojson, safety-actions.ts, demo-seed.ts}   # cited or DEMO-labelled
    app/(sachet pages)/  dashboard · map · check (place/route) · field · incidents · alerts · ops
    app/api/sachet/*
  test/sachet/*
docs/sachet/  PROJECT_AUDIT · ARCHITECTURE · DATA_SOURCES · HAZARD_INTELLIGENCE · RISK_METHODOLOGY ·
              ALERT_GOVERNANCE · INCIDENT_VERIFICATION · NOTIFICATION_SIMULATION · SECURITY_REVIEW · DEMO
```

Navigation: Sachet pages become the main nav. The existing global pages move to a "Climate context" group. They
are not deleted.

## MVP scope

- **Area:** all of Nepal. Chitwan District is the worked example (ARCHITECTURE D12). Where a source has no coverage, the UI says so.
- **Hazards working:** rain context, river flow (flood context), air quality, fire (with key), wildlife conflict
  context. **Landslide:** rainfall context only.
- **Real:** Open-Meteo forecast, flood and air quality (live, modelled or forecast). FIRMS and OpenAQ only with
  keys. BIPAD and DHM only if Prompt 3 verifies access.
- **Curated:** wildlife history (with citation and licence check), area boundaries, the safety-action library.
- **Simulated or demo:** users, community reports, alerts and deliveries, all labelled
  `DEMO DATA — NOT A VERIFIED REAL-WORLD INCIDENT` or DEMO.
- **Future work (labelled in the UI):** Nepali UI, offline mode, road-network routing, real delivery, ML models.

## Key entities

`users`, `user_area_scopes`, `areas`, `data_sources`, `evidence_records`, `incidents`, `verification_records`,
`risk_assessments`, `safety_actions`, `alerts`, `alert_targets`, `alert_actions`, `alert_evidence`,
`demo_deliveries`, `ingestion_runs`, `audit_events` (fields in ARCHITECTURE §6).

## Verified safety constraints

The only source available for these is the Sachet prompt text (P1 §8, P5 §16). The other spec files were not
supplied.

No real SMS, broadcast, email or dispatch · DEMO marking on every alert surface · no unverified report → alert ·
server-side authorisation, failing closed · separation of duties (author ≠ approver, reporter ≠ verifier) · tier
and area scope enforced · geofence validation of targets · curated, cited safety actions only · expiry required,
authorised all-clear, no automatic escalation or clearing · feed heartbeat with healthy, degraded, stale,
unavailable and unknown states · no mob or unrest categories · minimal personal data · secrets in server env only
· Sachet estimates never shown as official warnings.

## Outstanding questions

| # | Question | Blocks |
| --- | --- | --- |
| Q1 | ~~Same project?~~ **Answered 13 Dec: yes, Sachet is this project renamed** | — |
| Q2 | Please supply the real Prompt 6. The file has Prompt 5 twice | Prompt 6 (planned below from the P1 summary) |
| Q3 | Can the four missing spec files be supplied? They may define roles, tiers or wording | Prompt 5 governance details |
| Q4 | ~~Approve 4 packages?~~ **Answered 13 Dec: approved.** `drizzle-orm`, `@electric-sql/pglite`, `postgres`, `drizzle-kit` (dev). The person also allowed database setup through the connected Supabase plugin and asked to proceed without stopping unless a human step is needed | — |
| Q5 | Who creates the Supabase project and the NASA FIRMS and OpenAQ keys, and when? | Deployed database (Prompt 2/6), fire and station AQI (Prompt 3) |
| Q6 | Review the Sachet design addendum (app/docs/design-system.md §7). Built without waiting, under the person's "keep going" instruction; change it there if it is not right | — |
| Q7 | ~~Demo area?~~ **Answered 13 Dec: all of Nepal; Chitwan is only an example** | — |

## Implementation plan for Prompts 2–6

Every prompt must also: keep the existing 170 tests passing; run `npm run lint`, `typecheck` and `test` in `app/`
and report the real results; check UI at 360 px and 1440 px; push every 30–40 minutes; not touch Vercel config
until Prompt 6; and add its "Prompt N Complete" section to this file.

### Prompt 2: foundation, database, models, demo data

- **Objective:** a running Sachet shell backed by Postgres, with schema, migrations, seed and API reads.
- **Prerequisites:** none open (Q1, Q4 and Q7 answered 13 Dec). Q6 is requested at the start of the prompt.
- **Implement:** design addendum in `app/docs/design-system.md` (ask for approval, then build) · risk-level and
  DEMO components · Drizzle schema for all entities in ARCHITECTURE §6 · PGlite/Supabase client switch on
  `DATABASE_URL` · `db:migrate` and `db:seed` npm scripts · Nepal areas: provinces, districts and local levels for the whole
  country from a licence-checked source, recorded in `boundary_source`; seed examples in Chitwan plus one other
  district · DEMO seed (users per role, one verified and one unverified demo
  report, one wildlife-context example, one weather observation and forecast snapshot, one risk assessment, one
  alert, data sources) · Zod env additions (`DATABASE_URL`, `SESSION_SECRET`, `DEMO_ACCESS_CODE`,
  `INGEST_SECRET`) · read routes `/api/sachet/{summary,areas,incidents,alerts,sources,evidence}` · pages
  Dashboard, Map (container only), Incidents, Alerts (placeholder, DEMO), About/Sources · nav regrouping · extend
  `/api/health` with a database check.
- **May modify:** `app/package.json`, `.env.example`, `.gitignore`, `src/server/env.ts`, `src/config/navigation.ts`,
  `src/components/*` (additive), `src/app/layout.tsx` and `page.tsx`, `api/health`, `README.md`,
  `app/docs/design-system.md`.
- **Must not change:** provenance schema semantics, existing adapters and services, map engine, assistant, deploy
  config. No risk logic, auth flows or alert transitions yet.
- **Acceptance:** P2 §12. A fresh clone runs `npm install && npm run db:migrate && npm run db:seed && npm run dev`
  with no `DATABASE_URL`. The dashboard renders seeded data through the API, with DEMO labels.
- **Tests:** migrations apply on PGlite, seed loads, schema constraints hold, routes return their shapes, 400 for
  bad input, 404 for a missing id, the shell renders.
- **Record:** files, schema, seed list, env vars, commands, test results, anything deferred.

### Prompt 3: hazard data, provenance, risk engine

- **Objective:** real inputs for any place in Nepal (tested on Chitwan and one other district) and explainable
  per-hazard assessments.
- **Prerequisites:** Prompt 2 done. Keys from Q5 if available.
- **Implement:** source verification (BIPAD, DHM, FIRMS, OpenAQ, wildlife datasets) in
  `docs/sachet/DATA_SOURCES.md`, with access date and evidence · adapters only for verified sources ·
  `services/sachet/hazards/*` · evidence snapshots and the `ingestion_runs` heartbeat · `npm run ingest` and the
  protected ingest route · risk engine with versioned, cited rules, `insufficient_data`, freshness → confidence,
  generated explanations · `/api/sachet/assess?area=|lat,lon` · docs HAZARD_INTELLIGENCE and RISK_METHODOLOGY.
- **May modify:** `src/adapters/*` (new adapters), `src/core/sources.ts` and `indicators`, `services/sachet/*`,
  `api/sachet/*`, `test/fixtures`.
- **Must not change:** schema meaning (additive migrations only), existing adapter behaviour, levels and tiers.
- **Acceptance:** P3 §15. Every assessment lists its evidence, sources, times and missing inputs. No assessment
  says "low" when inputs are missing.
- **Tests:** adapter fixtures (success, 429, 5xx, timeout, malformed), normalisation, each rule's edge cases,
  stale input → lower confidence, missing input → `insufficient_data`, multi-hazard summary names its driver.
- **Record:** sources verified or rejected (with reasons), rule list and versions, known gaps.

### Prompt 4: map, place and route check, timeline, field safety

- **Objective:** the public-facing experience.
- **Prerequisites:** Prompt 3 assessments API.
- **Implement:** Sachet layers in `map-layers.ts` (areas by level, incidents by verification status, evidence
  points) · place check (search or click) with a "Why this level?" panel · manual route drawing, buffer and
  segment exposure (labelled manual route) · incident timeline with filters · Field Safety mobile page ·
  read-only Sachet tools for the assistant.
- **May modify:** `src/app/geographic/*` (extend), new Sachet pages, `src/config/map-layers.ts`,
  `services/geo/spatial.ts`, `src/ai/tools/*` (read-only additions).
- **Must not change:** risk rules (except fixes logged in RISK_METHODOLOGY), schema, auth.
- **Acceptance:** P4 criteria. No screen says "safe route" or "you are in danger". Insufficient data is visible.
- **Tests:** route geometry valid, empty and invalid · intersections · near-but-outside · approximate coordinates
  · copy checks for banned phrases · field page at 360 px.
- **Record:** layers, route method and limits, accessibility check results.

### Prompt 5: verification, roles, geofencing, alerts, demo delivery

- **Objective:** the governed workflow, end to end.
- **Prerequisites:** Prompt 4. Q3 answers if the files arrive (they override the proposals in ARCHITECTURE §8).
- **Implement:** demo sign-in and session · `authorize()` · report intake with location validation and a closed
  category list · verification and duplicates · alert state machine, tiers, separation of duties, content lock
  and supersede · geofence validation · safety-action library (cited) · demo delivery adapter with simulated
  failures · feed-health gating at approval · append-only audit (code + database trigger) · alert-centre UI ·
  docs ALERT_GOVERNANCE, INCIDENT_VERIFICATION, NOTIFICATION_SIMULATION and SECURITY_REVIEW.
- **May modify:** `src/server/{session,authz}.ts`, `services/sachet/{incidents,alerts,delivery,audit,health}`,
  Incidents and Alerts pages, additive migrations.
- **Must not change:** risk engine semantics, provenance, the no-real-delivery rule.
- **Acceptance:** P5 §17, including every item in P5 §16.
- **Tests:** the full role matrix (allowed and denied) · invalid transitions · self-approval blocked ·
  out-of-scope target blocked · unverified → alert blocked · edit after approval blocked · expiry and all-clear ·
  the delivery adapter never makes network calls · a build-time check that no SMS, email or push packages exist
  · audit rows cannot be updated or deleted.
- **Record:** a complete Prompt 6 handoff (P5 §15G).

### Prompt 6: integration, hardening, demo (planned from the P1 summary; replace if the real Prompt 6 arrives)

- **Objective:** a reliable, secure, accessible demo on the deployed URL.
- **Prerequisites:** Prompt 5. The deploy thread finished. Supabase `DATABASE_URL` set in Vercel.
- **Implement:** Playwright smoke test of the demo path · scheduled ingestion (Vercel Cron) · security pass
  (headers and CSP, rate limits on write routes, `npm audit`, secret scan) · WCAG 2.2 AA pass · README and
  `docs/sachet/DEMO.md` with a 3-minute script and fallback plan · final copy review against `DESIGN.md` §7 ·
  remove dead placeholders.
- **May modify:** anything, for fixes only. Deploy config together with the deploy owner.
- **Must not change:** decisions 1–8 above.
- **Acceptance:** P1 §9 summary + team `CLAUDE.md` §12. The deployed URL works on a phone and a laptop, and the
  demo path passes twice in a row.
- **Tests:** full suite, Playwright on the deployed preview, accessibility check (axe), and a manual demo
  rehearsal log.
- **Record:** final status, known limits, and what a post-hackathon version would need.

## Prompt 1 Complete

- **Done:** repository audit; specification read-through; requirements and conflicts; final stack; architecture
  with diagrams (system, ingestion, verification and alert workflow, alert lifecycle); data model; risk
  principles; role matrix and tiers; MVP scope; plan for Prompts 2–6.
- **Files:** `docs/sachet/PROJECT_AUDIT.md`, `docs/sachet/ARCHITECTURE.md`, `STATE.md` (new);
  `docs/decisions.md` (entries 026–031); `README.md` (one Sachet pointer).
- **No application code, packages or deploy settings changed.** Baseline: 170 of 170 tests, lint and typecheck
  clean.
- **Next:** run Prompt 2 starting from this file. Q1, Q4 and Q7 were answered on 13 Dec; Q2, Q3 and Q5 remain open
  but do not block Prompt 2.

## Prompt 2 Complete

- **Done:** Postgres schema (16 tables), first migration, PGlite/Postgres switch, insert-only seed, read API,
  Sachet shell and pages, DEMO marking, risk scale, feed and verification badges, database health check.
- **Created:** `app/drizzle.config.ts`; `app/scripts/db-migrate.mts`, `db-seed.mts`; `app/src/server/db/`
  (`schema.ts`, `connect.ts`, `index.ts`, `seed.ts`, `seed-data.ts`, `ids.ts`, `migrations/0000_sachet_foundation.sql`);
  `app/src/server/sachet-api.ts`; `app/src/core/sachet.ts`; `app/src/data/sachet/nepal-districts.json`;
  `app/src/services/sachet/{areas,records}.ts`; `app/src/components/sachet/*`; `app/src/modules/sachet/records.tsx`;
  `app/src/lib/sachet-types.ts`; pages `/` (new dashboard), `/map`, `/incidents`, `/alerts`, `/about`;
  9 routes under `app/src/app/api/sachet/`; tests `app/test/sachet/{db,routes}.test.ts`.
- **Modified:** `package.json` (4 approved packages, `db:*` scripts, Node ≥ 22.18), `tsconfig.json`
  (`allowImportingTsExtensions`, so the scripts run TypeScript directly), `next.config.ts` (PGlite external,
  migrations traced; no deploy settings), `.env.example`, `.gitignore` (`/.data/`), `src/server/env.ts`,
  `src/config/{navigation,site}.ts`, `globals.css` (risk tokens), `api/health`, READMEs, `docs/decisions.md`
  (032–034), `app/docs/design-system.md` §7. The command center moved from `/` to `/climate` (git mv).
- **Database:** see app/README "Database". Fresh clone: `npm install && npm run dev` (PGlite migrates and
  seeds itself). Supabase: set `DATABASE_URL`, then `npm run db:migrate && npm run db:seed`. **Not yet applied
  to Supabase** (the person's project was empty and they are supplying their own data; no table was created
  there).
- **Models:** areas (country → province → district, GeoJSON + bbox), users (role, tier, no contact data),
  user_area_scopes, data_sources (`connection` live/curated/placeholder/demo), evidence_records (observed,
  historical, modelled, forecast in one table with the full provenance record), incidents (+ origin,
  verification status, duplicate_of), verification_records, risk_assessments, safety_actions, alerts
  (`is_demo` forced true by a CHECK), alert_targets, alert_actions, alert_evidence (exactly one link per row),
  demo_deliveries (`channel = 'demo'` forced), ingestion_runs, audit_events. Closed lists are CHECK constraints.
- **Seed:** 85 areas, 9 sources, 7 demo users (one per role, Chitwan scopes for reporter, verifier, author and
  approver with tier max `watch`), 3 demo evidence values, 3 demo incidents (1 verified + verification record,
  1 unverified, 1 wildlife-context example), 1 example assessment (`demo-example` v0), 1 draft advisory alert.
- **Public read rules (until Prompt 5 auth):** verified, historical and fictional demo incidents only; real
  unverified reports are counted but hidden; locations rounded to 3 decimals (~100 m), precision at least
  100 m; reporter never exposed.
- **Tests:** `npm test` 192 of 192 pass (170 existing + 22 new: migrations, seed idempotency, labels,
  provenance validity, constraints, every route's shape, 400 and 404 paths, health database check).
  `npm run lint` clean, `npm run typecheck` clean, `npm run build` succeeds. Browser check at 1440 and 360 px:
  no horizontal overflow after fixing the incident filters; the map falls back to a plain background when
  OpenFreeMap is unreachable (it is blocked in the build sandbox) and still draws the 77 districts.
- **Deferred / known gaps:** local-level and ward boundaries (need a licensed file; ask the person, who has
  data ready); `name_ne` and p-codes empty; the dashboard's assessments and evidence are demo rows until
  Prompt 3; the map has no hazard layers or keyboard district picker until Prompt 4; alert actions until
  Prompt 5.
- **Decisions preserved:** stack, architecture decisions 1–8, MVP scope and every safety constraint above are
  unchanged.

### Prompt 3 handoff checklist

1. Verify BIPAD, DHM, FIRMS, OpenAQ and wildlife datasets; record outcomes in `docs/sachet/DATA_SOURCES.md`.
2. Ingestion: `services/sachet/ingest.ts` writing `evidence_records` (ON CONFLICT on `record_id`) and an
   `ingestion_runs` row per source per run; `npm run ingest` and `POST /api/sachet/ingest` (Bearer
   `INGEST_SECRET`).
3. Hazard modules `services/sachet/hazards/{rain,flood,air,fire,wildlife}.ts` over the existing Open-Meteo
   adapters (forecast, air quality, flood) for any point or area in Nepal.
4. Risk engine `services/sachet/risk/` with versioned cited rules, `insufficient_data`, freshness → confidence,
   generated explanations; store results in `risk_assessments` (`is_demo = false`).
5. `GET /api/sachet/assess?area=<uuid>|lat=&lon=`; make `listSources()` feed state use the new runs.
6. Docs `HAZARD_INTELLIGENCE.md` and `RISK_METHODOLOGY.md`; tests with recorded fixtures only.

## Prompt 3 — Hazard Intelligence Complete

- **Providers live:** Open-Meteo forecast (rain), air quality (CAMS PM2.5), flood (GloFAS discharge forecast
  and 1991–2020 record), all keyless, through the existing adapters. **Cached:** last real values kept in
  `evidence_records` and used when a refresh fails. **Researched, not integrated:** DHM data and warnings,
  BIPAD (no documented public API or licence found), NASA FIRMS and OpenAQ (need keys), wildlife datasets
  (none openly licensed and reachable). Details: `docs/sachet/DATA_SOURCES.md`.
- **Credentials:** none available. Fire is `insufficient_data`; air quality is modelled only.
- **Rules (v1.0.0):** rain (DHM intensity terms), flood context (GloFAS percentile vs own 1991–2020 record),
  air quality (WHO 2021 PM2.5), wildlife context (documented incidents within 15 km, by recency), landslide
  and fire context-only (no level). `docs/sachet/RISK_METHODOLOGY.md`.
- **Freshness:** fresh / aging / stale / expired / unavailable / unknown, per kind and per source update
  cycle (`HAZARD_INTELLIGENCE.md` §4).
- **New code:** `services/sachet/{freshness,assess}.ts`, `services/sachet/risk/{engine,confidence,types}.ts`,
  `risk/rules/{rain,flood,air,wildlife,context-only}.ts`; flood adapter date range (additive).
- **Migration:** `0001_assessment_point` adds `risk_assessments.lat/lon`.
- **Endpoints:** `GET /api/sachet/assess?area=|lat=&lon=` (stores at most every 15 min per place),
  `GET /api/sachet/assessments/:id`, `POST /api/sachet/ingest` (Bearer `INGEST_SECRET`), `npm run ingest`;
  filters `evidence?source=&offset=`, `assessments?hazard=&latest=true`. Feed state now comes from
  ingestion runs ("degraded: latest refresh failed, earlier data kept").
- **Tests:** 219 of 219 pass (27 new: rule boundaries, freshness, missing → insufficient, observation ≠
  forecast, demo → low confidence, explanations cite only used evidence, summary driver, end-to-end assess on
  recorded Kathmandu responses, idempotent ingest, failed refresh keeps data). Lint and typecheck clean.
- **Gaps:** no real wildlife or incident data loaded (the person has data ready: ask for it); the flood
  comparison record has no recorded fixture, so it is untested against a real response; local levels missing.
- **Prompt 4 handoff:** the map and place check call `GET /api/sachet/assess` and render
  `assessments[].{level,explanation,factors,missing,confidence,validUntil}` and `summary.drivers`; the field
  page uses the same call with the device point; incidents timeline uses `/api/sachet/incidents`; the
  assistant gets read-only tools over `assessPlace(store:false)`, `listIncidents`, `listSources`.

## Prompt UX Redesign (partial, 13 Dec 2026, branch `claude/project-thread-0paxl6`)

Started at 16:32 local, after the 16:30 feature freeze, so scope was cut to the single highest-impact screen. UI only:
no API, data model or risk-method change.

Done:
- **Area assessment on the hazard map** (`app/src/modules/sachet/area-assessment.tsx`): picking a district now calls the
  existing `GET /api/sachet/assess?area=` and shows the overall picture, then one card per hazard with its level badge,
  reason, a "Why this level?" disclosure (evidence with kind and source, missing inputs, confidence, limitations),
  assessed and valid-until times, and a DEMO tag where it applies. Insufficient data is never shown as low.
- **Dashboard copy**: removed "added in the next stage" text now that the risk engine is merged, and added an
  "Assess a district" link to the map.

Not done (documented, not stubbed): navigation IA rename and role-based hiding; mobile bottom tabs; map layer toggles,
legend, search and geolocate; Field Safety page; incident review split view; multi-step alert creation wizard; Data
Health page beyond `/about#sources`; route assessment (no routing service exists, so it stays "Not implemented");
`docs/UI_STYLE_GUIDE.md`, `NAVIGATION.md`, `COMPONENTS.md`; new screenshots; Axe/Lighthouse audit.

Checks: typecheck, lint, 219/219 tests and `npm run build` pass. Not checked in a browser yet.
