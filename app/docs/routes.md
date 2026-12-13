# Routes

All routes are registered in `src/config/navigation.ts`. The sidebar, mobile drawer, global search and page
headings read that file, so a new module needs one entry there and one `src/app/<route>/page.tsx`.

| Route | Page | Group | Full functionality in | What works now |
| --- | --- | --- | --- | --- |
| `/` | Dashboard | Monitor | Phase 3 | Place search and range; evidence ledger counting real values; current conditions (Open-Meteo, CAMS air quality); reanalysis trend chart; global context (GISTEMP, Mauna Loa CO₂); runtime source status; empty states for observations (no key), developments (undecided) and AI |
| `/overview` | Global overview | Monitor | Phase 3 | GISTEMP annual anomaly and Mauna Loa CO₂ charts; country comparison from OWID (ISO3 codes); indicator coverage table |
| `/geographic` | Geographic intelligence | Monitor | Phase 3 | Place-name search and coordinate entry; map placeholder (library undecided); planned layers |
| `/explorer` | Data explorer | Analyse | Phase 2 | Search (kept in `?q=`), category, kind and source filters over the indicator catalogue; detail dialog |
| `/analytics` | Climate analytics | Analyse | Phase 3 | Indicator, comparison and period controls feeding an empty chart; sample chart grammar; analysis rules |
| `/assistant` | AI assistant | Interpret | Phase 4 | Disabled composer with the reason shown; how answers will be grounded |
| `/insights` | Solutions and insights | Interpret | Phase 7 | Empty state; module roadmap from the approved catalogue |
| `/methodology` | Methodology and sources | Reference | Phase 1 | Data-handling rules, the six kind labels, every source with access, limits, licence and terms link (`#source-<id>` anchors) |
| `/design-system` | Design system | Reference | Phase 1 | Tokens, type scale and every shared component with live states |
| any other path | 404 | none | n/a | Lists every registered page |

Shared state: the selected place and time range live in `WorkspaceProvider`
(`src/components/workspace/workspace-context.tsx`) and are kept while you move between pages in one visit.

## API routes (Prompt 03)

| Route | What |
| --- | --- |
| `/api/observations` | One indicator: current, forecast or series, by point or country, optional aggregation |
| `/api/conditions` | Current conditions for the dashboard |
| `/api/geocode` | Place search |
| `/api/sources` | Source registry with runtime health |
| `/api/health` | Runtime status; `?probe=1` sends one small real request per source |
| `/api/indicators` | Indicator catalogue |

Details: `../../docs/data-engine.md`.
