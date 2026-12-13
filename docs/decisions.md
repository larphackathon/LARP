# Architecture decision log

Add new decisions at the top. Each entry records the decision, why it was made, and what was rejected.

| # | Date | Decision | Why | Rejected |
| --- | --- | --- | --- | --- |
| 022 | 2026-12-13 | Hotspots are screening flags from published thresholds (IMD heat 40 °C, IMD heavy rain 64.5 mm/day, WHO 2021 PM2.5 interim target 3) on the sample grid; rules that need keyed sources are listed as not run | Transparent, citable thresholds; no invented risk scores | Composite risk indices; anomaly flags without a baseline dataset |
| 021 | 2026-12-13 | Raster tiles go through `/api/tiles` with a registry allowlist, per-source breaker and token bucket; the global overview uses a 216-point Open-Meteo sample grid | Keeps the browser off providers, as `CLAUDE.md` requires; two batched requests instead of thousands | Direct browser tile URLs; a dense live grid on page load |
| 020 | 2026-12-13 | MapLibre GL JS 6 confirmed for the map (OpenFreeMap basemap, Natural Earth fallback); worker served from `public/vendor` | WebGL vector, raster and GeoJSON layers without plugins; keyless; matches 003 | Leaflet (smaller, but DOM/canvas rendering and plugins for vector styles); deck.gl (larger) |
| 019 | 2026-12-13 | Insights are statistical detections from fixed, versioned rules (rank in record, change outside recent range, 30-day window rank); no AI and no causal wording | Reproducible, auditable, and honest about what a number can show | Narrative or AI-written insights; thresholds tuned to produce more alerts |
| 018 | 2026-12-13 | "Significant" only with a named test: OLS trend with an autocorrelation-adjusted effective sample size (Santer et al. 2000); Pearson r with a t-test | Climate series are autocorrelated, so a plain OLS p-value overstates confidence | Plain OLS p-values; trend arrows without a test |
| 017 | 2026-12-13 | Monthly inputs need all months to make an annual or seasonal value; daily inputs keep the 80% rule | A year missing November and December of a seasonal variable (CO₂) is biased, not just noisier | One 80% rule for every resolution |
| 016 | 2026-12-13 | A source may substitute for another only through a reviewed `FALLBACKS` rule, and the record names what it replaced | Requirement to provide fallbacks without merging unlike measurements | Automatic fallback to any source that has the indicator |
| 015 | 2026-12-13 | Client data fetching uses a small `useApi` hook for now; TanStack Query is deferred | The package budget for this stage was three (Zod, Vitest used two); no cross-component cache is needed yet | Adding TanStack Query now |
| 014 | 2026-12-13 | Our World in Data via `csvType=full` only | The filtered export relabels old values with the newest year | Filtered export with per-country query |
| 013 | 2026-12-13 | Keyless sources first: Open-Meteo (5 endpoints), NASA POWER, GISTEMP, NOAA GML CO₂, OWID; keyed sources are labelled placeholders | No keys are configured; a placeholder never fakes a connection | Simulated responses for keyed sources |
| 012 | 2026-12-13 | Accuracy is reported per task, against a named validation dataset; no universal accuracy figure | Scientific credibility; a single number is meaningless across tasks | Advertising a platform-wide 60 to 70% accuracy |
| 011 | 2026-12-13 | Copernicus and Earth Engine run only as batch jobs | Async queues and monthly compute quotas cannot serve page loads | Live calls from page requests |
| 010 | 2026-12-13 | First live sources: Open-Meteo, NASA POWER, OpenAQ | No key or a free key, published limits, open licences, global coverage | Starting with Earth Engine or Copernicus |
| 009 | 2026-12-13 | AI behind our own `AIProvider` interface; Gemini by default, Claude second | Gemini is planned as a major feature; the interface allows switching and fallback | Calling one SDK directly from features; agent frameworks |
| 008 | 2026-12-13 | AI answers come only from read-only tool results and must cite record IDs | Evidence-based answers; defence against prompt injection | Free-form answers, web grounding by default |
| 007 | 2026-12-13 | No database until Phase 6 (then Postgres + PostGIS) | Avoid unnecessary infrastructure; reports need spatial queries | A database from day one; MongoDB |
| 006 | 2026-12-13 | Cache: in-process LRU, then KV when running on more than one instance | Simplest option that works | Redis from day one |
| 005 | 2026-12-13 | Every value is a `ProvenanceRecord` with one of 5 data kinds | Non-negotiable scientific reliability requirement | Plain numbers with a footnote |
| 004 | 2026-12-13 | Topics are config files validated by Zod, with shared indicator and module catalogues | Re-theme in about 20 minutes without changing the core | Per-topic code branches |
| 003 | 2026-12-13 | MapLibre GL JS + OpenFreeMap tiles; Recharts as the only chart library | Open source, keyless; one chart library avoids duplication | Mapbox or Google Maps; several chart libraries |
| 002 | 2026-12-13 | Next.js App Router + TypeScript on Vercel, npm, Node LTS | Server routes keep keys off the client in one deployable; works on Windows | Vite SPA + separate API; building inside Lovable |
| 001 | 2026-12-13 | Start from an empty project; the reference site is a design reference only | No repository or files existed; the reference source is not accessible | Cloning the reference site |
