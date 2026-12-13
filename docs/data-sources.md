# Climate data sources

Facts were checked on each provider's own pages on 12 and 13 Dec 2026. Re-check them before each integration
phase, because terms and limits change. Anything not verified is marked as such and is not used until it has
been checked.

## Strategy

- **Operational now (Prompt 03, keyless):** Open-Meteo Forecast, Historical Weather, Air Quality, Flood and
  Geocoding; NASA POWER; NASA GISTEMP v4; NOAA GML Mauna Loa CO₂; Our World in Data (Global Carbon Budget and
  Ember data). Each answered one real request on 13 Dec 2026; the responses are saved in
  `app/test/fixtures/` and the adapters are tested against them.
- **Placeholders that make no request:** OpenAQ, NASA FIRMS, NOAA NCEI, Global Forest Watch and the direct Ember
  API need keys; Copernicus CDS/ADS, Earth Engine and NASA GRACE are batch-only. The data engine is described in
  `data-engine.md`.
- **Live, per-request (Phase 2, original plan):** Open-Meteo, NASA POWER, OpenAQ.
- **Live or cached (Phase 3):** NASA FIRMS, NOAA NCEI.
- **Batch only, precomputed (Phase 7):** Copernicus CDS/ADS, Copernicus Data Space, Google Earth Engine.
- **Regional only:** NOAA NWS (`api.weather.gov`), used only if a US region is chosen.

## Verified access terms

