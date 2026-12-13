# Climate data sources

Facts were checked on each provider's own pages on 12 and 13 Dec 2026. Re-check them before each integration
phase, because terms and limits change. Anything not verified is marked as such and is not used until it has
been checked.

## Strategy

- **Live, per-request (Phase 2):** Open-Meteo, NASA POWER, OpenAQ.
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

Not verified yet, so not used: NASA GIBS imagery tiles, NASA Earthdata (CMR, AppEEARS), and Open-Meteo's
historical and air-quality endpoints.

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
