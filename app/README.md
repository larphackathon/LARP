# Climate Intelligence Platform: app

The Next.js application for the platform described in `../CLAUDE.md` and `../docs/`. It holds the application
shell and design system (Prompt 02), the climate data engine (Prompt 03), the command center and analytics
(Prompt 04), the map workspace (Prompt 05, `docs/geospatial.md`) and the Gemini assistant (Prompt 06,
`docs/assistant.md`). Every value is a validated provenance record served through our own routes.

## Run it

Needs Node.js 22 or later.

```bash
npm install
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
| `src/app/api/` | Route handlers: observations, conditions, geocode, sources, health, indicators |
| `test/` | Vitest suites and `fixtures/` (real responses recorded on 13 Dec 2026) |
| `src/components/shell/` | Sidebar, header, drawer, search, notices, theme |
| `src/components/ui/` | Reusable components; see `docs/design-system.md` and `/design-system` |
| `src/modules/` | Dashboard modules |
| `src/lib/sample-data.ts` | The only sample data, used by the analytics page's chart preview and the design system; always labelled "Sample data" |

## Data honesty

Values come only from provider responses. Each shows its kind, valid time, source attribution and freshness;
missing values are `null` and shown as unavailable. Air quality is the CAMS model (labelled Modelled) because
OpenAQ has no key. See `../docs/data-engine.md`.
