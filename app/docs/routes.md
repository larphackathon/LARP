# Routes

All routes are registered in `src/config/navigation.ts`. The sidebar, mobile drawer, global search and page
headings read that file, so a new module needs one entry there and one `src/app/<route>/page.tsx`.

| Route | Page | Group | Full functionality in | What works now |
| --- | --- | --- | --- | --- |
| `/` | Command center | Monitor | Phase 4 | Shared filters (countries, category, provider, availability); four family sections (atmospheric, climate change, environmental, energy) each with a metric table (latest value, kind, period, comparison, tested trend, sparkline, coverage, source, retrieval, expandable methods); GISTEMP annual anomaly, Mauna Loa CO₂ with moving average and trend, country emissions and energy lines; reanalysis trend for the place |
| `/overview` | Geographic comparison | Monitor | Phase 4 | Country ranking within one shared year; side-by-side table of every country indicator; trend lines since 1990; cross-country scatter with Pearson r and caveats; two places side by side; indicator coverage table |
| `/geographic` | Geographic intelligence | Monitor | Phase 3 | MapLibre map with 23 registered layers in five groups (sample-grid weather and PM2.5, NASA GIBS satellite products, OWID country choropleths, Hansen forest loss, JRC surface water; keyed layers shown as unavailable); legend, opacity and time controls with play and compare; search by country, place, coordinates or location; click for a regional investigation (conditions, country statistics, grid summary, nearby hotspots); hotspot screening with rule details; deep links `?layer=&lat=&lon=&country=&date=` (see `docs/geospatial.md`) |
| `/explorer` | Data explorer | Analyse | Phase 2 | Search (kept in `?q=`), category, kind and source filters over the indicator catalogue; detail dialog |
| `/analytics` | Historical analytics | Analyse | Phase 4 | Dataset, resolution (daily, monthly, seasonal, annual), period, moving-average window and baseline controls; zoomable chart with trend; statistics, period-over-period comparisons, seasonal cycle and decomposition, year-by-month heatmap, distribution, country correlation (levels and first differences); Source and methodology panel with the records |
| `/assistant` | AI assistant | Interpret | Phase 4 | Gemini assistant (needs `GEMINI_API_KEY`): streamed answers, 12 read-only data tools with live activity, sources from tool results, evidence check, conversations (new, open, delete, clear), regenerate, stop, copy, suggested questions, context from charts, map regions, hotspots and insights (see `docs/assistant.md`). Without a key it shows setup steps and gives no answers |
| `/insights` | Climate insights | Interpret | Phase 4 | Statistical detections from four versioned rules, each with what, where, when, measurement, comparison, source, why and limits; every rule's outcome including rules that could not run |
| `/methodology` | Methodology and sources | Reference | Phase 1 | Data-handling rules, the six kind labels, every source with access, limits, licence and terms link (`#source-<id>` anchors) |
| `/design-system` | Design system | Reference | Phase 1 | Tokens, type scale and every shared component with live states |
| any other path | 404 | none | n/a | Lists every registered page |

Shared state: the selected place, time range and filters (`cip.filters.v1` in sessionStorage) live in `WorkspaceProvider`
(`src/components/workspace/workspace-context.tsx`) and are kept while you move between pages in one visit.

## API routes (Prompts 03 and 04)

| Route | What |
| --- | --- |
| `/api/observations` | One indicator: current, forecast or series, by point or country, optional aggregation |
| `/api/conditions` | Current conditions for the dashboard |
| `/api/geocode` | Place search |
| `/api/sources` | Source registry with runtime health |
| `/api/health` | Runtime status; `?probe=1` sends one small real request per source |
| `/api/indicators` | Indicator catalogue |
| `/api/analysis` | One indicator with analysis and an AI-ready summary |
| `/api/overview` | Command center data by family |
| `/api/compare` | Country ranking for one OWID indicator |
| `/api/cross-section` | Two OWID indicators across countries, with Pearson r |
| `/api/entities` | Country list |
| `/api/insights` | Insight rules and their outcomes |

Details: `../../docs/data-engine.md`.
