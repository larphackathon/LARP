# Implementation report: Prompt 04 (global climate intelligence command center)

Date: 13 Dec 2026. Branch `claude/project-thread-wv5c2r`, built on the Prompt 03 data engine (branch
`claude/project-thread-625l2y`). The Prompt 02 and 03 reports are in the Git history of this file.

## Summary

Four pages now analyse the nine keyless sources from Prompt 03, without new providers and without new packages:

| Page | What it does |
| --- | --- |
| `/` Command center | Four sections (atmospheric, climate change, environmental, energy and sustainability). Each has a metric table and the charts that answer its main question |
| `/analytics` Historical analytics | One dataset at a time with resolution, period, moving average and baseline controls, statistics, seasonal analysis, heatmap, distribution and correlation |
| `/overview` Geographic comparison | Country ranking, side-by-side indicators, trends, cross-country scatter and two places side by side |
| `/insights` Climate insights | Statistical detections from four versioned rules, and every rule's outcome |

All four pages share one filter bar (countries, category, indicator, provider, availability, resolution, period).
Its settings persist for the session.

## What uses live data, and what does not

**Every value on every page comes from a real provider response through our `/api` routes.** No value is
simulated, interpolated or invented. If a source does not answer, the page shows "unavailable" and the reason.

There is one important limit. This container's network blocks every provider host, so **the server has still
not made a live request itself**. Two checks were run in a headless browser against `next start`:

1. **Replayed data.** Real responses were recorded from the providers on 13 Dec 2026 via a browser and replayed
   into the built app (a check only; the app has no demo mode). Every page rendered at 360, 820 and 1440 px
   with no console errors and no horizontal overflow.
2. **Providers down.** Every page showed unavailable states with the provider's error, and no console errors.
   The insights page says "No rule could run" instead of "Nothing unusual".

Run `/api/health?probe=1` on the first deploy or local run before a demo.

| Section | Live source (when deployed) | Kind shown |
| --- | --- | --- |
| Atmospheric table, place trend, two-place comparison | Open-Meteo Forecast, Historical Weather, Air Quality (CAMS); NASA POWER | Modelled, forecast |
| Global temperature (monthly, annual) | NASA GISTEMP v4 | Historical |
| CO₂ concentration | NOAA GML Mauna Loa | Observed |
| Emissions, renewables, carbon intensity by country | Our World in Data (Global Carbon Budget, Ember) | Historical |
| River discharge | Open-Meteo Flood (GloFAS) | Modelled, forecast |
| Fires, forest loss, land cover, surface water, drought, water storage, biodiversity, primary energy, local anomaly, extreme heat days | None: keyed or batch sources, or no reviewed method | "Unavailable", with the reason |

The pending sources (OpenAQ, NASA FIRMS, NOAA NCEI, Global Forest Watch, Ember direct, Copernicus,
Earth Engine, GRACE-FO) are unchanged from Prompt 03. They are listed with what each needs. They make no request
and never show a value.

## Deliverables by section of the brief

1. **Overview by category.** `src/app/command-center.tsx` and `GET /api/overview`. Each indicator states its
   availability (near-real-time model, periodic, historical record, forecast, reanalysis) and its kind badge.
2. **Metric system.** `src/modules/indicator-table.tsx`. Each row shows:
   - name, latest value, unit, kind and period;
   - the previous-period comparison, and the year-over-year comparison where it applies;
   - the tested trend and a sparkline;
   - coverage, provider, dataset, retrieval time and a Stale badge;
   - an expandable row with methods and limitations.
   Direction uses ▲▼ glyphs in ink. There is no red/green good/bad colouring. A comparison is made only between
   contiguous periods of the same source, kind and unit.
3. **Historical analytics engine.**
   - `src/services/analysis.ts` covers daily, monthly, seasonal and annual views, custom ranges, previous
     period, year over year, the same month across years, and a disclosed baseline.
   - The baseline is never applied to GISTEMP, which is already an anomaly against 1951–1980.
   - `compatibility()` refuses to overlay series that do not match and says why.
4. **Visualization library.** `src/components/charts/`: line or area with zoom, columns (single and diverging),
   year-by-month heatmap, seasonal cycle, histogram, scatter and sparkline.
   - Every chart has a title, axis units, tooltips, a legend, a source line, loading, empty and error states, a
     screen-reader summary and a CSV download.
   - The palette was checked with the dataviz validator in light and dark mode. One light-mode colour has low
     contrast, so tables and direct labels carry the values.
5. **Geographic comparison.** `src/app/overview/comparison-workspace.tsx` with `/api/compare`,
   `/api/cross-section` and `/api/entities`.
   - Countries are ranked only within the most common latest year.
   - National totals are labelled as not normalised.
   - Two places are compared row by row. A difference is printed only when source, kind and unit match.
