# Routes

All routes are registered in `src/config/navigation.ts`. The sidebar, mobile drawer, global search and page
headings read that file, so a new module needs one entry there and one `src/app/<route>/page.tsx`.

| Route | Page | Group | Full functionality in | What works now |
| --- | --- | --- | --- | --- |
| `/` | Dashboard | Monitor | Phase 3 | Place and time-range context, evidence ledger, indicator cards in the unavailable state, sample chart grammar (labelled), source status, empty states for observations, developments and AI |
| `/overview` | Global overview | Monitor | Phase 3 | Indicator and period controls feeding an empty comparison chart; indicator coverage table from the catalogues |
| `/geographic` | Geographic intelligence | Monitor | Phase 3 | Validated coordinate entry that sets the shared place; map placeholder; planned layers with kinds and sources |
| `/explorer` | Data explorer | Analyse | Phase 2 | Search (kept in `?q=`), category, kind and source filters over the indicator catalogue; detail dialog |
| `/analytics` | Climate analytics | Analyse | Phase 3 | Indicator, comparison and period controls feeding an empty chart; sample chart grammar; analysis rules |
| `/assistant` | AI assistant | Interpret | Phase 4 | Disabled composer with the reason shown; how answers will be grounded |
| `/insights` | Solutions and insights | Interpret | Phase 7 | Empty state; module roadmap from the approved catalogue |
| `/methodology` | Methodology and sources | Reference | Phase 1 | Data-handling rules, the six kind labels, every source with access, limits, licence and terms link (`#source-<id>` anchors) |
| `/design-system` | Design system | Reference | Phase 1 | Tokens, type scale and every shared component with live states |
| any other path | 404 | none | n/a | Lists every registered page |

Shared state: the selected place and time range live in `WorkspaceProvider`
(`src/components/workspace/workspace-context.tsx`) and are kept while you move between pages in one visit.
