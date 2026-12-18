<div align="center">

<img src="app/public/brand/sachet_logo_stacked_color.svg" alt="Sachet" height="120" />

# Sachet

**Nepal hazard intelligence and early warning, with the evidence shown.**

A working prototype of an evidence-first hazard and climate platform. Every number says what it is, when it is
valid, where it came from and how old it is.

### 🏆 2ND PLACE — TRINITY INTERNATIONAL SS & COLLEGE HACKATHON

Team 29

<img src="docs/photos/second-place-award.jpg" alt="The team receiving the second-place award and medals at the Trinity International SSN College Hackathon, organised by HISSAN and managed by Lets Learn" width="560">

<br><br>

<a href="https://larp-gamma-roan.vercel.app"><img src="https://img.shields.io/badge/OPEN%20THE%20LIVE%20APP-larp--gamma--roan.vercel.app-1D5C75?style=for-the-badge&logo=vercel&logoColor=white" alt="Open the live Sachet app at larp-gamma-roan.vercel.app" height="44"></a>

## 👉 [Try Sachet live: larp-gamma-roan.vercel.app](https://larp-gamma-roan.vercel.app)

No sign-in or install needed. It opens in any browser, on a phone or a laptop.

</div>

> **Status:** prototype for evaluation, not an official warning system. Alert delivery is simulated and nothing is
> sent to anyone. Demo data is labelled DEMO wherever it appears.

![Sachet dashboard in the Premium Light theme](docs/screenshots/dashboard-light.jpg)

## Contents