6. **Statistics.** `src/services/stats.ts` holds pure functions; `src/services/methods.ts` documents 15 methods
   (what, input, assumptions, missing data, limits, reference).
   - **Trend:** linear OLS with a lag-1 autocorrelation-adjusted effective n (Santer et al. 2000) and a two-sided
     t-test. It needs 10 points, and 10 years for sub-annual data.
   - **Correlation:** Pearson with a t-test. It needs 8 pairs, and first differences are offered.
   - **Outliers:** robust z (MAD, 3.5).
   - **Seasonal decomposition:** classical, with a 2×12 moving average; it needs 36 gap-free months.
   - **Climatology:** monthly, with 80% coverage.
   - **Histogram:** Freedman–Diaconis bins.
   - **Summary statistics.**
   "Significant" appears only next to the named test and the 5% level.
7. **Insights engine.** `src/services/insights.ts`, `GET /api/insights` and `/insights`.
   - **The four rules:**
     - record rank for the month;
     - record rank for the year;
     - year-over-year change outside the previous 10 years' range;
     - the last 30 days against the same window in the previous 10 years.
   - **What each insight states:** what, where, when, measurement, comparison, source, why it fired, limitations
     and the record ids behind it.
   - **IDs:** a hash of the rule, its version and the inputs, so the same data gives the same insights.
   - **Results on the recorded data:**
     - November 2026 (1.72 °C) is the highest November since 1880.
     - 2025 is the 2nd highest year.
     - The October 2026 CO₂ rise of 1.82 ppm is below every rise of the previous 10 years.
8. **Unified filtering.** `src/components/workspace/filter-bar.tsx`.
   - The country search uses `/api/entities` and falls back to typed ISO codes.
   - It has reset, a "Showing …" summary, and empty and loading states.
   - A country keeps its colour while it stays selected.
9. **Transparency.** `src/components/ui/evidence-panel.tsx` is an expandable Source and methodology panel. It
   shows the provider, dataset and upstream links, observation period, retrieval time, unit (UCUM), kind,
   resolution, update cycle, processing steps, quality counts, limitations and the methods used. It also lists the
   underlying observations (latest 300) and offers them as CSV.
10. **AI-ready summaries.** `src/services/summary.ts`.
    - `/api/analysis` returns a summary validated with Zod (schema 1.0), alongside the analysis. It carries
      indicator, scope, current observation, comparisons, trend, anomalies, provenance, freshness, limitations and
      template findings in neutral wording.
    - No assistant was built and none is simulated.
11. **Design.** The existing tokens and components are kept, with categorical and diverging chart tokens added
    to `globals.css`. The old dashboard modules that were replaced (`live-conditions`, `global-context`, the old
    `/overview` charts and the analytics workbench) were removed.
12. **Performance and caching.**
    - Provider responses use the existing TTL cache.
    - The OWID tables are parsed once per cache entry.
    - `useApi` shares identical responses between panels for 60 s, so panels that need the same data make one request.
    - Point series are capped at 3 × 366 days, and longer ranges are aggregated monthly.
    - The per-IP route limit is now 60 a minute. The previous limit of 20 a burst was hit by a single page load
      in the browser check.
13. **Testing.** All tests use recorded responses; none calls a live API.
    - 121 Vitest tests pass:
      - `stats` (21);
      - `intelligence` (25, on real GISTEMP, NOAA and OWID files);
      - `routes` (8: input validation, ranking, overview status, insight outcomes);
      - the Prompt 03 suites.
    - `npm run lint`, `npm run typecheck` and `npm run build` are clean.
14. **This report**, plus updates to `docs/data-engine.md`, `app/docs/routes.md`, `docs/decisions.md` (017 to
    019) and `CLAUDE.md`.

## Scientific limits

- National emissions and electricity figures are estimates from energy statistics, not measurements. They are
  published once a year, so the latest value is usually last year's.
- Mauna Loa is one remote station. It shows the background trend, not local air.
- GISTEMP anomalies are relative to 1951–1980, not pre-industrial levels. Recent months can be revised.
- The atmospheric values are model and reanalysis estimates for a grid cell, not station readings.
- Trends are linear over the selected span. They depend on that span, are not forecasts, and the lag-1
  adjustment does not capture long memory.
- Correlation across countries describes countries, not change within one. It is never presented as a cause.
- Rankings cover only the selected countries with a value in the same year.
- Insight rules are detections, not explanations. Ten years is a short reference, so one unusual year can come
  from revisions or one-off events.
- Aggregation needs complete months for annual and seasonal values from monthly data, and 80% of days from daily
  data. Otherwise the period is left empty.

## Issues requiring attention

- **First live run.** Run `/api/health?probe=1` before any demo.
- **The 30-day place rule makes 11 archive requests.** They run one after another to stay inside Open-Meteo's
  budget, so `/insights` with a place can take several seconds on a cold cache.
- **Annual emissions totals.** No recording was taken for this file, so the replay check showed them as
  unavailable. They have not been seen rendering.
- **Next.js security release.** It was scheduled for 15 Dec 2026. Update from 16.5.1 when it ships.
- **Not built yet.** Maps (Prompt 05), the Gemini assistant, the 1991–2020 local baseline (it needs a reviewed
  climatology method) and the keyed sources.
- **Unused file.** `sample-trend-panel.tsx` (from Prompt 02) is unused. It was left for the design-system owner
  to remove or keep.
