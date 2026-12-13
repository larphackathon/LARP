---
name: weather-intelligence
description: Use when working on weather features or analysis - current conditions, forecasts, historical weather, temperature, rainfall, humidity, wind, pressure, heatwaves, drought, extreme rain or storms - including the weather dashboard, weather cards, forecast panels, trend charts and weather answers from the AI assistant.
---

# Weather intelligence

Interpret weather data honestly: say what kind of number it is, when it is valid, where it applies and how
sure anyone can be.

## First, name the data kind

| What you have | Kind | Say it like |
| --- | --- | --- |
| Station reading (NOAA, national met service) | `observed` (recent) or `historical` (archive) | "Measured at X station, 14:00 local" |
| Open-Meteo "current", ERA5, NASA POWER | `modelled` | "Model estimate for this grid cell" |
| Any future value | `forecast`, with `issuedAt` | "Forecast issued 06:00, for Tuesday" |
| Satellite-derived rainfall or temperature | `observed` from a satellite product, with its resolution and latency | "Satellite estimate, about 10 km" |

A forecast is never an observation, and a model's "current" value is never a measurement. Labels in the UI
come from `app/src/core/data-kinds.ts`; do not invent new wording.

## Interpreting

- **Location and resolution.** A grid value represents an area, not a street. In mountains (the default
  region is Nepal) elevation differences inside one cell are large; say so for temperature and rain.
- **Time zone.** Daily totals and "today" are in the location's time zone. Check how the provider defines
  the day before comparing sources.
- **Forecast horizon.** Skill falls with lead time. Present days 1 to 3 differently from days 7 to 16, and
  never state a long-range value as a fact. Show ensemble spread or probability only if the provider gives it.
- **Anomalies and trends.** Compare against a stated baseline period (e.g. 1991 to 2020) from the same
  source and kind. Use the existing statistics in `app/src/services/stats.ts` and `methods.ts` when present
  rather than writing new ones. A trend needs enough years and an autocorrelation-aware method; a few
  unusual days are not a trend.
- **Hazards.** Heatwave, drought and extreme-rain definitions differ by agency and country. Name the
  definition and threshold you use and cite it (e.g. a national met service rule, a percentile of the local
  climatology, SPI for meteorological drought). Do not issue warnings: link to the official national warning
  service when hazards are shown.

## Quick reference: indicators and units

| Quantity | UCUM | Notes |
| --- | --- | --- |
| Air temperature at 2 m | `Cel` | Daily max/min/mean are different indicators |
| Precipitation | `mm` | Hourly, daily sum, accumulation period must be explicit |
| Relative humidity | `%` | 0 to 100 |
| Wind speed | `m/s` | 10 m and 2 m heights are separate indicators and never substitute |
| Wind direction | `deg` | Direction the wind comes from |
| Pressure | `hPa` | Surface vs mean-sea-level are different |

## Before you finish

- Every value on screen shows kind, valid time, source attribution and stale state.
- Data passed through `climate-data-validation`.
- Charts and maps follow `climate-visualisation-and-mapping`.
- Any new source goes through `climate-data-research` and `climate-api-integration`.
- Claims about climate change or extremes follow `climate-science-and-source-verification`.