1. [What Sachet is](#what-sachet-is)
2. [Hackathon result](#hackathon-result)
3. [The problem](#the-problem)
4. [The solution](#the-solution)
5. [Features](#features)
6. [Saathi, the helper robot](#saathi-the-helper-robot)
7. [Gemini integration](#gemini-integration)
8. [Themes](#themes)
9. [Tech stack](#tech-stack)
10. [Architecture](#architecture)
11. [Screenshots](#screenshots)
12. [Install](#install)
13. [Local development](#local-development)
14. [Environment variables](#environment-variables)
15. [Gemini setup](#gemini-setup)
16. [Deploy on Vercel](#deploy-on-vercel)
17. [Directory structure](#directory-structure)
18. [Usage and demo path](#usage-and-demo-path)
19. [Security](#security)
20. [Data sources](#data-sources)
21. [Limitations](#limitations)
22. [Roadmap](#roadmap)
23. [Team](#team)
24. [Credits and licences](#credits-and-licences)

## What Sachet is

Sachet (सचेत, "alert" or "aware") is a hazard intelligence and early-warning **prototype** for Nepal. It brings
rain, river, air-quality, fire, wildlife and incident information for a place or a route into one screen, explains
why each hazard gets its level of concern, and demonstrates a governed path from a verified report to an approved
alert.

It sits on a climate evidence engine, so the same app also offers a keyless climate workspace: a command center,
geographic comparison, a map workspace, historical analytics, statistical insights and an AI assistant that answers
only from read-only tool results.

## Hackathon result

Sachet won **2nd place at the Trinity International SSN College Hackathon**. This repository is the code behind
that entry, and it has continued to be developed since. The details of what changed after the event are in
[docs/decisions.md](docs/decisions.md) (rows 051 to 054).

## The problem

Local weather, river, air-quality and wildlife information in Nepal is spread across many providers, in different
units, times and levels of reliability. A person deciding whether to cross a river, travel a road or farm a field
has to judge each number's age and origin alone.

- **Field users and community reporters** want one place to check a location or route and see what is known, what
  is missing and how old it is.
- **Verifiers, authors and approvers** need a traceable path from a report to any alert, with separation of duties.
- **Analysts and judges** need to see exactly where each number came from and how it was derived.

## The solution

Sachet treats evidence as the product. Every value is a **provenance record** carrying its data kind (observed,
historical, modelled, forecast or AI interpretation), valid time, source, attribution and a stale flag. Missing data
is shown as unavailable and is never turned into zero. "Insufficient data" is a state of its own and does not mean
"low concern". A risk level is always shown with its rule, its confidence and the inputs that were missing.

## Features

| Area | What you can do | Status |
| --- | --- | --- |
| Dashboard (`/`) | Coverage of all Nepal (7 provinces, 77 districts), hazard assessments with level, confidence, missing inputs and expiry, observations and forecasts with kind and time. A dismissible intro explains what Sachet is for first-time visitors | Working on seeded and stored data |
| Hazard map (`/map`) | Districts with stored assessments. Check a place, or a route with a buffer | Working. The basemap needs OpenFreeMap and falls back to a plain background without it |
| Field safety (`/field`) | Assessment for the device's position, with safety actions from a cited library | Working |
| Incidents (`/incidents`) | Timeline of verified, historical and demo incidents, each labelled with origin and verification status | Working. Unverified real reports are counted and hidden from public views |
| Report a hazard (`/report`) | Submit a report. It stays unverified until a verifier checks it | Working. Reports never create alerts on their own |
| Alert centre (`/alerts`) | Draft, pending approval, approved, active, expired, cleared, rejected and cancelled states, with tiers `advisory`, `watch` and `warning`, geofenced targets and an audit trail | Governance built. Delivery is **simulated** |
| Operations (`/ops`) | Ingestion runs, source state, append-only audit events | Working |
| Climate command center (`/climate`) | Indicator families with latest value, kind, period, trend, coverage and source | Working for keyless sources |
| Geographic comparison (`/overview`) | Country ranking, cross-country scatter with Pearson r and caveats | Working |
| Geographic intelligence (`/geographic`) | MapLibre map with 23 layers, time controls, regional investigation, hotspot screening | Working. Keyed layers show as unavailable |
| Historical analytics (`/analytics`) | Resolutions, trend with autocorrelation-adjusted significance, seasonal decomposition, correlations | Working |
| Climate insights (`/insights`) | Four versioned statistical rules, each with its limits and a record of rules that could not run | Working |
| AI assistant (`/assistant`) and Saathi | Streamed answers from read-only data tools, with source citations and an evidence check | Needs `GEMINI_API_KEY`. Without it, Saathi's built-in guide still helps with the app |
| Methodology (`/methodology`) | Data-handling rules, the five data kinds, every source with its licence and terms | Working |

## Saathi, the helper robot

Saathi is the small companion in the corner of every page. It is a companion, not the brand: the Sachet logo is
unchanged and Saathi never replaces it.

- **Greets you once.** A short welcome on your first visit, with "Show me around" and "Not now". It is not shown
  again after that.
- **Knows which page you are on.** The panel opens with how to use the current page and a few suggested questions.
  The page is also sent to the AI as context.
- **Works without AI.** If Gemini is not configured, overloaded or offline, Saathi answers common questions from a
  built-in guide. Those answers are labelled "Built-in guide, not AI" and link to the right pages.
- **Explains failures in plain language.** A failed request tells you why (not configured, overloaded, rate limited,
  timed out) and offers Retry or "Ask the built-in guide".
- **Stays out of the way.** Minimise, hide it entirely, and bring it back from a small tab. The choice is
  remembered in your browser.
- **Does not pretend.** It cannot take actions in the app. It answers, points and explains. Questions that need live
  data are declined by the built-in guide instead of guessed.
- **Is private by design.** The key stays on the server. No personal data is sent to the AI.

![Saathi's panel open on the hazard map](docs/screenshots/saathi-panel-map.jpg)

## Gemini integration

The assistant uses Google's `@google/genai` SDK (Interactions API) from server routes only. The browser never talks
to Google.

- **Read-only tools.** The model can look up places, current conditions, forecasts, history, and Sachet's own
  assessments through tools that only read. Tool output is treated as data, never as instructions.
- **Evidence check.** Answers carry citations to the records they used.
- **Resilient by default.** If the primary model is overloaded or stalls, Sachet switches to a fallback model, and
  skips a strained model for two minutes. Defaults live in `app/src/config/ai.ts`.
- **Honest failure.** If every route fails, the user sees a plain reason, not a blank box.

What was wrong before: the key was valid, but the default model (`gemini-3.8-flash`) was often overloaded
("high demand", HTTP 503) or slow, and there was no default fallback, so requests failed or hung. The fix and its
tests are in `app/test/assistant-fallback.test.ts` and in [docs/decisions.md](docs/decisions.md) row 051. Provider
overload is outside Sachet's control. Quota and availability depend on your Google AI plan.

## Themes

Four themes, switched from the palette button in the header. The choice is saved in your browser, applies before
the first paint (no flash), follows your operating system's light or dark setting the first time, and applies to
every page, chart and map basemap.

The interface was redesigned in December 2026 (presentation only, no change to data or logic):

- **Navigation rail.** A dark rail in every theme with the official on-dark logo and a faint contour motif. The
  button at its foot collapses it to icons, and the browser remembers the choice.
- **Glass where things float.** The header, menus, notices, map overlays and Saathi's panel are frosted glass.
  Cards stay solid so text stays sharp. Glass turns solid when the browser cannot blur or the person asks for less
  transparency.
- **Type, space and depth.** 16 px body text, an 8-point spacing grid, three corner radii and three shadow levels.
- **Motion with a purpose.** Pages fade in, new chat messages slide in, buttons press and menus open. All of it is
  off when the device asks for reduced motion.

The tokens and rules are in [app/docs/design-system.md](app/docs/design-system.md), and the live style guide is the
Design system page (`/design-system`).

| Theme | Scheme | Character |
| --- | --- | --- |
| Premium Light | light | White cards on a soft neutral canvas, a deep Fjord rail and Fjord-blue accent. The default |
| Premium Dark | dark | Charcoal and graphite layers (never pure black) with a soft glacier accent |
| Midnight | dark | Deep navy with a restrained cyan accent, lower glare |
| Nature | light | Sage canvas, cream cards and a forest rail |

Every theme is checked by an automated WCAG contrast test (`app/test/themes.test.ts`). Colour is never the only
carrier of meaning: levels also carry text and icons.

| Premium Dark | Midnight | Nature |
| --- | --- | --- |
| ![Premium Dark](docs/screenshots/dashboard-dark.jpg) | ![Midnight](docs/screenshots/dashboard-midnight.jpg) | ![Nature](docs/screenshots/dashboard-pahad.jpg) |

## Tech stack

- **Framework:** Next.js 16 (App Router), React 19, TypeScript in strict mode
- **UI:** Tailwind CSS 4, design tokens in `app/src/app/globals.css`, Recharts, lucide-react
- **Maps:** MapLibre GL JS with OpenFreeMap tiles through a server tile proxy
- **Data:** Zod validation, Drizzle ORM, PGlite locally and Postgres (`DATABASE_URL`) in production
- **AI:** `@google/genai` (Gemini), behind an `AIProvider` interface
- **Tests:** Vitest, recorded provider responses only (no live calls)

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[Next.js pages<br/>Sachet and climate]
    SAATHI[Saathi helper<br/>built-in guide]
    MAP[MapLibre GL JS]
  end
  subgraph Server["Next.js server (app/src)"]
    API["Route handlers<br/>/api/sachet/* and /api/*"]
    AUTHZ["authorize()<br/>7 roles, server-side only"]
    SVC["Services<br/>assess, risk rules, freshness,<br/>insights, statistics"]
    ADP["Adapters<br/>one per provider,<br/>timeouts, retries, breaker"]
    AI["AI provider<br/>Gemini, read-only tools,<br/>fallback model"]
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
  SAATHI --> AI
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

The browser never calls a data or AI provider directly. Keys live in server environment variables only. More in
[docs/architecture.md](docs/architecture.md) and [docs/sachet/](docs/sachet/).

## Screenshots

Taken from a local build of this repository. They show the app as it is, including its demo data.

| Dashboard | Hazard map |
| --- | --- |
| ![Dashboard, Premium Light](docs/screenshots/dashboard-light.jpg) | ![Hazard map of Nepal](docs/screenshots/map-light.jpg) |

| AI assistant, Premium Dark | Hazard map, Midnight |
| --- | --- |
| ![AI assistant page](docs/screenshots/assistant-dark.jpg) | ![Hazard map in the Midnight theme](docs/screenshots/map-midnight.jpg) |

| Design system, Nature | Theme menu |
| --- | --- |
| ![Design system page](docs/screenshots/design-system-nature.jpg) | ![Theme menu](docs/screenshots/theme-menu-dark.jpg) |

| Phone, 390 px wide | Saathi on the map |
| --- | --- |
| ![Dashboard on a phone](docs/screenshots/dashboard-mobile.jpg) | ![Saathi's panel open on the hazard map](docs/screenshots/saathi-panel-map.jpg) |

Some captures come from the development server, so a small Next.js development badge can show in a corner.

## Install

You need **Node.js 22.18 or later** and npm.

```bash
git clone https://github.com/larphackathon/LARP.git
cd LARP/app
npm install
```

## Local development

```bash
npm run dev              # http://localhost:3000
```

No environment variables are required. The climate pages and the map need no keys, and the Sachet database starts
on its own: with no `DATABASE_URL`, the app uses an embedded PGlite database in `app/.data/` and applies the
migrations and seed on first use. Without a Gemini key the assistant shows setup steps and Saathi uses its built-in
guide.

Other commands, all run in `app/`:

```bash
npm run lint
npm run typecheck
npm test                 # Vitest, recorded provider responses only
npm run build            # production build
npm start                # serve the production build
npm run db:migrate && npm run db:seed    # optional, for an explicit database
npm run ingest           # refresh Sachet evidence on a running server
```

## Environment variables

Copy `app/.env.example` to `app/.env.local` and fill in only what you need. **Never commit real values.**

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Turns on the AI assistant (server only) |
| `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL` | Model overrides. The fallback defaults to a second model and `off` disables it |
| `GEMINI_LIVE_MODEL`, `AI_VOICE` | Voice session model and voice. Voice is optional |
| `DATABASE_URL` | Use Postgres (for example Supabase) instead of PGlite |
| `SESSION_SECRET`, `DEMO_ACCESS_CODE` | Sachet demo sign-in and privileged demo roles |
| `INGEST_SECRET` | Protects `POST /api/sachet/ingest` |
| `OPENAQ_API_KEY`, `NASA_FIRMS_MAP_KEY` | Enable those sources when set |
| `DISABLED_SOURCES` | Switch sources off, for example `nasa-power,owid` |

## Gemini setup

1. Create a key in [Google AI Studio](https://aistudio.google.com/apikey).
2. Put it in `app/.env.local` as `GEMINI_API_KEY=...`. Never use a `NEXT_PUBLIC_` name for it.
3. Restart `npm run dev`. Open `/assistant`, or the Saathi button, and ask a question.
4. Defaults are in `app/src/config/ai.ts`. Override with `GEMINI_MODEL` and `GEMINI_FALLBACK_MODEL` if a model is
   unavailable to your account.

The free tier has rate limits, and a model can be briefly overloaded. Sachet retries, switches to its fallback
model and then explains the failure. A paid key is your decision and has a cost.

## Deploy on Vercel

1. Import the repository in Vercel and set the **Root Directory** to `app`.
2. Framework preset: Next.js. The build command is `npm run build` and needs no other setting.
3. Add environment variables under **Settings → Environment Variables** for the environments you want to use.
   `GEMINI_API_KEY` is only available to the environments you tick, so tick **Preview** too if previews should
   have the assistant.
4. For a persistent database, set `DATABASE_URL`, then run `npm run db:migrate` and `npm run db:seed` against it.
   Without it, a serverless deployment runs on an in-memory database that resets between cold starts.
5. Pushing to `main` deploys production. Other branches get preview deployments.

## Directory structure

```
app/                     The Next.js application
  src/app/               Pages and /api routes
  src/ai/                Assistant: orchestrator, Gemini provider, tools, built-in guide, chat hook
  src/adapters/          One adapter per data provider
  src/components/        Shared UI, charts, map, shell, Saathi (assistant/)
  src/config/            Themes, map layers, AI and navigation config
  src/core/              Provenance, indicators, sources, data kinds
  src/services/          Statistics, comparison, freshness, insights
  src/server/            Database schema, migrations, seed, Sachet services
  public/brand/          Official Sachet brand assets (unmodified)
  test/                  Vitest suites and recorded fixtures
docs/                    Architecture, data sources, assistant, decisions, Sachet docs
topics/                  Topic configuration
docs/screenshots/        Real screenshots used in this README
```

## Usage and demo path

About five minutes:

1. **Dashboard (`/`).** Read the intro and the DEMO notice. "Insufficient data" is not "low concern". Each value
   shows its kind, time and retrieval time.
2. **Hazard map (`/map`).** Select Chitwan District, the worked example.
3. **Incidents (`/incidents`).** Compare a verified demo incident with an unverified one. The unverified one is
   labelled and is never used for an alert.
4. **Alert centre (`/alerts`).** Follow a draft alert through its states. Every alert carries the DEMO marking and
   the words "simulated delivery".
5. **Saathi.** Open the helper on any page and ask "How do I check a place?".
6. **Themes.** Switch themes from the header. The map and logo follow the light or dark scheme. Collapse the
   menu to icons with the button at the foot of the rail.
7. **Honest gaps.** Open `/api/health?probe=1` or the source list. Sources without a key or a response show as not
   connected or unavailable. That is the intended behaviour.

## Security

- Secrets live in server environment variables only. The browser never calls data or AI providers directly.
- Inputs and environment variables are validated with Zod. Keys and tokens are stripped from stored URLs and logs.
- The assistant's tools are read-only, and their output is treated as data, not instructions.
- No personal data is sent to free-tier AI endpoints. Voice sends microphone audio to Google Gemini only while a
  session is on.
- Roles are enforced on the server. The Sachet demo sign-in is a demo and **not** a production security boundary.
- The developer's own review is in [docs/sachet/SECURITY_REVIEW.md](docs/sachet/SECURITY_REVIEW.md). It says it is
  not a formal audit. There has been no independent audit.

## Data sources

"Live" means a keyless adapter makes real requests to the provider.

| Source | Used for | Kind | Status |
| --- | --- | --- | --- |
| Open-Meteo forecast | Rain and conditions forecast | Forecast, modelled | Live, keyless |
| Open-Meteo air quality (CAMS) | PM2.5 model values | Modelled | Live, keyless. Labelled modelled, not observed |
| Open-Meteo flood (GloFAS) | River discharge forecast and 1991 to 2020 record | Forecast, historical | Live, keyless |
| Open-Meteo archive, geocoding | Historical weather, place search | Historical | Live, keyless |
| NASA POWER | Reanalysis daily values | Modelled | Live, keyless |
| NASA GISTEMP, NOAA GML CO₂, Our World in Data | Global temperature, CO₂, energy and emissions | Historical | Live, keyless |
| NASA GIBS, Hansen forest loss, JRC surface water | Map tiles | Varies per layer | Live, keyless |
| OpenAQ, NASA FIRMS | Station air quality, fire detections | Observed | Needs a key. Placeholder until set |
| Nepal wildlife compilation (2000 to 2026) | District-level conflict context, shown as unverified records | Historical, compiled | Loaded from a compiled document. No coordinates or dates; licence not stated |
| DHM, BIPAD | Official warnings and river data | n/a | Not connected. No public access found or licence verified |
| Gemini (Google AI) | Assistant answers | AI interpretation | Needs `GEMINI_API_KEY` |

Results depend on where the server runs. Check `/api/health?probe=1` on your own machine before a demo.

## Limitations

- **Sachet is a prototype.** Risk levels are estimates from versioned, cited rules. They are not official
  warnings. "Low" does not mean safe, and "Insufficient data" does not mean low.
- **No real alerts are sent.** The only delivery path is a demo adapter, and `DEMO_MODE` cannot be turned off.
- **Demo data is fictional.** Users, community reports, alerts and several values are labelled DEMO. The wildlife
  records are unverified district-level summaries of a compiled document, not dated incidents.
- **Few live hazard sources are connected.** Only Open-Meteo feeds Sachet's live rain, air-quality and flood values.
  DHM, BIPAD and fire and station data need access or keys that are not in this build.
- **No local-level boundaries.** Only the 7 provinces and 77 districts are loaded.
- **Open-Meteo free tier** is for non-commercial use with published limits per IP. Adapters cache and fall back to
  the last good value.
- **Known issue, development server only.** In `npm run dev`, the Command center (`/climate`) can stop with a
  "Maximum update depth exceeded" error from Recharts. It also happens on the original `main`, and a production
  build (`npm run build && npm start`) loads the page normally. It has not been fixed yet.
- **The AI can be unavailable or slow.** Gemini models can be overloaded and free tiers have quotas. Saathi falls
  back to its built-in guide, which cannot answer live-data questions.
- **No universal accuracy claim.** Accuracy is reported per task against a named validation dataset, and only where
  one exists.
- **Air quality is modelled,** from CAMS through Open-Meteo, not observed.
- **Not yet in place:** Nepali-language UI, offline mode, road-network routing, real delivery, machine-learning
  models and an independent security audit.

## Roadmap

Directions, not promises. The longer list is in [docs/roadmap.md](docs/roadmap.md).

- Connect official sources (DHM, BIPAD) if access and licences allow.
- Station air-quality (OpenAQ) and fire detections (NASA FIRMS) once keys are in place.
- Nepali-language interface, reviewed by a Nepali speaker.
- Local-level boundaries from a licensed file.
- Real notification delivery behind the existing approval workflow.
- Postgres/PostGIS in production and an independent security review.

## Team

**Team 29**

1. Karshang Tamang (Leader)
2. Trishant Paneru (Researcher)
3. Ritesh Shrestha (Coder)
4. Hensila KC (Presenter)

Post-hackathon development used Claude Code.

## Credits and licences

- Open-Meteo data, CC BY 4.0. NASA POWER, NASA GISTEMP, NASA GIBS (NASA Earth Science data). NOAA Global Monitoring
  Laboratory CO₂. Our World in Data. Hansen et al. (Global Forest Change). JRC Global Surface Water. Copernicus CAMS
  through Open-Meteo. GloFAS through Open-Meteo.
- Nepal districts from `nepal-geojson` (MIT, simplified).
- Map: MapLibre GL JS; OpenFreeMap tiles; Natural Earth country boundaries (public domain).
- Built with Next.js, React, Tailwind CSS, Recharts, Zod, Drizzle ORM, PGlite and Vitest.
- The Sachet name and logo are the team's brand assets in `app/public/brand/`.

**Licence:** this repository has no licence file yet. Until the team chooses one, all rights are reserved by the
authors. Each displayed data value carries its source's attribution, and `/methodology` lists the licence links.

More documents: [STATE.md](STATE.md), [CLAUDE.md](CLAUDE.md), [docs/](docs/), [app/README.md](app/README.md).
