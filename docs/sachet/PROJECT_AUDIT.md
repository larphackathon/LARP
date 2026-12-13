# Sachet project audit (Prompt 1 of 6)

Audited 13 Dec 2026 on branch `claude/project-thread-o2c1wj`, from `main` at `69137af` (PR #6 merged).
Companion documents: [ARCHITECTURE.md](ARCHITECTURE.md) (decisions and design) and [../../STATE.md](../../STATE.md)
(the handoff file for Prompts 2–6).

> **Why these files live in `docs/sachet/`.** Prompt 1 asks for `docs/ARCHITECTURE.md`, and later prompts ask for
> `docs/DATA_SOURCES.md`. The repo already has `docs/architecture.md` and `docs/data-sources.md`. The team works
> on Windows, where file names ignore case, so `ARCHITECTURE.md` and `architecture.md` would be the same file and
> one would overwrite the other. All Sachet documents therefore go in `docs/sachet/`. Wherever a later prompt
> names `docs/<NAME>.md`, read it as `docs/sachet/<NAME>.md`.

## 1. What was inspected

| Area | What was checked | Result |
| --- | --- | --- |
| Git | `git status`, branches, last 20 commits | Clean tree. `main` holds Prompts 02–06 of the earlier Climate Intelligence Platform sequence and the climate skills (PRs #2–#6) |
| Structure | Full file list, excluding `node_modules` and build output | One Next.js app in `app/`, docs in `docs/`, ten Claude skills in `.claude/skills/` |
| Manifests | `app/package.json`, `package-lock.json`, `tsconfig.json`, `eslint.config.mjs`, `vitest.config.mts`, `next.config.ts` | Next.js 16.5.1, React 19.3.1, TypeScript strict, Tailwind CSS 4.3.3, MapLibre GL 6.22, Recharts 3.11, Zod 4.6, `@google/genai` 3.9, Vitest 5.1, ESLint 10. Node ≥ 22 |
| Database | Searched for schemas, migrations, ORMs and connection strings | **None.** Decision 007 deferred any database to "Phase 6" |
| Auth | Searched for sessions, users and roles | **None.** The assistant uses an anonymous hashed httpOnly cookie only (decision 025) |
| Routes | `app/src/app/**` and `app/src/app/api/**` | 10 pages and 24 API routes (listed in section 3) |
| Services, adapters, AI | `app/src/{core,adapters,services,ai,server,config}` | Real, tested data engine. Listed in section 3 |
| UI | `app/src/components`, `globals.css`, `app/docs/design-system.md` | Tokenised design system with kind glyphs, panels, charts and map components |
| Docs | `README.md`, `CLAUDE.md`, all of `docs/`, `app/docs/` | Read in full: architecture, decisions, requirements, roadmap and data sources |
| Env | `app/.env.example`, `app/src/server/env.ts` | Zod-validated, all keys optional, no secrets committed |
| Tests and scripts | Ran `npm ci`, `npm run typecheck`, `npm run lint` and `npm test` in `app/` | Typecheck clean, lint clean, **170 of 170 tests pass** in 11 files (Vitest, recorded fixtures, no live calls) |
| Deploy config | Looked for `vercel.json` and CI workflows | None in the repo. Another thread is deploying to Vercel, so this audit changed no deploy settings |

## 2. Specification files

Prompt 1 lists six specification files. Each is either read in full or listed as unavailable.

### Read in full

| File | Where it was found | What it requires (summary) |
| --- | --- | --- |
| `DESIGN.md` | Project upload `6576ffd9…` (not committed to the repo) | Write a design plan before UI code (subject, 4–6 named colours, type, layout, one memorable element, generic check) **and wait for approval**. Draw visuals from the subject. Avoid the listed "generic AI" defaults and default fonts. Chart titles state the answer. Show uncertainty visually. Show source and time near every chart. Sentence case, plain verbs ("Check my village"). Phone width 360 px, visible focus, reduced motion. If it conflicts with CLAUDE.md, CLAUDE.md wins |
| `RESEARCH_SETUP.md` | Project upload `a71047e0…` | Perplexity finds sources and Gemini reads docs. A number goes in the pitch only with a URL, seen in both tools or on the official page. Commit `DATA_SOURCES.md` and `FACTS.md`. Lists keyless starting sources (Open-Meteo ×5, NASA POWER, OWID) and keyed ones (OpenAQ, NASA FIRMS). Never paste personal data into chat tools |

The Sachet prompt file itself (Prompts 1–6, 4,870 lines, upload `c3630434…`) was also read. One more upload
materially affects implementation:

| File | Where | Relevance |
| --- | --- | --- |
| Team `CLAUDE.md` ("Team LARP Build Rules") | Project upload `bb5dd511…`. Not the repo's `CLAUDE.md` | Event rules: a 6-hour hackathon, a live 3-minute demo, push every 30–40 minutes, feature freeze at 16:30. Default stack is Next.js + TypeScript + Tailwind + Recharts, with **Leaflet** for maps, Vercel hosting, **no database unless needed (then Supabase)**. Ask before installing **more than 3 packages**. Says "Nothing is pre-built. Start from zero" |

### Unavailable source files

Not in the repo, `/mnt/project-files/`, or any upload in this project. Their contents were not invented.

- `PROMPT_ENGINEERFOR CHATGPT.md`
- `CHATGPT_SETUP.md`
- `PRE_EVENT_CHECKLIST.md`
- `ai_studio_code.txt`

Consequence: Prompt 1 asks to verify heartbeat monitoring, mob/unrest exclusion, tiered alerting, DEMO-only
delivery and similar requirements "against the source files". Those requirements appear **only in the Sachet
prompt text itself** (Prompt 1 §8 and Prompt 5 §16). This audit treats the prompt text as the specification for
them. If one of the missing files defines different tiers, roles or wording, it will win once it is supplied
(see open question Q3 in `STATE.md`).

### Defects in the prompt file

- **Prompt 6 is missing.** The file contains Prompt 5 twice: lines 2394–3630 and 3631–4870 differ only in three
  blank lines. Prompt 6 is known only from the one-line summary in Prompt 1 §9. The Prompt 6 plan in `STATE.md`
  is built from that summary and the Prompt 5 handoff requirements.

## 3. Repository status: what exists and is worth keeping

The repo is a working, tested climate intelligence app, not an empty project. Almost everything below is
reusable for Sachet as it stands.

| Capability | Where | Sachet use |
| --- | --- | --- |
| Provenance record (Zod), five data kinds plus "unavailable", staleness | `src/core/provenance.ts`, `data-kinds.ts`, `validation.ts` | The base of every hazard observation and forecast. Becomes the evidence snapshot stored in the database |
| Source registry with verification dates | `src/core/sources.ts` | Source of truth for the `data_sources` table |
| Adapter framework: timeout, retries with backoff, circuit breaker, token bucket, LRU cache | `src/adapters/shared/*`, `registry.ts` | New Sachet adapters (BIPAD, DHM, FIRMS, curated wildlife) plug in here |
| Keyless adapters: Open-Meteo (forecast, archive, air quality, flood, geocoding), NASA POWER, GISTEMP, NOAA GML, OWID | `src/adapters/*` | Open-Meteo forecast, flood and air quality are Sachet's core live inputs |
| Source health | `GET /api/health` (`?probe=1`), `modules/source-health-table.tsx` | Basis of feed health and heartbeat |
| Statistics and insight rules | `src/services/{stats,analysis,insights,methods}.ts` | Historical context. Rules stay statistical, with no causal wording |
| Map workspace: MapLibre 6, OpenFreeMap, tile proxy, layer registry, legends, time bar | `src/app/geographic/*`, `src/config/map-layers.ts`, `/api/tiles`, `/api/map/*` | Sachet's hazard map extends this registry rather than building a second map |
| Hotspot screening (fixed thresholds) | `src/services/geo/hotspots.ts` | A pattern for hazard rules. Its thresholds are Indian and WHO values (see technical debt) |
| Geometry helpers | `src/services/geo/geometry.ts`, `region.ts` | Starting point for point-in-polygon and distance-to-line work |
| Gemini assistant: read-only Zod tools, evidence check, server conversations | `src/ai/*`, `/api/assistant*` | Explains assessments ("Why is this place elevated?") using the same tools |
| App shell, nav registry, design tokens, kind badges, source attribution, states, toast, dialog | `src/components/*`, `src/config/navigation.ts` | Sachet pages slot into the nav registry. The existing visual identity is kept |
| Tests: 170 with fixtures | `app/test/*` | Must keep passing in every Sachet prompt |
| Ten climate skills | `.claude/skills/*` | `climate-risk-assessment`, `weather-intelligence`, `air-quality-intelligence`, `agricultural-intelligence` and `climate-visualisation-and-mapping` apply directly |

Pages today: Command center (`/`), Geographic comparison (`/overview`), Geographic intelligence (`/geographic`),
Data explorer, Analytics, Assistant, Insights, Methodology and Design system. They are global climate views.
Sachet keeps them as a secondary "Climate context" group (decided in `ARCHITECTURE.md`).

## 4. Requirements extracted

Sources are cited in brackets: P1–P5 = Sachet Prompt N, D = `DESIGN.md`, R = `RESEARCH_SETUP.md`,
T = team `CLAUDE.md`, C = repo `CLAUDE.md`.

### Product

1. Localised hazard intelligence for Nepal, covering weather and climate, wildlife conflict, air quality and fire,
   place and route exposure, and farmer and outdoor-worker safety [P1 §2].
2. A coherent demo flow: hazard information, then localised risk assessment, then a controlled alert
   simulation [P1 §3].
3. A modular design that can add official sources and emergency integrations later [P1 §2F].

### Honesty and science

4. No animal-attack prediction. Historical incidents are not proof of future attacks [P1 §2B, P3 §8].
5. Keep correlation, contributing factors and causation separate [P1 §2C].
6. Route results are "indicative", never "safe". Do not invent road networks [P1 §2D, P4 §6].
7. Never claim an individual farmer is in danger from an area-wide assessment [P1 §2E, P4 §7].
8. Explainable rules, not a black box. No invented thresholds or accuracy. "Insufficient data" is a
   first-class result, and absence of reports is not evidence of safety [P1 §7, P3 §7].
9. Every value carries source, time, kind and attribution, and stale values are marked [C, T §5, D §5].
10. Demo records are labelled `DEMO DATA — NOT A VERIFIED REAL-WORLD INCIDENT` [P2 §6].

### Safety and governance

11. Delivery is simulated and visibly marked DEMO. No SMS, broadcast, email or dispatch [P1 §8, P5 §7, §16].
12. An unverified report never creates a public alert [P1 §8, P5 §16].
13. Automated estimates are never shown as official warnings [P1 §8].
14. Role-based, server-side authorisation with separation of duties. Authors cannot approve their own alerts
    [P5 §2].
15. Tiered approval, alert expiry and an authorised all-clear. No automatic escalation or clearing [P5 §4–5].
16. Geofence validation: targets must be supported areas within the actor's scope [P5 §6].
17. A curated, cited safety-action library. No invented instructions [P5 §8].
18. Heartbeat and feed health, with the states healthy, degraded, stale, unavailable and unknown [P5 §9].
19. No crowdsourced mob or unrest alerts [P1 §8, P5 §16].
20. Append-only audit history [P5 §12].
21. Secrets stay in server env vars only [C, T §7].

### Delivery

22. Push every 30–40 minutes, plus a live 3-minute demo that must work [T §1].
23. The app works from a fresh `git clone && npm install && npm run dev` [T §10].
24. Write a design plan before UI work and get it approved [D §1].

## 5. Conflicts between documents

| # | Conflict | Sources | Resolution |
| --- | --- | --- | --- |
| C1 | "Start from zero, nothing is pre-built" against "inspect and preserve existing working code" | Team `CLAUDE.md` §1 vs Sachet P1 §1, §4, §11 | Build Sachet on the existing app. **Confirmed by the person on 13 Dec: Sachet is this project under a new name** |
| C2 | Maps: Leaflet against MapLibre | Team `CLAUDE.md` §4 vs repo decisions 003 and 020 | Keep MapLibre. It is built, tested and in use. Switching would rewrite a working module, which team `CLAUDE.md` §3 also forbids without asking |
| C3 | Database: "none by default, Supabase only if truly needed" and repo decision 007 "no database until Phase 6" against Sachet's need for users, reports, verification, alerts and audit | Team `CLAUDE.md` §4, repo decision 007 vs P2 §5, P5 | Sachet truly needs saved data, so add Postgres now. That is team `CLAUDE.md`'s own exception, and it brings repo Phase 6 forward. See ARCHITECTURE D3 |
| C4 | Package budget: ask before installing more than 3 packages, against a Prompt 2 that needs an ORM, an embedded database and a Postgres driver | Team `CLAUDE.md` §3 vs P2 §5 | Prompt 2 adds 4 packages (listed in ARCHITECTURE D3). **Ask the operator first** (Q4) |
| C5 | `DESIGN.md` says write a design plan and wait for approval. The Sachet prompts expect each prompt to finish without stopping | `DESIGN.md` §1 vs P2 §3 | Prompt 2 writes a short Sachet design addendum to `app/docs/design-system.md` before UI code and asks the person for approval. The existing approved design system stays the base, so only the new parts (risk scale, demo marking, alert surfaces) need approval |
| C6 | Doc paths `docs/ARCHITECTURE.md` and `docs/DATA_SOURCES.md` against the existing `docs/architecture.md` and `docs/data-sources.md` on case-insensitive Windows | P1 §10, P3 §14 vs repo | Use `docs/sachet/` (see the note at the top) |
| C7 | Prompt 6 missing, Prompt 5 duplicated | Sachet prompt file | Plan Prompt 6 from P1 §9. Ask the person for the real Prompt 6 (Q2) |
| C8 | Existing hotspot thresholds are Indian IMD values. Prompt 3 forbids reusing a threshold from another context without justification | `hotspots.ts` vs P3 §7B | Sachet rules cite Nepal DHM criteria where verified. Otherwise they are qualitative or explicitly labelled "screening threshold from IMD (India)". Existing global hotspots stay as they are |

## 6. Technical debt, risks and missing capabilities

**Missing (Sachet needs it):** database and migrations, demo authentication and roles, Nepal administrative
areas, incident reports and verification, risk assessments, alerts, demo delivery, a safety-action library,
audit log, and a stored ingestion heartbeat.

**Debt and risks:**

- **No Nepal-specific sources are verified yet.** BIPAD Portal (incidents and loss data) and DHM
  (`hydrology.gov.np`, river and rain stations) are documented in reports, but **no public API was verified** in
  this audit. Prompt 3 must verify them before building against them.
- **Wildlife data is historical and sparse.** A Chitwan buffer-zone conflict dataset for 1998–2016 exists on
  Mendeley Data ([DOI 10.17632/frjjcs67xy.1](https://data.mendeley.com/datasets/frjjcs67xy), CC BY 4.0). The
  landing page lists no files, and it says re-use needs the producing organisations' consent. DNPWC has
  published a [conflict profiling report](https://dnpwc.gov.np/media/files/Profiling_of_Protected_and_Human__Wildlife_Conflicts_-Final_Report.pdf).
  No live wildlife feed is known, so the MVP wildlife layer is historical context plus clearly labelled demo
  records.
- **Ward boundaries are not confirmed.** The HDX Nepal COD-AB page (modified 21 Mar 2024) did not list ward-level
  data or a licence in the text this audit could read. Community GeoJSON of local levels exists
  ([younginnovations/nepal-locallevel-map](https://github.com/younginnovations/nepal-locallevel-map)), with its
  licence still to check. The MVP therefore uses provinces, districts and local levels (palikas) for the whole country, and wards are optional.
- **Keys:** OpenAQ and NASA FIRMS adapters are placeholders without keys. Fire and station AQI depend on the
  operator creating keys (Q5).
- **Open-Meteo free tier is non-commercial**, rate-limited per IP, and can be limited sooner on shared hosts such
  as Vercel (existing docs).
- **Landslides** have no verified, defensible data source for automated assessment. The MVP shows rainfall
  context only, never landslide predictions.
- `docs/requirements.md` and `docs/roadmap.md` describe the earlier multi-topic platform. They remain valid
  history. Sachet scope is defined in `docs/sachet/` and `STATE.md`.
- The `/topics` config system described in `docs/architecture.md` was never implemented. Sachet does not need it,
  and should not add it now.

## 7. Assumptions and unresolved decisions

Assumptions, labelled as such:

- **A1.** ~~Assumption~~ Confirmed 13 Dec: Sachet is this project, renamed. Geography is all of Nepal; Chitwan is the worked example.
- **A2.** The event is the team hackathon in team `CLAUDE.md`, and the live demo is the priority over breadth.
- **A3.** English UI first. Nepali text appears only where a verified translation is supplied (no machine
  translation of safety instructions).
- **A4.** Deployment stays on Vercel, set up by the other thread.

The questions that need answers are kept in one place, `STATE.md` → "Outstanding questions".
