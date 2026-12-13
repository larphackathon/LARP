# Climate data engine

Built in Prompt 03 (13 Dec 2026). This is how values get from a provider to the screen, and what every part
guarantees. Source facts live in `data-sources.md`; the record spec lives in `architecture.md`.

```
browser ──► /api/* route (Zod input check, per-IP limit)
              └─► services/climate.ts  (pick source, reviewed fallback, validate, aggregate)
                    └─► adapters/registry.ts ──► adapter (one per source)
                          └─► SourceClient: cache ► circuit breaker ► token bucket ► fetch (timeout, retries)
                                └─► provider
```

## Unified observation schema

`src/core/provenance.ts` holds one Zod schema, `ProvenanceRecordSchema`, and the TypeScript type is inferred
from it. Every adapter builds records with `makeRecord()` (`src/adapters/shared/record.ts`), which fills
source facts from the registry and indicator facts from the catalogue, then parses the record. A record that
fails the schema never leaves the adapter.

| Requirement | Field |
| --- | --- |
| Unique identifier | `id`: stable hash of source, dataset, indicator, kind, place and valid time |
| Indicator name | `indicator.code`, `indicator.name` (from the catalogue) |
| Measurement value | `value` (number, or `null` for no data; never a guess) |
| Unit | `unit` (UCUM code); `original` keeps the provider's value and unit when we converted |
| Coordinates or region | `location.lat/lon` (the provider's grid cell or station), `location.requested`, `location.scope` (`point`, `grid_cell`, `station`, `country`, `region`, `global`), `location.country` |
| Observation time | `time.validFrom`, `time.validTo` (UTC) |
| Retrieval time | `time.retrievedAt` (UTC), always separate from the valid time |
| Source provider / dataset | `source.providerId`, `source.datasetId`, `source.datasetVersion`, `source.upstream` |
| Original source reference | `source.url` (exact request, keys removed), `source.originalVariable` |
| Temporal resolution | `temporalResolution` (`instant`, `PT1H`, `P1D`, `P1M`, `P3M`, `P1Y`, …) |
| Spatial resolution | `location.spatialResolution` |
| Quality flags | `quality.flags` (source-reported), `quality.validation` (our checks), `quality.limitations` |
| Processing status | `processing.status` (`as_reported`, `unit_converted`, `aggregated`, `derived`) and `processing.steps` |
| Data kind | `kind`: `observed`, `historical`, `modelled`, `forecast`, `ai_interpretation` |
| Substitution | `source.substituteFor` when a fallback source answered |

## Four kinds of quality, kept apart

1. **Source-reported quality**: `quality.flags`, copied from the provider (NASA POWER fill value -999, NOAA's
   interpolated months, GISTEMP's `***`).
2. **Validation by this application**: `quality.validation`, from `src/core/validation.ts`. Checks: missing,
   unit, physical range, timestamp consistency, geography (distance from the requested point to the provider's
   grid cell), staleness, duplicates and outliers (robust z-score over a series, flagged, never removed). These
   are sanity checks, not scientific validation.
3. **Known scientific uncertainty**: `uncertainty`, set only from a provider field. Today only NOAA's Mauna Loa
   file supplies one (its "unc. of mon mean" column), and its confidence level is stated as unknown.
4. **Freshness**: `quality.stale`, computed from the valid time, the update frequency and the expected latency.

No confidence score is computed anywhere.

## Adapter contract

`src/adapters/shared/types.ts` defines `DataAdapter`: `describe()`, `supports(query)`, `fetch(query)` and
`health()`, plus an optional `probe()`. `defineAdapter()` wraps every adapter so that:

- unsupported queries and normalisation bugs become a `ProviderError`, never a raw provider error;
- every request goes through one `SourceClient` per source:
  - **cache**: in-process LRU (500 entries) with a TTL per source from the registry (`cacheTtlSeconds`, set
    from the update frequency), in-flight de-duplication, and a 24-hour grace period in which an expired value
    is served marked stale if the refresh fails;
  - **circuit breaker**: opens after 4 consecutive failures, retries after 60 s;
  - **token bucket**: below published limits (Open-Meteo 2/s with a burst of 10 per endpoint against 600/min;
    NASA POWER 1/s; file sources 0.5/s);
  - **fetch**: 8 s timeout (15 to 20 s for file sources), 2 retries with exponential backoff and jitter on
    network errors, timeouts, 429 and 5xx; respects `Retry-After` but never waits longer than 4 s inside a
    request; other 4xx fail at once.
- URLs are redacted (`key`, `token`, `secret`, … parameters) before they are stored or logged. Response bodies
  are never logged.

Sources that need credentials or batch jobs get `placeholderAdapter()`: it makes no request, `fetch()` throws a
`credentials_missing` error with a plain reason, and `health()` reports `not_connected`.

`DISABLED_SOURCES` (comma-separated ids) switches any source off without a code change.

## Fallbacks

`FALLBACKS` in `src/services/climate.ts` lists every allowed substitution. Nothing else falls back.

| Indicator | Preferred → fallback | Why it is acceptable |
| --- | --- | --- |
| `temperature_2m`, `precipitation_sum` (series) | Open-Meteo archive ↔ NASA POWER | Both daily reanalysis values of the same quantity, on different grids |
| `pm25`, `pm10`, `no2`, `o3` | OpenAQ → Open-Meteo Air Quality (CAMS) | Only when the station source is unavailable; the record keeps the Modelled kind and names the substitution |

10 m wind (Open-Meteo) and 2 m wind (NASA POWER) are separate indicators and never substitute for each other.

## Aggregation

`src/services/aggregate.ts`: monthly, seasonal (DJF, MAM, JJA, SON) and annual. Sums for precipitation, means
otherwise. A period gets a value only when enough of its expected inputs are present: 80% for daily inputs, and every
month for monthly inputs (decision 017). Otherwise it is `null` with a flag stating the count. An aggregated
record is stale only when the series' newest record is stale: old periods are not stale for being old. Records from different sources or kinds are never aggregated together.
When a provider publishes its own annual figure (GISTEMP), that figure is used instead of computing one.

## API

| Route | Purpose |
| --- | --- |
| `GET /api/observations?indicator=&mode=current\|forecast\|series&lat=&lon=&country=&from=&to=&days=&aggregate=&source=` | Records for one indicator, or `status: "unavailable"` with the reason and every source tried |
| `GET /api/conditions?lat=&lon=` | The dashboard's current conditions, one result per indicator |
| `GET /api/geocode?q=` | Place search (Open-Meteo Geocoding, GeoNames) |
| `GET /api/sources` | The source registry joined with runtime health |
| `GET /api/health` (`?probe=1`) | Runtime status per source; `probe=1` first sends one small real request per probe-capable source |
| `GET /api/indicators` | The indicator catalogue |
| `GET /api/analysis?indicator=&mode=&lat=&lon=&country=&from=&to=&aggregate=&source=&baselineFrom=&baselineTo=&window=&records=` | Records plus a server analysis (comparisons, autocorrelation-adjusted trend, moving average, anomalies, outliers, climatology, decomposition, histogram) and a Zod-validated AI-ready summary (`src/services/summary.ts`, schema 1.0) |
| `GET /api/overview?lat=&lon=&country=` | The command center: every catalogue indicator by family with status (ok, unavailable, pending, needs_place), summary and sparkline |
| `GET /api/compare?indicator=&countries=` | Latest value per country (OWID), ranked only within the most common latest year |
| `GET /api/cross-section?x=&y=&year=` | Two OWID indicators across countries for one year, with Pearson r |
| `GET /api/entities` | Countries (ISO3) and the world aggregate present in the OWID data |
| `GET /api/insights?countries=&lat=&lon=&place=` | Every insight rule's outcome (flagged, nothing unusual, not run with the reason) and the insights it flagged |

All inputs are validated with Zod. Point series are capped at 3 × 366 days per request. Every public route has
a per-IP limit of 60 requests a minute (burst 60; one dashboard page fans out to about 15 calls). Provider
budgets are enforced separately in each adapter.

Statistics live in `src/services/stats.ts` (pure functions) and each method's documentation (what it computes,
input, assumptions, missing data, limits, reference) in `src/services/methods.ts`, shown in every Source and
methodology panel.

## Adding a source

1. Fill in the checklist in `data-sources.md`, citing the provider's own pages.
2. Send one real request and save the response under `app/test/fixtures/`, listed in its README.
3. Add the registry entry (`src/core/sources.ts`) and map indicators in the catalogue.
4. Write the adapter with `defineAdapter()` and `makeRecord()`; add it to `OPERATIONAL` in `registry.ts`.
5. Add fixture tests: parsing, units, missing values, timestamps, and the failure path.
