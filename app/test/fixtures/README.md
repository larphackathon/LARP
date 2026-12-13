# Recorded provider responses

Every file here is a real response, captured on 13 Dec 2026 between 06:55 and 07:10 UTC by sending the request
below from a browser (the build container's network does not reach these hosts). Tests read these files and
never call a live API. Files named `*-excerpt.*` keep the provider's header and column layout and the rows
listed; other rows were removed to keep the repository small. No value was edited or invented.

| File | Request | Status |
| --- | --- | --- |
| `open-meteo-forecast.json` | `https://api.open-meteo.com/v1/forecast?latitude=27.7017&longitude=85.3206&current=temperature_2m,relative_humidity_2m,surface_pressure,wind_speed_10m,wind_direction_10m,precipitation&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&forecast_days=3&timezone=GMT&wind_speed_unit=ms` | 200, `x-ratelimit-limit: 600.0` per 60 s window |
| `open-meteo-archive.json` | `https://archive-api.open-meteo.com/v1/archive?latitude=27.7017&longitude=85.3206&start_date=2026-11-01&end_date=2026-11-05&daily=temperature_2m_mean,precipitation_sum&timezone=GMT` | 200 (on retry at 07:03 UTC) |
| `open-meteo-archive-429.json` | Same request at 06:55 UTC | 429, `x-ratelimit-limit: 5000.0`, `x-ratelimit-window: 3600`, remaining 0 (the per-IP hourly limit of a shared network) |
| `open-meteo-air-quality.json` | `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=27.7017&longitude=85.3206&current=pm2_5,pm10,nitrogen_dioxide,ozone,european_aqi&timezone=GMT` | 200 |
| `open-meteo-flood.json` | `https://flood-api.open-meteo.com/v1/flood?latitude=27.7017&longitude=85.3206&daily=river_discharge&forecast_days=3&past_days=1` | 200 |
| `open-meteo-geocoding.json` | `https://geocoding-api.open-meteo.com/v1/search?name=Kathmandu&count=2&language=en&format=json` | 200, `cache-control: public, max-age=86400` |
| `nasa-power-daily.json` | `https://power.larc.nasa.gov/api/temporal/daily/point?parameters=T2M,PRECTOTCORR,RH2M,WS2M,ALLSKY_SFC_SW_DWN&community=AG&longitude=85.3206&latitude=27.7017&start=20261205&end=20261212&format=JSON&time-standard=UTC` | 200. Note the `-999.0` fill values: 12 Dec is not yet processed, and solar radiation lags further |
| `gistemp-glb-excerpt.csv` | `https://data.giss.nasa.gov/gistemp/tabledata_v4/GLB.Ts+dSST.csv` | 200, `last-modified: Wed, 09 Dec 2026 02:45:27 GMT`. `***` marks missing values |
| `noaa-gml-co2-mm-mlo-excerpt.csv` | `https://gml.noaa.gov/webdata/ccgg/trends/co2/co2_mm_mlo.csv` | 200. Negative `sdev`/`unc` mark interpolated months |
| `owid-co2-per-capita-excerpt.csv` | `https://ourworldindata.org/grapher/co-emissions-per-capita.csv?v=1&csvType=full&useColumnShortNames=true` | 200 |
| `owid-renewable-share-excerpt.csv` | `https://ourworldindata.org/grapher/electricity-mix.csv?frequency=annual&metric=share_of_generation&source=renewables&v=1&csvType=full&useColumnShortNames=true` | 200 |
| `owid-renewable-share-filtered-excerpt.csv` | Same chart with `csvType=filtered` | 200. Shows why the adapter uses `csvType=full`: the filtered export carries 2024 values forward and labels them 2025 (`__original_year` column) |

## Added in Prompt 04 (captured 13 Dec 2026, about 07:50 UTC, from a browser on the requester's computer)

Longer real excerpts, so the analysis and insight rules can be tested on enough history. Same rules: header and
column layout kept, rows outside the stated range removed, no value edited.

| File | Request | Status |
| --- | --- | --- |
| `gistemp-glb-full.csv` | `https://data.giss.nasa.gov/gistemp/tabledata_v4/GLB.Ts+dSST.csv` (whole file, 12,890 bytes) | 200, `last-modified: Wed, 09 Dec 2026 02:45:27 GMT` |
| `noaa-gml-co2-mm-mlo-2010-excerpt.csv` | `https://gml.noaa.gov/webdata/ccgg/trends/co2/co2_mm_mlo.csv`: comment header and every row from January 2010 | 200 |
| `owid-co2-per-capita-2005-excerpt.csv` | `https://ourworldindata.org/grapher/co-emissions-per-capita.csv?v=1&csvType=full&useColumnShortNames=true`: BRA, CHN, DEU, IND, KEN, NPL, USA, OWID_WRL, 2005 onward | 200 (231 coded entities in the full file) |
| `owid-renewable-share-2005-excerpt.csv` | Renewable share chart as above, same countries and years | 200 |
| `owid-carbon-intensity-2005-excerpt.csv` | `https://ourworldindata.org/grapher/electricity-mix.csv?frequency=annual&metric=carbon_intensity&source=total&v=1&csvType=full&useColumnShortNames=true`, same countries and years | 200 |

## Added in Prompt 05 (captured 13 Dec 2026, about 08:30 UTC, from a browser on the requester's computer)

Multi-location responses for the global sample grid, for six of its points (22.5° N 77.5° E, 37.5° N 112.5° E,
7.5° N 22.5° E, 22.5° S 132.5° E, 52.5° N 7.5° E, 7.5° S 62.5° W). The whole 216-point requests were also sent and
answered 200 (161,577 and 207,712 bytes). Values were copied exactly; the per-location `generationtime_ms` fields
were removed. No value was edited or invented.

| File | Request | Status |
| --- | --- | --- |
| `open-meteo-grid-forecast.json` | `https://api.open-meteo.com/v1/forecast?latitude=22.5,37.5,7.5,-22.5,52.5,-7.5&longitude=77.5,112.5,22.5,132.5,7.5,-62.5&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m&daily=temperature_2m_max,precipitation_sum&forecast_days=3&timezone=GMT&wind_speed_unit=ms` | 200, a JSON array in request order |
| `open-meteo-grid-air-quality.json` | `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=…&longitude=…&current=pm2_5&hourly=pm2_5&forecast_days=1&timezone=GMT` (same points) | 200 |

Tile sources were checked the same day: NASA GIBS GetCapabilities (epsg3857/best) was read for layer ids, formats,
tile matrix sets and date ranges; GIBS raster tiles answered 200 and the VIIRS/MODIS thermal-anomaly vector tiles
answered 404. Hansen GFC (`gfc_v1.13/loss_alpha`) and JRC Global Surface Water (`tiles2021/occurrence`, `change`)
tiles answered 200 from storage.googleapis.com; empty ocean tiles answer 404. Tile images are not stored here.
