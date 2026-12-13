# Development roadmap

Each later development prompt maps to one phase, and a phase starts only when the previous gate is met. The data
core (Phase 2) comes before any dashboard, so every screen is built on provenance from the start.

| Phase | Scope | Gate to move on |
| --- | --- | --- |
| 0. Foundation docs (done 13 Dec 2026) | Proposal, CLAUDE.md, architecture, requirements, data sources, AI, roadmap, decisions | Architecture approved |
| 1. Scaffold and design system | Next.js app, design tokens, app shell, navigation, topic schema and loader, feature flags, env validation, lint, CI | It deploys, and a test topic switches theme and modules |
| 2. Data core (built 13 Dec 2026, Prompt 03, except OpenAQ: no key) | Provenance schema, indicator catalogue, adapter registry, cache, limiter, circuit breaker; adapters for Open-Meteo, NASA POWER and OpenAQ; `/api/health` | Every value shows its kind and source; outage and rate-limit tests pass |
| 3. Dashboard and map | Indicator cards, time series, comparisons, MapLibre layers, location search; FIRMS and NOAA NCEI adapters | Works for two regions; accessibility check passes |
| 4. AI assistant | Gemini adapter, orchestrator, read-only tools, citations, answer checks, streaming UI; Claude adapter next | The evaluation question set passes citation checks |
| 5. Predictive modules | Only tasks that have a validation dataset; results published per task | A written evaluation exists for each task |
| 6. Community reports | Postgres + PostGIS, sign-in if needed, moderation, location fuzzing | Moderation flow tested end to end |
| 7. Insights and heavy sources | Copernicus and Earth Engine batch jobs, precomputed layers, insight summaries | Jobs run within free quotas |
| 8. Event readiness | Configs for every subtopic, 20-minute activation drills, hardening, final deploy | Each drill finishes in under 20 minutes |

Phases 6 and 7 can swap if the event's subtopic needs satellite layers more than community reports. Phase 8 can
start as soon as the subtopic list arrives, in parallel with Phase 5 onward.

## Open questions carried forward

- Region: Nepal first (the current default) or global from day one?
- Confirm non-commercial status. Open-Meteo's free tier and Earth Engine's free tiers depend on it.
- Hosting accounts and key ownership (Vercel, provider keys).
- Interface languages: English only, or Nepali too?
- Is user sign-in needed, or only for moderators?
- When will the 7 to 8 subtopics arrive, and how long is the event?
- Where does the code live: a new GitHub repository, or a folder on the developer's laptop?
