# Sachet data sources

Checked 13 Dec 2026 (Prompt 3). The platform-wide source registry is `app/src/core/sources.ts` and
[`docs/data-sources.md`](../data-sources.md); this file covers what Sachet uses and what it does not, and why.
Status words: **live** (fetched by an adapter in real requests), **cached** (last real values kept in
`evidence_records` and used when a refresh fails), **curated** (a reviewed file in the repo), **simulated**
(fictional DEMO records), **not integrated**.

## Used

| Source | Operator | Domain | Access | Coverage | Kind | Update | Auth | Licence and attribution | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Open-Meteo Forecast (`open-meteo`) | Open-Meteo.com | Daily rain forecast (precipitation_sum) | REST, [docs](https://open-meteo.com/en/docs) | Global incl. all of Nepal | forecast | Hourly model runs | None | CC BY 4.0, non-commercial free tier; "Weather data by Open-Meteo.com" | live + cached |
| Open-Meteo Air Quality (`open-meteo-air-quality`) | Open-Meteo.com with Copernicus CAMS | PM2.5, PM10, NO2, O3 | REST, [docs](https://open-meteo.com/en/docs/air-quality-api) | Global, ~45 km grid | modelled | 12 h | None | CC BY 4.0 + Copernicus licence; CAMS attribution | live + cached |
| Open-Meteo Flood (`open-meteo-flood`) | Open-Meteo.com with Copernicus GloFAS | Simulated river discharge, forecast and 1984 onward reanalysis (`start_date`/`end_date`) | REST, [docs](https://open-meteo.com/en/docs/flood-api) | Global river network, ~5 km | forecast; modelled history | Daily | None | CC BY 4.0 + Copernicus licence; GloFAS attribution | live + cached |
| DHM forecast terminology | Department of Hydrology and Meteorology, Nepal | Rainfall intensity terms used as the rain rule's thresholds | Web page, [link](https://dhm.gov.np/mfd/api/image/forecast-terminology/) | Nepal | reference definitions, not data | — | — | Government publication, cited | cited in rules |
| WHO global air quality guidelines 2021 | World Health Organization | PM2.5 24-h guideline and interim targets | [Publication](https://www.who.int/publications/i/item/9789240034228) | — | reference | — | — | Cited | cited in rules |
| nepal-geojson | Aashish Manandhar (npm) | Province and district boundaries | npm package, inspected and decoded | Nepal, 77 districts | curated | — | — | MIT | curated |
| Sachet demo records | This project | Users, reports, sample values | Seed file | Chitwan example | simulated | — | — | Fictional, labelled DEMO | simulated |

Freshness policy: see [HAZARD_INTELLIGENCE.md](HAZARD_INTELLIGENCE.md) §4. Each source is judged by its own
update frequency (forecast PT1H, air quality PT12H, flood P1D).

## Investigated, not integrated

| Candidate | Finding (13 Dec 2026) | What Sachet does instead |
| --- | --- | --- |
| DHM Nepal observations and warnings | Forecasts, bulletins and river-watch pages exist on dhm.gov.np and hydrology.gov.np, but no documented public API or data licence was found. Scraping is not done | Rain uses the Open-Meteo forecast with DHM's own intensity terms; "Official warnings: not connected" is listed as missing in every rain and flood assessment |
| BIPAD Portal (NDRRMA) | National disaster information system with incident records; published material describes the portal and its data standards, but no public API documentation or reuse licence was found | Not connected; the `bipad-portal` source row is a placeholder |
| NASA FIRMS | Documented API, needs a free `NASA_FIRMS_MAP_KEY`; no key is configured | Fire assessment is `insufficient_data` and says why |
| OpenAQ v3 | Documented API, needs `OPENAQ_API_KEY`; station coverage in Nepal not verified without a key | Air quality uses the CAMS model, labelled modelled; stations listed as missing |
| Wildlife-conflict datasets (DNPWC, published studies) | No openly licensed, machine-readable incident dataset was found that could be fetched from this environment | Wildlife context uses verified and curated incidents in the database; today those are DEMO records. The person has real data ready; it will be loaded as `historical_dataset` rows with citation when supplied |
| Local-level and ward boundaries (OCHA COD-AB, geoBoundaries) | Licensed sources exist but their hosts were not reachable from the build environment | Districts only; points are assigned to districts |
| News | No credible feed chosen; news is context, not a sensor | Not used |
