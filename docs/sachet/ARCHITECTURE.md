# Sachet architecture

Decided in Prompt 1 (13 Dec 2026). The evidence is in [PROJECT_AUDIT.md](PROJECT_AUDIT.md), and the step-by-step
plan is in [../../STATE.md](../../STATE.md). This document extends the platform architecture in
[`docs/architecture.md`](../architecture.md). It does not replace it: the provenance record, adapter contract,
security rules and repo `CLAUDE.md` all still apply.

Sachet (the name of this project; the repo was previously called the Climate Intelligence Platform) is a Nepal-focused hazard intelligence and early-warning **prototype**. It shows what is observed,
forecast or historically recorded near a place, explains why an area gets a level of concern, and demonstrates
how a verified incident could become an approved alert. **No message ever leaves the system.**

## 1. Final decisions

| # | Concern | Decision | Why | Trade-off |
| --- | --- | --- | --- | --- |
| D1 | Base | **Build on the existing `app/`** (Next.js 16.5 App Router, TypeScript strict, React 19, Tailwind 4, Zod 4) | It is working and tested (170 tests), and already has the provenance core, adapters, map and assistant Sachet needs. Prompt 1 says to preserve a suitable stack | Global climate pages stay in the codebase. They move to a secondary nav group, not deleted |
| D2 | Backend | **Next.js route handlers in the same app** (`app/src/app/api/*`) with Zod validation. Business logic in `src/services/sachet/*` and data access in `src/server/db/*` | Already the pattern. One deployable. Keys stay server-side | No separate backend service. If Sachet needs to scale later, the service layer can move out |
| D3 | Database | **PostgreSQL through Drizzle ORM.** Local dev and tests use **PGlite** (embedded Postgres, a file in `app/.data/`, no Docker). The deployed app uses **managed Postgres on Supabase** via `DATABASE_URL`. Packages: `drizzle-orm`, `@electric-sql/pglite`, `postgres`, plus `drizzle-kit` as a dev dependency | Sachet needs saved users, reports, verifications, alerts and audit (the team rules' own exception). PGlite keeps `git clone && npm install && npm run dev` working on Windows with no database install. Drizzle supports PGlite and postgres-js with one schema ([PGlite ORM support](https://pglite.dev/docs/orm-support)) | 4 packages, more than team `CLAUDE.md`'s 3-package limit, so **the operator must approve first** (Q4). Supabase free projects have limits to check when the project is created |
| D4 | Geospatial storage | Geometry is stored as **GeoJSON (`jsonb`) plus bbox columns**. Spatial checks (point-in-polygon, distance to a line, buffers) run in TypeScript in `src/services/geo/spatial.ts`. **PostGIS is not required for the MVP** | The demo has a handful of areas, so in-memory geometry is fast and testable. PGlite's PostGIS is a separate 18.8 MB extension ([catalogue](https://pglite.dev/extensions/)). Keeping SQL plain keeps local and hosted the same | Not built for thousands of polygons. Moving to PostGIS later is a column change, documented here |
| D5 | Map | **MapLibre GL JS 6** + OpenFreeMap (existing, decisions 003 and 020). Sachet layers are added to `src/config/map-layers.ts` | Built and tested. Leaflet (team default) would rewrite a working module | — |
| D6 | Styling | The existing design system (tokens in `globals.css`, Instrument Sans + IBM Plex Mono, kind glyphs). Prompt 2 adds a **risk-level scale and DEMO marking** as a design addendum for approval (`DESIGN.md` §1) | Consistent and already approved | New tokens need the person's approval before UI code |
| D7 | Auth and roles | **Demo sign-in, no passwords.** A person chooses one of the seeded, fictional demo accounts. The server issues an HMAC-signed httpOnly session cookie (`SESSION_SECRET`, Node `crypto`, no new package). On a deployed site, privileged roles also need `DEMO_ACCESS_CODE`. Every protected action goes through one `authorize()` in `src/server/authz.ts` | Prompt 5 asks for the smallest honest development auth. No personal data, no credentials stored, and it works offline in a demo | **Not production authentication.** Labelled "Demo account" in the UI and docs. A real deployment would use an identity provider |
| D8 | Ingestion | **On request, through the existing adapter registry and cache.** A protected `POST /api/sachet/ingest` (with `INGEST_SECRET`) and `npm run ingest` store evidence snapshots and write an `ingestion_runs` heartbeat. Scheduling (Vercel Cron) is added in Prompt 6, after deployment settles | No queue or worker. Demo-safe. Does not touch deploy config while another thread owns it | Freshness depends on page traffic until the schedule exists. Stale states make that visible |
| D9 | AI | The existing Gemini assistant gains read-only Sachet tools (assessment, incidents, feed health) in Prompt 4. It **cannot** create reports, verify incidents or touch alerts | Explanations are grounded in records. AI tools stay read-only (repo rule) | — |
| D10 | Tests | **Vitest** (existing) for units, services, routes and the database against PGlite. **Playwright** smoke test of the demo path in Prompt 6 (`@playwright/test` as a dev dependency, decided then) | Already set up. PGlite makes database tests real without a server | — |
| D11 | Hosting | **Vercel** (existing plan, set up by another thread) + Supabase Postgres | First-class Next.js. Env management | Open-Meteo per-IP limits can bite sooner on shared hosts. The cache and token bucket reduce this |
| D12 | Geography | **All of Nepal.** Any place or route in Nepal can be checked. Areas are Nepal's provinces, districts and local levels (palikas), with wards added only where licensed boundaries exist. **Chitwan District is the worked example** used for demo seed data and the demo script, not a limit | The live inputs (Open-Meteo forecast, flood, air quality; FIRMS) cover the whole country. The person confirmed (13 Dec) that Chitwan is only an example. Chitwan stays the example because wildlife conflict, monsoon flooding, fire and air quality all occur there | Coverage differs by place: wildlife history and any station data exist only where a dataset covers them, and the UI must say "no records in our sources for this area", never "no incidents". About 750 local-level polygons still fit the in-memory spatial checks (D4) with a bbox pre-filter |

Rejected: rebuilding from zero; a separate Express or FastAPI backend; MongoDB; a microservice or queue; ML risk
models; Supabase Auth or the Supabase SDK (keeps the database provider-neutral and avoids extra packages);
real SMS or email providers in any mode.

## 2. System architecture

```mermaid
flowchart TB
  subgraph B["Browser (Next.js pages)"]
    DASH["Dashboard: area summary"]
    MAP["Hazard map: MapLibre"]
    AREA["Place and route check"]
    FIELD["Field safety (mobile)"]
    INC["Incidents and report form"]
    ALC["Alert centre (DEMO)"]
    OPS["Feed health"]
    ASK["Assistant"]
  end

  subgraph S["Server: Next.js route handlers"]
    API["/api/sachet/* + existing /api/*<br/>Zod validation, consistent errors"]
    AUTH["Session + authorize()<br/>roles, tier, area scope"]
    subgraph SV["Services"]
      HZ["Hazard intelligence<br/>weather, flood, AQI, fire, wildlife context"]
      RISK["Risk engine<br/>per-hazard rules, explanations"]
      GEO["Spatial: areas, geofence,<br/>route buffer"]
      VER["Incident verification"]
      ALR["Alert lifecycle + tiers"]
      DEMO["Demo delivery adapter<br/>simulated only"]
      HB["Feed health + heartbeat"]
      AUD["Audit log (append-only)"]
    end
    AIO["AI orchestrator<br/>read-only tools"]
  end

  subgraph D["Data integration (existing framework)"]
    REG["Adapter registry<br/>cache, breaker, token bucket"]
    OM["Open-Meteo: forecast,<br/>flood, air quality"]
    NEW["Prompt 3: BIPAD, DHM, FIRMS,<br/>OpenAQ if verified and keyed"]
    CUR["Curated datasets<br/>wildlife history, safety actions"]
  end

  DB[("Postgres<br/>PGlite locally, Supabase deployed")]

  B --> API
  API --> AUTH
  API --> SV
  API --> AIO
  AIO -- read-only --> HZ
  AIO -- read-only --> RISK
  HZ --> REG
  REG --> OM
  REG --> NEW
  HZ --> CUR
  RISK --> HZ
  RISK --> GEO
  ALR --> GEO
  ALR --> DEMO
  ALR --> AUD
  VER --> AUD
  HB --> REG
  SV --> DB
```

## 3. Module responsibilities

| Module | Owns | Must not |
| --- | --- | --- |
| Frontend (`src/app/*`, `src/components/*`) | Pages, map rendering, kind and risk badges, DEMO banners, loading, empty and error states | Hold secrets, call providers, decide permissions, compute risk |
| Backend API (`src/app/api/sachet/*`) | Request validation, session lookup, calling services, response shaping, error codes | Contain business rules or provider parsing |
| Ingestion (`src/adapters/*`, `services/sachet/ingest.ts`) | One adapter per source. Normalise to `ProvenanceRecord`. Store evidence snapshots. Write the heartbeat | Invent values, scrape against terms, run inside a page request for batch-only sources |
| Normalisation and provenance (`src/core/*`) | Record schema, kinds, units, freshness, validation | Be bypassed: no value is displayed without a record |
| Hazard intelligence (`services/sachet/hazards/*`) | Per-hazard interpretation of records for an area or point (rain, flood, AQI, fire, wildlife context) | Predict attacks, infer animal movement, state causation |
| Risk engine (`services/sachet/risk/*`) | Versioned rule sets, per-hazard levels, evidence lists, explanations, confidence, expiry | Average unrelated hazards, give a probability, return "low" when data is missing |
| Spatial (`services/geo/spatial.ts`, `services/sachet/areas.ts`) | Areas, point-in-polygon, route buffer and segment exposure, geofence checks | Invent road networks or claim road accessibility |
| Incident reporting and verification (`services/sachet/incidents.ts`) | Report intake, location validation, status, duplicates, verification records | Let reporters verify their own reports. Accept mob or unrest categories |
| Alert management (`services/sachet/alerts/*`) | State machine, tiers, approval and separation of duties, expiry, all-clear, links to evidence | Activate without approval, edit after approval, auto-escalate or auto-clear |
| Demo notification adapter (`services/sachet/delivery/demo.ts`) | Simulated delivery records to aggregate targets, simulated failures | Import any SMS, email, push or broadcast SDK. Send anything off the server |
| System health (`services/sachet/health.ts`, `/api/health`) | Feed states (healthy, degraded, stale, unavailable, unknown), last success and failure, database check | Imply "no hazard" from a healthy feed, or "hazard ended" from a failed one |
| Audit (`services/sachet/audit.ts`) | Append-only events for verification, alert and admin actions | Allow update or delete, including by admins |
| AI assistant (`src/ai/*`) | Plain-language explanation of stored assessments and records, with citations | Write to any table. Present itself as an official source |

## 4. Hazard data flow

```mermaid
flowchart LR
  T["Trigger: page request,<br/>npm run ingest, or<br/>POST /api/sachet/ingest"] --> A["Adapter fetch<br/>timeout, retry, breaker,<br/>token bucket, cache"]
  A -->|"ok"| N["Normalise to ProvenanceRecord<br/>kind, valid time, retrievedAt,<br/>unit (UCUM), attribution"]
  A -->|"fail"| F["Record failure in ingestion_runs<br/>serve last good value marked stale,<br/>or unavailable"]
  N --> V["Validate: range, unit,<br/>timestamp, geography, staleness"]
  V --> S[("evidence_records<br/>snapshot")]
  S --> H["Hazard intelligence<br/>per area / point"]
  C[("Curated: wildlife history,<br/>demo records, safety actions")] --> H
  H --> R["Risk engine rule set vN<br/>per-hazard level + evidence +<br/>missing inputs + expiry"]
  R --> RA[("risk_assessments")]
  RA --> UI["Dashboard, map, field safety,<br/>assistant explanations"]
  F --> HB[("ingestion_runs heartbeat")]
  HB --> UI
```

## 5. Incident verification and alert workflow

```mermaid
flowchart TB
  R1["Reporter submits report<br/>category from allowed list"] --> L{"Location inside<br/>a supported area?"}
  L -- no --> X1["Rejected at intake<br/>(400, reason shown)"]
  L -- yes --> U["Report: unverified<br/>visible as unverified only"]
  U --> V{"Verifier review<br/>(not the reporter)"}
  V -- duplicate --> D["Linked to original"]
  V -- rejected --> RJ["Rejected, reason recorded"]
  V -- verified --> VI["Verified incident<br/>+ verification record"]
  RA["Risk assessment or<br/>verified official warning"] --> AU
  VI --> AU["Author drafts alert<br/>tier, message from safety library,<br/>target areas, expiry"]
  AU --> G{"Geofence: targets supported<br/>and within author scope?"}
  G -- no --> X2["Blocked (403/422)"]
  G -- yes --> PA["Pending approval"]
  PA --> AP{"Approver: not the author,<br/>tier within limit, area in scope,<br/>evidence fresh?"}
  AP -- reject --> AR["Rejected"]
  AP -- approve --> OK["Approved (message and targets locked)"]
  OK --> SIM["Demo delivery adapter<br/>simulated, marked DEMO"]
  SIM --> AC["Active (demo)"]
  AC --> EX["Expired at expires_at"]
  AC --> CL["Cleared by authorised all-clear"]
```

### Alert lifecycle

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> pending_approval: author submits
  draft --> cancelled: author cancels
  pending_approval --> approved: approver (not author, tier and scope ok)
  pending_approval --> rejected: approver rejects
  pending_approval --> draft: author withdraws to edit
  approved --> active: demo delivery simulated
  approved --> cancelled: approver cancels before delivery
  active --> expired: expires_at reached
  active --> cleared: authorised all-clear
  rejected --> [*]
  cancelled --> [*]
  expired --> [*]
  cleared --> [*]
```

Rules: no transition skips `pending_approval`. Message, tier, targets and expiry are locked from `approved`
onward. A correction is a **new** alert that names the one it supersedes, and the old one is cleared. Delivery
outcomes (`queued`, `simulated_sent`, `simulated_failed`) live on `demo_deliveries`, not as alert states. If
every simulated delivery fails, the alert stays `approved` and can be retried. An alert never becomes active
because a timer ran out or a score rose, and never clears because a feed went quiet.

## 6. Data entities

Configuration that is reviewed in code (indicator catalogue, source registry, risk rule sets, map layers) stays
in the repo. The database holds runtime data. All times are UTC `timestamptz`, and every table has `id` (uuid)
and `created_at`.

| Entity | Purpose | Key fields |
| --- | --- | --- |
| `users` | Demo accounts only | `display_name`, `role`, `approval_tier_max` (approvers), `is_demo` (always true in MVP). No email or phone |
| `user_area_scopes` | Areas a user may act in | `user_id`, `area_id` |
| `areas` | Province, district, palika and ward units. Also the geofence polygons | `name`, `name_ne` (only when verified), `level`, `parent_id`, `pcode`, `geometry` (GeoJSON), `bbox`, `boundary_source` |
| `data_sources` | Mirror of `src/core/sources.ts` for foreign keys | `id` (same as the registry id), `name`, `authority`, `access`, `licence`, `attribution`, `update_frequency`, `enabled`, `connection` (`live`, `curated`, `placeholder`, `demo`) |
| `evidence_records` | Stored snapshot of a `ProvenanceRecord` used by an assessment or alert. Covers observations, model estimates and forecasts | `record_id` (provenance hash), `kind` (observed, historical, modelled, forecast), `hazard_type`, `indicator`, `value`, `unit`, `area_id`, `point`, `valid_from`, `valid_to`, `issued_at`, `retrieved_at`, `source_id`, `is_official_warning`, `record` (full jsonb), `stale` |
| `incidents` | Historical dataset rows, curated media items, community reports and demo records, in one table | `incident_type`, `origin` (`historical_dataset`, `curated`, `community_report`, `demo`), `verification_status` (`unverified`, `under_review`, `verified`, `rejected`, `duplicate`), `duplicate_of`, `occurred_at`, `reported_at`, `point`, `location_precision_m`, `area_id`, `species` (only if the source states it), `severity_reported`, `source_id`, `source_ref`, `reporter_id`, `is_demo` |
| `verification_records` | Who decided what about a report, and why | `incident_id`, `verifier_id`, `decision`, `reason`, `evidence_refs`, `decided_at` |
| `risk_assessments` | System-generated estimate, never official | `area_id` or `route_geom`, `hazard_type`, `level` (see §7), `rule_set` + `rule_version`, `contributing_factors` (jsonb), `evidence_ids`, `missing_inputs`, `confidence` (`low`, `medium`, `high` with a reason), `assessed_at`, `valid_until`, `explanation` |
| `safety_actions` | Curated, cited guidance library | `hazard_type`, `text`, `text_ne` (only when verified), `source_title`, `source_url`, `reviewed_by`, `reviewed_at`, `active` |
| `alerts` | A governed demo alert | `hazard_type`, `tier` (`advisory`, `watch`, `warning`), `title`, `message`, `state`, `author_id`, `approver_id`, `approved_at`, `effective_at`, `expires_at`, `cleared_at`, `cleared_by`, `supersedes_id`, `content_hash` (locks the approved content) |
| `alert_targets` | Target areas (aggregate, no recipients) | `alert_id`, `area_id` |
| `alert_actions` | Safety actions attached to an alert | `alert_id`, `safety_action_id`, `order` |
| `alert_evidence` | Links to supporting records | `alert_id`, `incident_id` or `risk_assessment_id` or `evidence_record_id` |
| `demo_deliveries` | Simulated delivery per target | `alert_id`, `area_id`, `channel` = `demo`, `status`, `simulated_at`, `failure_reason`, `note` = "DEMO – no message sent" |
| `ingestion_runs` | Feed heartbeat and history | `source_id`, `started_at`, `finished_at`, `status`, `records`, `error_summary` (keys stripped) |
| `audit_events` | Append-only trail | `actor_id`, `action`, `entity`, `entity_id`, `before_hash`, `after_hash`, `detail`, `at`. No update or delete path in code. Prompt 5 adds a database trigger that rejects them |

How the six kinds of information stay distinct:

| Kind | Stored as |
| --- | --- |
| Observed event | `evidence_records.kind = observed` |
| Official warning or forecast | `evidence_records.kind = forecast` (model forecasts) or `is_official_warning = true` with the issuing authority as `source_id` (only from a verified official source) |
| Historical incident | `incidents.origin = historical_dataset` (or `curated`) |
| User report, unverified | `incidents.origin = community_report`, `verification_status = unverified` |
| Verified report | The same row with `verification_status = verified` and a `verification_records` row |
| System risk estimate | `risk_assessments` (always labelled "Sachet estimate, not an official warning") |

## 7. Risk assessment principles

1. **One assessment per hazard.** Rainfall, river flow (flood context), air quality, fire, wildlife context.
   Landslides are rainfall context only. An area summary shows the highest level **and names the hazard driving
   it**. Levels are never averaged.
2. **Levels:** `insufficient_data` · `low` · `moderate` · `high` · `critical`. "Low" is displayed as "Low
   concern: not a safety guarantee". There is no "normal" or "safe". Each level has a text label and a shape
   glyph, so colour is never the only signal.
3. **Documented criteria only.** Each rule cites its basis: a Nepal DHM criterion where verified, a WHO guideline
   for PM2.5, the provider's own flags (GloFAS return periods if exposed by the source). Where no defensible
   number exists, the rule is **qualitative**, for example "forecast rain is in the top decile of this location's
   1991–2020 record". That uses the existing statistics service and says so. Rule sets are versioned files in
   `services/sachet/risk/rules/`.
4. **Historical incidents are context.** Wildlife and past-incident rules describe *where incidents have been
   recorded and when*, scaled by recency and distance, and the output text says "documented in the area". Such a
   rule can raise the wildlife **context** level, but never produces a probability or an attack forecast.
5. **Exposure is separate from hazard.** An assessment records the hazard evidence, the exposed feature (area,
   route segment, field point) and the distance, kept apart from severity. Vulnerability is out of scope until
   data supports it.
6. **Freshness lowers confidence.** Each input has the source's expected update frequency. Stale inputs are
   kept, labelled and lower `confidence`. If a required input is missing or stale beyond its limit, the result
   is `insufficient_data` and lists what is missing.
7. **Explanations are generated from the evidence list**, never free text. They cover what was considered,
   sources, valid or issue times, why the level was given, what is missing, confidence, and when it expires. The
   assistant may rephrase a stored explanation, but must cite the same records.
8. **No accuracy claims.** Rules are labelled "indicative, not validated". Any future validation is reported per
   hazard against a named dataset (repo decision 012).

## 8. Security and alert governance

### Roles

| Role | Purpose |
| --- | --- |
| `viewer` | Anyone, without signing in |
| `reporter` | Demo community or field reporter |
| `verifier` | Reviews reports in assigned areas |
| `author` | Drafts alerts in assigned areas |
| `approver` | Approves alerts up to `approval_tier_max` in assigned areas |
| `operator` | Watches feed health and runs ingestion |
| `admin` | Manages demo users, area scopes and the safety library |

### Permissions (all enforced in `authorize()` on the server)

| Action | viewer | reporter | verifier | author | approver | operator | admin |
| --- | --- | --- | --- | --- | --- | --- | --- |
| View map, assessments, verified incidents, active demo alerts | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| View unverified reports (labelled) | — | own | scope | scope | scope | — | ✓ |
| Submit a report | — | ✓ | ✓ | ✓ | — | — | — |
| Verify, reject or mark a report duplicate | — | — | scope, not own | — | — | — | — |
| Draft or edit an alert (draft only) | — | — | — | scope | — | — | — |
| Approve or reject an alert | — | — | — | — | scope, tier ≤ max, not author | — | — |
| Run the demo delivery simulation | — | — | — | — | the approver, scope | — | — |
| All-clear an active alert | — | — | — | — | scope, tier ≤ max | — | — |
| View feed health, run ingestion | — | — | — | — | — | ✓ | ✓ |
| Manage demo users, scopes, safety library | — | — | — | — | — | — | ✓ |
| Change audit history or demo-only mode | — | — | — | — | — | — | — (nobody) |

One demo user holds one role. That keeps separation of duties obvious in a live demo.

### Tiers

| Tier | Meaning | Approver needs | Allowed evidence |
| --- | --- | --- | --- |
| `advisory` | Be aware | `approval_tier_max` ≥ advisory | Verified incident or a risk assessment at `moderate` or above |
| `watch` | Be prepared | ≥ watch | A verified incident, or an assessment at `high` or above with fresh evidence |
| `warning` | Act now | = warning | A verified incident plus fresh supporting evidence. Stale evidence blocks approval |

For every tier, the approver's area scope must cover every target area. These tier names are a cautious proposal: no available source document defines tiers (audit §2). They are kept
distinct from risk levels on purpose. An assessment level never maps to a tier automatically.

### Fixed safety constraints

- `DEMO_MODE` cannot be switched off. The delivery adapter is the only adapter, and it fails closed. A test
  fails the build if any SMS, email, push or broadcast package is imported.
- Every alert surface shows "DEMONSTRATION – not an official warning. No messages were sent."
- Report categories are a closed list of hazard types (wildlife, flood, landslide, fire, smoke, heavy rain, other
  environmental). There are no categories for crowds, protests, unrest or people.
- Safety actions come only from the cited `safety_actions` library. If no action exists for a hazard, the gap is
  shown instead of inventing one.
- Reports store an approximate location (rounded to about 100 m in public views) and no reporter contact
  details. Personal data is never sent to the free-tier AI.
- Secrets stay in server env vars: `DATABASE_URL`, `SESSION_SECRET`, `DEMO_ACCESS_CODE`, `INGEST_SECRET` and the
  existing provider keys. Nothing uses `NEXT_PUBLIC_`.

## 9. MVP scope and limitations

| Capability | MVP status | Data |
| --- | --- | --- |
| Rain and heavy-rain context | Works | Open-Meteo forecast (forecast, modelled). DHM stations if verified in Prompt 3 |
| River flow / flood context | Works | Open-Meteo Flood, GloFAS (modelled discharge; nearest modelled river may be wrong). BIPAD or DHM warnings only if verified |
| Air quality | Works | Open-Meteo Air Quality, CAMS (modelled). OpenAQ stations where a key exists and stations cover the place |
| Fire | Works with a key | NASA FIRMS (observed). Without `NASA_FIRMS_MAP_KEY`, shown as unavailable, never faked |
| Wildlife conflict context | Works where records exist | Curated historical records with citation if licence allows (Chitwan first), plus clearly labelled demo records. Elsewhere: "no records in our sources", never "no conflict" |
| Landslide | Context only | Rainfall and slope context text. No automated landslide level |
| Place check (area or point) | Works | Risk engine over the evidence above |
| Route check | Works for a user-drawn route, labelled "Manual route, not road-network routing". Real routing is future work | Buffer and segment exposure in `spatial.ts` |
| Field safety (mobile) | Works | Area assessment + safety library. Never "you are in danger" |
| Incident reports and verification | Works | Demo users and demo records |
| Tiered alerts, approval, expiry, all-clear | Works | Demo only |
| Simulated delivery | Works | Demo adapter only |
| Feed health and heartbeat | Works | `ingestion_runs`, `/api/health` |
| Nepali UI, offline mode, real routing, SMS or real dispatch, ML prediction | **Future work**, labelled as such | — |

**What the final demo proves:** a person checks any place or route in Nepal (the demo script uses Chitwan as the example) and sees each hazard's level with its
evidence, sources, times and gaps. A demo reporter files a wildlife report that stays unverified. A verifier
confirms it. An author drafts an advisory from the safety library. A *different* approver approves it, and the
simulated delivery runs, visibly marked DEMO. The alert then expires or is cleared. Every step is in the audit
log, and blocked shortcuts (self-approval, unverified report → alert, out-of-scope target) fail on screen.

## 10. Implemented in Prompt 3 (13 Dec 2026)

- `services/sachet/assess.ts`: resolves a district or point, gathers inputs through the existing
  `getIndicatorData` (no new provider code except a date range option on the flood adapter), falls back to
  stored real values on failure, runs the engine, stores evidence and assessments, and runs ingestion.
- `services/sachet/freshness.ts`: per-kind freshness. `services/sachet/risk/`: engine, confidence, six
  versioned rules. Hazard modules are the rule files rather than separate `hazards/*` files: each hazard's
  interpretation and rule are one unit, which keeps them testable without I/O (adjustment of §3).
- Endpoints: `GET /api/sachet/assess`, `GET /api/sachet/assessments/:id`, `POST /api/sachet/ingest`
  (Bearer `INGEST_SECRET`, 503 when unset), `npm run ingest` (calls the running server). Filters added on
  evidence (`source`, `offset`) and assessments (`hazard`, `latest`).
- Migration 0001 adds `risk_assessments.lat/lon` (additive).
- Details: [HAZARD_INTELLIGENCE.md](HAZARD_INTELLIGENCE.md), [RISK_METHODOLOGY.md](RISK_METHODOLOGY.md),
  [DATA_SOURCES.md](DATA_SOURCES.md).

## 11. Implemented in Prompt 5 (13 Dec 2026)

Alert governance and the simulated notification path: signed session and demo sign-in, a single `authorize()`
policy, public report intake, the verification workflow, the alert state machine with tiers, separation of
duties, a content hash and database content lock, district geofencing, an (empty) cited safety-guidance library,
the demo delivery adapter, append-only audit triggers (migration 0002) and the alert centre, report, review-queue,
ops and login pages. See [ALERT_GOVERNANCE.md](ALERT_GOVERNANCE.md),
[INCIDENT_VERIFICATION.md](INCIDENT_VERIFICATION.md), [NOTIFICATION_SIMULATION.md](NOTIFICATION_SIMULATION.md)
and [SECURITY_REVIEW.md](SECURITY_REVIEW.md); decisions 040–049.
## 11. Implemented in Prompt 4 (13 Dec 2026)

- Pages: `/map` (hazard map with layers, legend, records list, place check with a "Why this level?" panel,
  manual route check), `/field` (Field Safety, plain language, mobile first), and an incident timeline at the
  top of `/incidents`. The dashboard gains a geographic situation panel and a source health panel.
- Services: `services/geo/spatial.ts` (pure route geometry: validation, length, nearest point, precision-aware
  exposure classes, district runs), `services/sachet/map-features.ts` (pure GeoJSON builders),
  `services/sachet/map.ts` (incident and evidence queries, district risk layer), `services/sachet/route.ts`,
  `services/sachet/timeline.ts`, `services/sachet/field.ts`.
- Endpoints: `GET /api/sachet/map/features`, `GET /api/sachet/map/risk`, `GET /api/sachet/timeline`,
  `POST /api/sachet/route`, `GET /api/sachet/field`. All inputs are Zod-validated; the browser calls only these.
- Assistant: six read-only Sachet tools in `ai/tools/sachet.ts` and a Sachet section in the system prompt.
- Sachet map record types, symbols and labels live in `core/sachet-map.ts` and `modules/sachet/`, not in
  `config/map-layers.ts`, which stays the climate workspace's raster registry (decision 035).
- No schema change and no migration. Details: [MAP_AND_GEOSPATIAL.md](MAP_AND_GEOSPATIAL.md),
  [LOCATION_AND_ROUTE_ASSESSMENT.md](LOCATION_AND_ROUTE_ASSESSMENT.md), [FIELD_SAFETY.md](FIELD_SAFETY.md).