| Source | Gives | Data kind | Auth | Rate limits | Licence | Coverage |
| --- | --- | --- | --- | --- | --- | --- |
| [Open-Meteo](https://open-meteo.com/en/terms) | Forecast and current model conditions | forecast / modelled | None | Free tier: 600/min, 5,000/hour, 10,000/day, 300,000/month | CC BY 4.0. Free tier is non-commercial only (ads or subscriptions count as commercial) | Global |
| [NASA POWER](https://power.larc.nasa.gov/llms.txt) | Meteorology and solar data: daily, monthly, climatology | modelled | None | None published | CC BY 4.0 | Global; meteorology from 1981, radiation from 1984; latency 2 to 7 days |
| [OpenAQ v3](https://docs.openaq.org/using-the-api/rate-limits) | Air-quality station measurements | observed | API key (limits apply per key) | 60/min, 2,000/hour; HTTP 429 when exceeded | Each upstream provider's licence applies; attribution to OpenAQ required ([terms](https://docs.openaq.org/about/terms)) | Wherever stations exist; check per region |
| [NASA FIRMS](https://firms.modaps.eosdis.nasa.gov/api/map_key) | Active fire detections | observed | Free MAP_KEY, requested by email | 5,000 transactions per 10 min; large requests count as several | Not verified | Global |
| [NOAA NCEI CDO v2](https://www.ncei.noaa.gov/cdo-web/webservices/v2) | Station climate records | historical | Token in a `token` header | 5 requests/s, 10,000/day per token | Not verified (confirm per dataset) | Global stations; density varies |
| [NOAA NWS](https://weather.gov/documentation/services-web-api) | Forecasts, alerts | forecast | User-Agent header (API key planned) | Not published; retry after about 5 s | Open data, free for any purpose | United States |
| [Copernicus CDS / ADS](https://forum.ecmwf.int/t/cc-by-licence-to-replace-licence-to-use-copernicus-products-on-02-july-2025/13464) (ERA5, CAMS) | Reanalysis, atmospheric composition | modelled | Account + API key | Asynchronous queue; per-dataset item limits (ERA5 hourly capped at 120,000 fields per request in a [2019 answer](https://forum.ecmwf.int/t/cdsapi-limitations-and-restrictions/1639), may be outdated) | CC BY 4.0 since 2 July 2025 | Global |
| [Copernicus Data Space](https://documentation.dataspace.copernicus.eu/Quotas.html) (Sentinel) | Satellite imagery and processing | observed | Account, OAuth clients | Sentinel Hub: 300 requests/min, 10,000 processing units/month; openEO: 12/min; 4 concurrent downloads | Not verified | Global |
| [Google Earth Engine](https://developers.google.com/earth-engine/guides/noncommercial_tiers) | Planetary-scale raster analysis | depends on dataset | Registered Cloud project + service account | Noncommercial tiers since 27 Apr 2026: Community 150 EECU-hours/month; Contributor 1,000 (billing account needed); Partner up to 100,000 (by application). Over quota, the project is slowed, not cut off | Commercial use is paid; each dataset has its own terms | Global |

## Verified on 13 Dec 2026 (Prompt 03)

| Source | Gives | Data kind | Auth | Rate limits | Licence and attribution | Coverage and update | Real request |
| --- | --- | --- | --- | --- | --- | --- | --- |
| [Open-Meteo Historical Weather](https://open-meteo.com/en/docs/historical-weather-api) | Daily reanalysis | modelled | None | Shared free tier (above) | CC BY 4.0; ERA5 is Copernicus | ERA5 0.25° from 1940, ERA5-Land 0.1° from 1950, IFS 9 km from 2017; recent days from IFS until ERA5 arrives | 429 first (hourly limit on a shared IP: `x-ratelimit-limit: 5000`, window 3600 s), then 200 |
| [Open-Meteo Air Quality](https://open-meteo.com/en/docs/air-quality-api) | PM2.5, PM10, NO₂, O₃, European AQI | modelled / forecast | None | Shared free tier | CC BY 4.0; must credit the CAMS data provider and Open-Meteo | CAMS global 0.4° (~45 km, every 12 h); Europe 0.1° (~11 km, every 24 h) | 200 |
| [Open-Meteo Flood](https://open-meteo.com/en/docs/flood-api) | Simulated river discharge | modelled / forecast | None | Shared free tier | CC BY 4.0; GloFAS (Copernicus) | GloFAS v4, 5 km, 1984 to 7 months ahead; nearest modelled river may be the wrong one | 200 |
| [Open-Meteo Geocoding](https://open-meteo.com/en/docs/geocoding-api) | Place search | n/a | None | Shared free tier | GeoNames, CC BY | Global gazetteer | 200 |
| [NASA GISTEMP v4](https://data.giss.nasa.gov/gistemp/) | Global land-ocean temperature anomaly | historical | None | None published | Cite GISTEMP Team (2026) and Lenssen et al. (2024) | Monthly from 1880, base 1951–1980, updated about the 10th | 200, data to Nov 2026 |
| [NOAA GML Mauna Loa CO₂](https://gml.noaa.gov/ccgg/trends/data.html) | Monthly mean CO₂ | observed | None | None published | Free; cite Lan (NOAA/GML) and Keeling (Scripps) | One station (19.5362° N, 155.5763° W, 3,397 m), from March 1958, monthly | 200, data to Oct 2026 |
| [Our World in Data](https://ourworldindata.org/about) | National CO₂ (Global Carbon Budget), electricity share and intensity (Ember) | historical | None | None published | CC BY 4.0; upstream GCB and Ember CC BY 4.0 (from OWID metadata) | Countries and world, yearly | 200 for every chart used |
| [Ember API](https://ember-energy.org/data/api) | Electricity data | historical | API key on request | Not published | CC BY 4.0 | Global | Not requested (no key) |
| [Global Forest Watch Data API](https://data-api.globalforestwatch.org/) | Tree cover loss and more | observed | Account + API key, 1-year expiry, Origin header | Not published | Per dataset | Global 30 m | Not requested (no key) |
| [NASA GRACE-FO (PO.DAAC)](https://podaac.jpl.nasa.gov/dataset/TELLUS_GRFO_L3_CSR_RL06.3_LND_v04) | Water-equivalent thickness anomaly | observed | Earthdata Login for downloads | Bulk files | NASA open data | 1° monthly grids from June 2018, netCDF | Not requested (batch job later) |

Findings from the real requests:

- NASA POWER returns `-999` for days not yet processed (12 Dec on 13 Dec) and for solar radiation from about a
  week back. The adapter stores them as `null` with a flag.
- Our World in Data's `csvType=filtered` export carries a country's last value forward to the newest year and
  labels it with that year (`__original_year` column). The adapter uses `csvType=full` and refuses any export
  with that column. Two chart slugs redirect (`co2-emissions-per-capita` to `co-emissions-per-capita`,
  `share-electricity-renewables` to `electricity-mix?...`); the adapter uses the final URLs.
- Open-Meteo applies limits per IP and warns that hosts such as Vercel may hit them earlier. Our cache and token
  bucket keep repeat requests off the provider, but a shared host can still be limited.
- IEA: access and redistribution terms not verified; not integrated. Ember via OWID covers electricity.

Not verified yet, so not used: NASA GIBS imagery tiles, NASA Earthdata (CMR, AppEEARS), biodiversity datasets
(none researched yet), and the national meteorological services.

## Added for the map (Prompt 05, verified 13 Dec 2026)

| Source | Gives | Data kind | Auth | Rate limits | Licence and attribution | Coverage | Real request |
| --- | --- | --- | --- | --- | --- | --- | --- |
| [NASA GIBS WMTS](https://nasa-gibs.github.io/gibs-api-docs/) | Daily and annual raster tiles (true colour, AOD, IMERG, NDVI, LST, SMAP, flood, land cover, MERRA-2) | observed / modelled | None | None published; our token bucket 30/s | [NASA open data](https://www.earthdata.nasa.gov/engage/open-data-services-software-policies), credit requested | Global; per-layer start dates in the registry | GetCapabilities and tiles 200; thermal anomaly vector layers 404 |
| [Hansen Global Forest Change v1.13](https://glad.earthengine.app/view/global-forest-change) | Tree cover loss 2001–2025 tiles | observed | None | None published | CC BY 4.0 | Global land, 30 m | 200 (empty tiles 404) |
| [JRC Global Surface Water](https://global-surface-water.appspot.com/) | Water occurrence and change 1984–2021 tiles | observed | None | None published | Free with attribution (Copernicus data policy) | Global, 30 m | 200 (empty tiles 404) |
| [OpenFreeMap](https://openfreemap.org) | Basemap styles and vector tiles (loaded by the browser) | n/a | None | None published | OpenMapTiles, OSM ODbL | Global | 200 from a browser |
| [Natural Earth 1:110m](https://www.naturalearthdata.com/) | Country boundaries (bundled file) | n/a | None | n/a | Public domain | 177 countries | Downloaded once |

The browser loads basemap tiles from OpenFreeMap directly; it carries no climate data and needs no key. All
climate tiles go through `/api/tiles`.

## Adapter contract

```ts
interface DataAdapter {
  id: string;                       // "open-meteo"
  describe(): SourceDescriptor;     // licence, attribution, auth, limits, coverage, update frequency
  supports(indicator: string): boolean;
  fetch(q: IndicatorQuery): Promise<ProvenanceRecord[]>;  // never throws raw provider errors
  health(): Promise<SourceHealth>;
}
```

## Rules for every adapter

1. Normalise to provenance records (`architecture.md`) inside the adapter. Nothing provider-specific leaves it.
2. Set the data kind honestly. Open-Meteo "current" values are model output, ERA5 is modelled, and OpenAQ is
   observed.
3. Set the cache TTL to the source's update frequency. Record `retrievedAt` and the valid time separately.
4. Run a token-bucket limiter below the published limits, and back off on HTTP 429 and 5xx.
5. Use recorded fixtures in tests. Tests never call live APIs.
6. Check coverage per region when a topic is activated, and tell the user when coverage is thin.

## Before adding a new source

Fill in this checklist in the PR and cite the provider's own page for each answer:

- [ ] What it measures, and its data kind
- [ ] Auth method, and where the key is stored
- [ ] Published rate limits
- [ ] Licence and required attribution text
- [ ] Commercial-use terms
- [ ] Spatial and temporal coverage and resolution, plus latency
- [ ] Update frequency
- [ ] Known limitations
