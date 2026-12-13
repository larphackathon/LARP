---
name: climate-data-validation
description: Use when environmental data is about to be displayed, aggregated, compared or analysed, or when a value looks wrong, stale, duplicated, in the wrong unit or time zone, or when writing or reviewing validation code, fixtures or adapter output for weather, AQI or farming data.
---

# Climate data validation

Check data before anyone trusts it. These are sanity checks, not scientific validation, and they never
silently fix a value: they flag it, and missing stays `null`.

## Where validation lives

- Record shape: `ProvenanceRecord` in `app/src/core/provenance.ts` (a Zod schema once the data engine lands).
- Checks: `app/src/core/validation.ts` and units in `app/src/core/units.ts` when present. Extend those; do not
  write a second validator in a component or service.
- Keep the four kinds of quality apart (see `docs/data-engine.md` when present): source-reported flags,
  our validation results, scientific uncertainty from the provider, and freshness (`quality.stale`).

## Checklist, in order

1. **Provenance present.** Every value has `kind`, `source` (provider, dataset, URL with keys removed,
   licence, attribution), `time.validFrom` and `time.retrievedAt`. No record, no display.
2. **Missing values.** Provider fill values (e.g. NASA POWER `-999`, empty strings, `NaN`, `***`) become
   `null` with a flag. Never interpolate or carry forward without labelling the result `modelled` and listing
   the step in `processing.steps`.
3. **Timestamps and time zones.** Store UTC ISO 8601. Confirm whether the provider's times are UTC, local or
   a named zone, and whether a daily value covers a local day or a UTC day. Check `validFrom <= validTo`,
   that forecasts have `issuedAt`, and that observations are not in the future.
4. **Units.** Convert to UCUM codes (`Cel`, `mm`, `%`, `hPa`, `m/s`, `ug/m3`) and keep the original value
   and unit when converting. Watch for ppb vs µg/m³ for gases (conversion depends on temperature and
   pressure; state the assumption), K vs °C, mm vs m for precipitation, km/h vs m/s for wind.
5. **Physical range.** Reject impossible values (relative humidity outside 0 to 100, negative
   precipitation or concentrations, wind direction outside 0 to 360). Flag implausible ones.
6. **Duplicates.** Same source, indicator, location and valid time appearing twice: keep one, flag it.
7. **Outliers.** Use a robust method (median and MAD based z-score) over a series. Flag, never delete. A
   heatwave or a pollution episode is an outlier and also real.
8. **Freshness.** Stale = now is later than valid time + update frequency + expected latency. Show it as
   stale; never call stale data "live" or "current".
9. **Geography.** Distance between the requested point and the provider's grid cell or station. Flag when it
   is far enough to matter (a station in another valley, a 25 km grid cell on a mountain).
10. **Compatibility before combining.** Same indicator, unit, temporal resolution, averaging period and kind.
    Never aggregate records from different sources or kinds together. A fallback source keeps its own kind and
    names what it substitutes for.

## Communicating the result

Show flags next to the value in plain words ("3 of 31 days missing", "station 18 km away", "stale since
09:00"). Uncertainty is shown only when the provider supplies it or a reviewed method computes it; never
invent a confidence score.

## Tests

Every new check gets a fixture-based test under `app/test/` (recorded responses, never live calls) covering
the good path, a missing value, a wrong unit, a bad timestamp and the failure path.
